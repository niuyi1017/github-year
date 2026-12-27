import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReport } from '../server/report.mjs'

const options = { year: 2024, timeZone: 'Asia/Shanghai', token: 'unit-test-only' }
const profile = { login: 'coder', name: null, avatar_url: 'avatar', email: 'unused@example.test' }
function commit(sha, date, name = 'coder/test') {
  return {
    sha, commit: { author: { date }, message: 'not for the browser' },
    repository: { private: false, full_name: name, node_id: 'node:' + name }
  }
}
const page = (items, total_count = items.length, incomplete_results = false) =>
  Response.json({ items, total_count, incomplete_results })

function github(t, handler) {
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    const url = new URL(address)
    assert.equal(url.origin, 'https://api.github.com')
    assert.equal(init.headers.Authorization, 'Bearer ' + options.token)
    assert.equal(init.redirect, 'error')
    if (url.pathname === '/user') return Response.json(profile)
    return handler(url, init)
  })
}

test('local year boundary, leap day streaks, 04:00 cutoff and language totals', async t => {
  const items = [
    commit('a', '2023-12-31T15:59:59Z'),
    commit('b', '2023-12-31T16:00:00Z'),
    commit('c', '2024-02-28T23:58:18+08:00'),
    commit('d', '2024-02-29T03:59:59+08:00', 'team/dawn'),
    commit('e', '2024-02-28T20:00:00Z'),
    commit('f', '2024-03-01T12:15:00Z', 'team/sunset'),
    commit('g', '2024-12-31T15:59:59Z'),
    commit('h', '2024-12-31T16:00:00Z')
  ]
  github(t, (url, init) => {
    if (url.pathname === '/search/commits') {
      assert.equal(url.searchParams.get('q'), 'author:coder is:public author-date:2023-12-30..2025-01-02')
      return page(items)
    }
    assert.equal(url.pathname, '/graphql')
    const { variables } = JSON.parse(init.body)
    assert.equal(variables.ids.length, 3)
    return Response.json({ data: { nodes: variables.ids.map(id => ({
      nameWithOwner: id.slice(5), isPrivate: false,
      primaryLanguage: { name: id.endsWith('dawn') ? 'Go' : 'TypeScript' }
    })) } })
  })
  const report = await buildReport(options)
  assert.equal(report.totalCommits, 6)
  assert.deepEqual(report.dayStats['2024-02-29'],{first:'03:59',last:'04:00',projects:2,night:1})
  assert.equal(report.activity.find(project=>project.name==='coder/test').resumed,'2024-12-31')
  assert.equal(report.activeDays, 5)
  assert.equal(report.repoCount, 3)
  assert.equal(report.mode, 'public')
  assert.equal(report.privateRepoCount, 0)
  assert.deepEqual(report.user, { login: 'coder', name: 'coder', avatarUrl: 'avatar' })
  assert.deepEqual(report.busiest, { date: '2024-02-29', count: 2 })
  assert.deepEqual(report.latest, { date: '2024-02-29', time: '03:59', repo: 'team/dawn', private: false })
  assert.deepEqual(report.streak, { days: 3, start: '2024-02-28', end: '2024-03-01' })
  assert.deepEqual(report.repos[0], { name: 'coder/test', language: 'TypeScript', count: 4, private: false })
  assert.deepEqual(report.languages, [{ name: 'TypeScript', count: 5 }, { name: 'Go', count: 1 }])
  assert.deepEqual(report.months, [1,3,1,0,0,0,0,0,0,0,0,1])
  assert.equal(report.hours[0], 1)
  assert.equal(report.hours[23], 2)
  assert.equal(report.calendar['2024-02-29'], 2)
  assert.equal(report.partial, false)
  assert.doesNotMatch(JSON.stringify(report), /unit-test-only|unused@|not for the browser|node:/)
})

test('a complete empty year has no invented milestones', async t => {
  github(t, () => page([commit('a', '2023-12-31T00:00:00Z')]))
  const report = await buildReport(options)
  assert.equal(report.partial, false)
  assert.equal(report.totalCommits, 0)
  assert.equal(report.busiest, null)
  assert.equal(report.latest, null)
  assert.deepEqual(report.streak, { days: 0, start: null, end: null })
  assert.deepEqual(report.languages, [])
})

test('mirrors count once per SHA, preferring own repos, then non-forks, without false partial flags', async t => {
  function copy(sha, name, fork) {
    const item = commit(sha, '2024-06-01T01:00:00Z', name)
    Object.assign(item.repository, { fork, language: 'Rust' })
    return item
  }
  const items = [
    copy('a', 'team/upstream', false), copy('a', 'Coder/own', true),
    copy('b', 'someone/copy', true), copy('b', 'team/upstream', false),
    copy('c', 'Coder/own', true), copy('c', 'other/test', false)
  ]
  github(t, () => page(items))
  const report = await buildReport(options)
  assert.equal(report.partial, false)
  assert.equal(report.totalCommits, 3)
  assert.deepEqual(report.repos, [
    { name: 'Coder/own', language: 'Rust', count: 2, private: false },
    { name: 'team/upstream', language: 'Rust', count: 1, private: false }
  ])
})

test('large search splits into disjoint periods, pages and deduplicates overlap', async t => {
  const all = Array.from({ length: 1050 }, (_, i) =>
    commit(String(i), new Date(Date.UTC(2024, 0, 2, i * 8)).toISOString()))
  let searches = 0
  github(t, url => {
    if (url.pathname === '/graphql') return Response.json({ errors: [{ type: 'INSUFFICIENT_SCOPES' }] })
    if (url.pathname === '/repos/coder/test') return Response.json({ private: false, language: 'Rust' })
    searches++
    const [start, end] = url.searchParams.get('q').split('author-date:')[1].split('..')
    const range = all.filter(item => {
      const date = item.commit.author.date.slice(0, 10)
      return date >= start && date <= end
    })
    const offset = (Number(url.searchParams.get('page')) - 1) * 100
    return page(range.slice(offset, offset + 100), range.length)
  })
  const report = await buildReport(options)
  assert.ok(searches > 10 && searches <= 24)
  assert.equal(report.totalCommits, all.length)
  assert.equal(report.partial, false)
  assert.deepEqual(report.languages, [{ name: 'Rust', count: 1050 }])
})

test('very large histories stop at 24 searches and are visibly partial', async t => {
  let searches = 0
  const item = commit('a', '2024-01-01T00:00:00Z')
  item.repository.language = 'Go'
  github(t, () => {
    searches++
    return page([item], 20_000)
  })
  const report = await buildReport(options)
  assert.equal(searches, 24)
  assert.equal(report.totalCommits, 1)
  assert.equal(report.partial, true)
  assert.match(report.warnings.join(' '), /上限/)
})

test('partial search keeps valid activity, including both copies of an autumn DST hour', async t => {
  const items = [
    commit('a', '2024-11-03T05:50:00Z'),
    commit('b', '2024-11-03T06:30:00Z'),
    commit('c', '2024-11-04T17:00:00Z')
  ]
  for (const item of items) item.repository.language = 'Go'
  github(t, url => url.searchParams.get('page') === '1'
    ? page(items, 101)
    : new Response('', { status: 429 }))
  const report = await buildReport({ ...options, timeZone: 'America/New_York' })
  assert.equal(report.partial, true)
  assert.match(report.warnings.join(' '), /限制/)
  assert.equal(report.totalCommits, 3)
  assert.equal(report.hours[1], 2)
  assert.equal(report.streak.days, 2)
  assert.equal(report.latest.time, '01:50')
})

test('incomplete, private or unverified results and unavailable language metadata', async t => {
  const hidden = commit('hidden', '2024-02-02T04:30:00Z', 'private/example')
  hidden.repository.private = true
  github(t, url => {
    if (url.pathname !== '/search/commits') return new Response('', { status: 503 })
    return page([hidden, commit('bad', '???'), commit('good', '2024-03-01T14:15:00Z')], 3, true)
  })
  const report = await buildReport(options)
  assert.equal(report.partial, true)
  assert.equal(report.totalCommits, 1)
  assert.match(report.warnings.join(' '), /主语言/)
  assert.doesNotMatch(JSON.stringify(report), /private\/example/)
  assert.deepEqual(report.languages, [{ name: '其他', count: 1 }])
})

test('an incomplete empty annual search retries two contiguous halves within the original budget', async t=>{
  const queries = []
  github(t, url=>{
    queries.push(url.searchParams.get('q').split('author-date:')[1].split('..'))
    if (queries.length === 1) return page([],0,true)
    const item = commit('recovered', '2024-08-10T12:00:00Z')
    item.repository.language = 'Go'
    return page(queries.length === 2 ? [] : [item])
  })
  const report=await buildReport(options)
  assert.equal(queries.length,3)
  assert.equal(queries[1][0],queries[0][0])
  assert.equal(queries[2][1],queries[0][1])
  assert.equal(Date.parse(queries[2][0])-Date.parse(queries[1][1]),86_400_000)
  assert.equal(report.totalCommits,1)
  assert.equal(report.partial,false)
})

test('a nonzero initial count cannot turn into an empty year after splitting',async t=>{
  let searches=0
  github(t,()=>++searches===1?page([],3,true):page([]))
  await assert.rejects(buildReport(options),{status:502,incomplete:true})
  assert.equal(searches,3)
})

test('upstream failures and incomplete empty results never masquerade as an empty year', async t => {
  let status = 401
  github(t, () => status ? new Response('', { status }) : page([], 0, true))
  await assert.rejects(buildReport(options), { status: 401 })
  status = 429
  await assert.rejects(buildReport(options), { status: 429 })
  status = 0
  await assert.rejects(buildReport(options), { status: 502, incomplete:true })
  await assert.rejects(buildReport({ ...options, signal: AbortSignal.abort() }), { name: 'AbortError' })
})

const publicOptions = { publicLogin: 'demo-user', year: 2024, timeZone: 'Asia/Shanghai' }

test('public lookup uses only unauthenticated REST requests within separate limits', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    const url = new URL(address)
    calls.push({ url, init })
    if (url.pathname === '/users/demo-user') return Response.json({ login: 'Demo-User' })
    if (url.pathname === '/search/commits') {
      return page(Array.from({ length: 14 }, (_, i) =>
        commit(String(i), '2024-03-01T08:15:00Z', 'demo-user/r' + i)), 1000)
    }
    return Response.json({ private: false, language: 'Ruby' })
  })
  const report = await buildReport(publicOptions)
  assert.equal(report.user.login, 'Demo-User')
  assert.equal(report.partial, true)
  assert.match(report.warnings.join(' '), /检索上限/)
  assert.match(report.warnings.join(' '), /主语言/)
  assert.equal(report.repoCount, 14)
  assert.deepEqual(report.languages, [{ name: 'Ruby', count: 12 }, { name: '其他', count: 2 }])
  assert.equal(calls.length, 1 + 9 + 12)
  assert.equal(calls[0].url.pathname, '/users/demo-user')
  assert.equal(calls.filter(({ url }) => url.pathname.startsWith('/repos/demo-user/')).length, 12)
  assert.equal(calls.filter(({ url }) => url.pathname === '/search/commits').length, 9)
  assert.match(calls[1].url.searchParams.get('q'), /^author:Demo-User is:public /)
  for (const { url, init } of calls) {
    assert.equal(url.origin, 'https://api.github.com')
    assert.equal(init.method ?? 'GET', 'GET')
    assert.equal(new Headers(init.headers).has('authorization'), false)
    assert.equal(init.headers['X-GitHub-Api-Version'], '2026-03-10')
  }
})

test('public lookup rejects invalid or mixed identity and preserves upstream 404', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }))
  for (const publicLogin of [undefined, '', 17, 'me/you', 'my--name', 'foo-', '-bar', 'x'.repeat(40)]) {
    await assert.rejects(buildReport({ ...publicOptions, publicLogin }), RangeError)
  }
  await assert.rejects(buildReport({ ...options, publicLogin: 'other' }), RangeError)
  await assert.rejects(buildReport({ ...publicOptions, token: '' }), RangeError)
  assert.equal(mock.mock.callCount(), 0)
  await assert.rejects(buildReport(publicOptions), { status: 404 })
  assert.equal(mock.mock.callCount(), 1)
})

const privateRepo = id => ({
  id, full_name: 'acme/secret-' + id, private: true, fork: true, language: 'Rust'
})
const full = { ...options, privateRepos: [privateRepo(1)] }
function personalCommit(sha, date = '2024-03-17T02:45:00+08:00') {
  return {
    sha, author: { login: 'Coder' },
    commit: {
      author: { date, email: 'never-retain@example.test' },
      committer: { date: '2025-01-03T05:00:00Z' },
      message: 'sensitive commit subject'
    }
  }
}
function publicPage() {
  const item = commit('public', '2024-03-12T11:00:00+08:00')
  item.repository.language = 'Go'
  return page([item])
}

test('full report restricts private requests to selected default branches and deduplicates by SHA privately', async t => {
  const calls = []
  github(t, (url, init) => {
    calls.push({ url, init })
    if (url.pathname === '/search/commits') {
      const shared = commit('shared', '2024-03-17T02:45:00+08:00')
      const ownOnly = commit('own', '2024-02-01T15:00:00Z')
      ownOnly.repository.language = 'Go'
      return page([shared, ownOnly])
    }
    if (url.pathname === '/repos/acme/secret-1/commits') {
      if (url.searchParams.get('page') === '1') {
        return Response.json([
          personalCommit('shared'),
          personalCommit('old', '2023-12-30T23:00:00Z'),
          personalCommit('next', '2024-12-31T16:00:00Z')
        ], { headers: { Link: '<https://example.test/redirect>; rel="next"' } })
      }
      return Response.json([personalCommit('extra', '2023-12-31T16:00:00Z')])
    }
    return Response.json([])
  })
  const report = await buildReport({ ...full, privateRepos: [privateRepo(1), privateRepo(2)] })
  assert.equal(report.mode, 'full')
  assert.equal(report.partial, false)
  assert.equal(report.privateRepoCount, 1)
  assert.equal(report.totalCommits, 3)
  assert.equal(report.calendar['2024-01-01'], 1)
  assert.deepEqual(report.latest, { date: '2024-03-17', time: '02:45', repo: 'acme/secret-1', private: true })
  assert.deepEqual(report.repos, [
    { name: 'acme/secret-1', language: 'Rust', private: true, count: 2 },
    { name: 'coder/test', language: 'Go', private: false, count: 1 }
  ])
  assert.doesNotMatch(JSON.stringify(report), /sensitive|never-retain|secret-2|shared|unit-test-only/i)
  assert.deepEqual(calls.map(({ url }) => url.pathname), [
    '/repos/acme/secret-1/commits', '/repos/acme/secret-2/commits',
    '/search/commits', '/repos/acme/secret-1/commits'
  ])
  for (const { url, init } of calls) {
    assert.equal(init.body, undefined)
    if (url.pathname === '/search/commits') {
      assert.match(url.searchParams.get('q'), /author:coder is:public/)
      continue
    }
    assert.equal(url.searchParams.get('author'), 'coder')
    assert.equal(url.searchParams.get('per_page'), '100')
    assert.equal(url.searchParams.has('sha'), false)
    assert.equal(url.searchParams.get('since'), '2023-12-01T00:00:00Z')
    assert.equal(url.searchParams.get('until'), '2025-02-01T00:00:00Z')
  }
  assert.equal(calls.at(-1).url.searchParams.get('page'), '2')
})

test('private account selection is rejected before networking if invalid or anonymous', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }))
  for (const privateRepos of [
    null, [], [null], [privateRepo(1), privateRepo(1)],
    [{ ...privateRepo(1), private: false }], [{ ...privateRepo(1), full_name: 'test/..' }],
    [{ ...privateRepo(1), full_name: 'org/test/contents' }],
    Array.from({ length: 101 }, (_, i) => privateRepo(i + 1))
  ]) {
    await assert.rejects(buildReport({ ...full, privateRepos }), RangeError)
  }
  await assert.rejects(buildReport({ ...publicOptions, privateRepos: full.privateRepos }), RangeError)
  assert.equal(mock.mock.callCount(), 0)
})

test('private records survive public rate limiting and a public mirror cannot relabel them', async t => {
  let limited = true
  github(t, url => {
    if (url.pathname !== '/search/commits') return Response.json([personalCommit('s1')])
    if (limited) return new Response('', { status: 403 })
    const hidden = commit('not-authorized', '2024-04-01T08:15:00Z', 'hidden/repository')
    hidden.repository.private = true
    return page([hidden, commit('stale', '2024-04-01T08:15:00Z', 'ACME/secret-1')])
  })
  for (const isLimited of [true, false]) {
    limited = isLimited
    const report = await buildReport(full)
    assert.equal(report.partial, true)
    assert.equal(report.totalCommits, 1)
    assert.equal(report.privateRepoCount, 1)
    assert.equal(report.latest.private, true)
    assert.doesNotMatch(report.warnings.join(' '), /acme|secret|hidden|repository/i)
  }
})

test('partial private permissions keep public results and never disclose denied names or error bodies', async t => {
  let includePublic = true
  let status = 404
  github(t, url => {
    if (url.pathname === '/search/commits') return includePublic ? publicPage() : page([])
    if (status === 504) throw new DOMException('acme/secret-1', 'TimeoutError')
    return new Response('upstream details about acme/secret-1', { status })
  })
  for (status of [403, 404, 504]) {
    const report = await buildReport(full)
    assert.equal(report.mode, 'full')
    assert.equal(report.partial, true)
    assert.equal(report.totalCommits, 1)
    assert.equal(report.privateRepoCount, 0)
    assert.equal(report.latest.private, false)
    assert.doesNotMatch(JSON.stringify(report), /acme|secret|upstream/i)
  }
  status = 401
  await assert.rejects(buildReport(full), { status: 401 })
  includePublic = false
  for (status of [403, 404, 504]) await assert.rejects(buildReport(full), { status: 502 })
})

test('each selected private repo receives a first-page slot before repeated pages, with bounded requests', async t => {
  const pages = []
  let inFlight = 0
  let peak = 0
  github(t, async url => {
    if (url.pathname === '/search/commits') return page([])
    pages.push(Number(url.searchParams.get('page')))
    peak = Math.max(peak, ++inFlight)
    await new Promise(resolve => setImmediate(resolve))
    inFlight--
    return Response.json([personalCommit(url.pathname)], { headers: { Link: '<next>; rel="next"' } })
  })
  const report = await buildReport({
    ...full, privateRepos: Array.from({ length: 100 }, (_, i) => privateRepo(i + 1))
  })
  assert.equal(report.partial, true)
  assert.match(report.warnings.join(' '), /分页上限/)
  assert.doesNotMatch(report.warnings.join(' '), /secret/)
  assert.equal(report.privateRepoCount, 100)
  assert.equal(report.totalCommits, 100)
  assert.equal(peak, 2)
  assert.equal(pages.length, 150)
  assert.deepEqual(pages.slice(0, 100), Array(100).fill(1))
})

test('public progress counts completed pages and metadata, with bounded parallel batches', async t => {
  const events = []
  const active = { public: 0, languages: 0 }
  const peak = { ...active }
  t.mock.method(globalThis, 'fetch', async address => {
    const url = new URL(address)
    if (url.pathname === '/users/demo-user') return Response.json({ login: 'demo-user' })
    const stage = url.pathname === '/search/commits' ? 'public' : 'languages'
    peak[stage] = Math.max(peak[stage], ++active[stage])
    await new Promise(resolve => setImmediate(resolve))
    active[stage]--
    if (stage === 'languages') return Response.json({ private: false, language: 'Go' })
    const number = Number(url.searchParams.get('page'))
    return page(Array.from({ length: 100 }, (_, i) =>
      commit(number + '-' + i, '2024-04-15T00:00:00Z', 'demo-user/r' + i % 12)), 500)
  })
  const report = await buildReport({ ...publicOptions, onProgress: event => events.push(event) })
  assert.equal(report.totalCommits, 500)
  assert.equal(report.partial, false)
  assert.deepEqual(peak, { public: 2, languages: 3 })
  assert.deepEqual(events, [
    { stage: 'profile' },
    ...Array.from({ length: 6 }, (_, pages) => ({ stage: 'public', pages })),
    ...Array.from({ length: 13 }, (_, repos) => ({ stage: 'languages', repos, total: 12 })),
    { stage: 'summary' }
  ])
})

test('full report progress only contains stage names and actual successful counts', async t => {
  const events = []
  github(t, url => {
    if (url.pathname === '/search/commits') return page([commit('pub', '2024-04-15T00:00:00Z')])
    if (url.pathname === '/graphql') return Response.json({ data: { nodes: [{
      nameWithOwner: 'coder/test', isPrivate: false, primaryLanguage: { name: 'Go' }
    }] } })
    if (url.pathname.includes('secret-2')) return new Response('', { status: 404 })
    return Response.json([personalCommit('private-id')])
  })
  const report = await buildReport({
    ...full, privateRepos: [privateRepo(1), privateRepo(2)], onProgress: event => events.push(event)
  })
  assert.equal(report.partial, true)
  assert.equal(report.privateRepoCount, 1)
  assert.deepEqual(events[0], { stage: 'profile' })
  assert.deepEqual(events.slice(1, 5).sort((a, b) => a.stage.localeCompare(b.stage)), [
    { stage: 'private', pages: 0 }, { stage: 'private', pages: 1 },
    { stage: 'public', pages: 0 }, { stage: 'public', pages: 1 }
  ])
  assert.deepEqual(events.slice(5), [
    { stage: 'languages', repos: 1, total: 2 },
    { stage: 'languages', repos: 2, total: 2 },
    { stage: 'summary' }
  ])
})

test('remaining quota is reserved before sending a new batch, failed lookups do not advance progress', async t => {
  const events = []
  let searches = 0
  let metadata = 0
  t.mock.method(globalThis, 'fetch', async address => {
    const url = new URL(address)
    if (url.pathname === '/users/demo-user') {
      return Response.json({ login: 'demo-user' }, { headers: { 'x-ratelimit-remaining': '1' } })
    }
    if (url.pathname === '/search/commits') {
      searches++
      const response = page([commit('a', '2024-04-15T00:00:00Z'), commit('b', '2024-04-15T00:00:00Z', 'a/b')], 400)
      response.headers.set('x-ratelimit-remaining', '0')
      return response
    }
    metadata++
    return Response.json({ language: 'Go', private: false })
  })
  const report = await buildReport({ ...publicOptions, onProgress: event => events.push(event) })
  assert.equal(searches, 1)
  assert.equal(metadata, 1)
  assert.equal(report.partial, true)
  assert.equal(report.totalCommits, 2)
  assert.deepEqual(events, [
    { stage: 'profile' }, { stage: 'public', pages: 0 }, { stage: 'public', pages: 1 },
    { stage: 'languages', repos: 0, total: 2 }, { stage: 'languages', repos: 1, total: 2 },
    { stage: 'summary' }
  ])
})

test('cancellation during metadata stops the batch, no late progress or summary', async t => {
  const controller = new AbortController()
  const events = []
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    const url = new URL(address)
    if (url.pathname === '/users/demo-user') return Response.json({ login: 'demo-user' })
    if (url.pathname === '/search/commits') {
      return page(Array.from({ length: 9 }, (_, i) => commit(String(i), '2024-01-01T01:00:00Z', 'demo-user/r' + i)))
    }
    requests++
    await new Promise(resolve => setImmediate(resolve))
    init.signal.throwIfAborted()
    return Response.json({ language: 'Go', private: false })
  })
  await assert.rejects(buildReport({
    ...publicOptions, signal: controller.signal, onProgress(event) {
      events.push(event)
      if (event.stage === 'languages' && event.repos === 1) controller.abort()
    }
  }), { name: 'AbortError' })
  assert.equal(requests, 3)
  assert.deepEqual(events.at(-1), { stage: 'languages', repos: 1, total: 9 })
})
