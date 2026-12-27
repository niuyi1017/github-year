import test from 'node:test'
import assert from 'node:assert/strict'
import { listPrivateRepos } from '../server/installations.mjs'

const credentials = { token: 'mock-user-token', appSlug: 'sample-year' }
const install = (id, extra = {}) => ({
  id, app_slug: credentials.appSlug, suspended_at: null, suspended_by: null,
  permissions: { metadata: 'read', contents: 'read' }, ...extra,
})
const repo = (id, extra = {}) => ({
  id, full_name: 'sample/project-' + id, private: true, fork: false, language: null, ...extra,
})
const installs = (items, total_count = items.length) => Response.json({ total_count, installations: items })
const repos = (items, total_count = items.length) => Response.json({ total_count, repositories: items })

function fixture(...pages) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url: new URL(url), ...init })
    return pages.shift()
  }
  return { calls, run: () => listPrivateRepos({ ...credentials, fetchImpl }) }
}

test('uses only user-token endpoints, paginates both lists, deduplicates and minimizes fields', async () => {
  const { calls, run } = fixture(
    installs([install(1)], 3),
    installs([install(2), install(1)], 3),
    repos([repo(7, { description: 'secret text', temp_clone_token: 'must not appear' })], 3),
    repos([repo(9, { private: false }), repo(8, { visibility: 'internal', fork: true, language: 'C++' })], 3),
    repos([repo(7), repo(10, { language: undefined })]),
  )
  assert.deepEqual(await run(), {
    installations: 2, warnings: [],
    repos: [repo(7), repo(8, { fork: true, language: 'C++' }), repo(10)],
  })
  assert.deepEqual(calls.map(c => [c.url.pathname, c.url.searchParams.get('page')]), [
    ['/user/installations', '1'], ['/user/installations', '2'],
    ['/user/installations/1/repositories', '1'], ['/user/installations/1/repositories', '2'],
    ['/user/installations/2/repositories', '1'],
  ])
  for (const call of calls) {
    assert.equal(call.url.origin, 'https://api.github.com')
    assert.equal(call.url.searchParams.get('per_page'), '100')
    assert.equal(call.method, 'GET')
    assert.equal(call.redirect, 'error')
    assert.equal(call.headers.Authorization, 'Bearer ' + credentials.token)
    assert.equal(call.url.href.includes(credentials.token), false)
  }
})

test('slug, suspension and both read permissions must be explicitly verified', async () => {
  const { calls, run } = fixture(installs([
    install(1, { app_slug: 'Sample-Year' }), install(2, { app_slug: undefined }),
    install(3, { suspended_at: '2026-01-01' }), install(4, { suspended_at: undefined }),
    install(5, { suspended_by: { id: 123 } }), install(6, { permissions: {} }),
    install(7, { permissions: { contents: 'read' } }),
    install(8, { permissions: { metadata: 'read', contents: 'write' } }),
    install(9, { permissions: { metadata: 'read', contents: 'read', checks: 'write' } }),
    install(10, { permissions: { metadata: 'read', contents: 'read', issues: 'read' } }),
    install('../untrusted'),
  ]))
  const result = await run()
  assert.equal(calls.length, 1)
  assert.equal(result.installations, 0)
  assert.deepEqual(result.repos, [])
  assert.match(result.warnings.join(''), /暂停/)
  assert.match(result.warnings.join(''), /只读/)
  assert.match(result.warnings.join(''), /应用身份/)
})

test('inaccessible and malformed private repos are omitted without echoing their names', async () => {
  const { run } = fixture(installs([install(10)]), repos([
    repo(11, { permissions: { pull: false } }), repo(12, { full_name: 'sample/..' }),
    repo(13, { full_name: 'sample/private?name' }), repo(14, { private: 'true' }), repo(-1),
  ]))
  const result = await run()
  assert.deepEqual(result.repos, [])
  assert.doesNotMatch(JSON.stringify(result), /sample|private\?name/)
  assert.match(result.warnings.join(''), /没有读取权限/)
})

test('a revoked installation loses its entire result, even if a previous page succeeded', async () => {
  const { run } = fixture(installs([install(4), install(5)]),
    repos([repo(1)], 2), new Response('private details', { status: 404 }), repos([repo(2)]))
  const result = await run()
  assert.equal(result.installations, 1)
  assert.deepEqual(result.repos, [repo(2)])
  assert.match(result.warnings.join(''), /失效/)
})

test('caps installation and combined repository pages and warns on partial results', async () => {
  const { calls, run } = fixture(
    ...Array.from({ length: 5 }, (_, i) => installs([install(i + 1)], 6)),
    repos([repo(1)]),
    ...Array.from({ length: 49 }, (_, i) => repos([repo(i + 2)], 50)),
  )
  const result = await run()
  assert.equal(result.installations, 5)
  assert.equal(result.repos.length, 50)
  assert.equal(calls.length, 55)
  assert.match(result.warnings.join(''), /5 页安装/)
  assert.match(result.warnings.join(''), /50 页上限/)
})

test('rejects missing credentials, normalizes upstream errors and never forwards error bodies', async () => {
  let requests = 0
  const fetchImpl = async () => { requests++; throw new Error('private info') }
  await assert.rejects(listPrivateRepos({ ...credentials, token: '', fetchImpl }), { status: 401 })
  await assert.rejects(listPrivateRepos({ ...credentials, appSlug: '', fetchImpl }), { status: 403 })
  assert.equal(requests, 0)
  await assert.rejects(listPrivateRepos({ ...credentials, fetchImpl }), { status: 502 })
  for (const status of [401, 403, 429, 500, 200]) {
    const { run } = fixture(new Response('private info', { status }))
    await assert.rejects(run, error => {
      assert.equal(error.status, [401, 403, 429].includes(status) ? status : 502)
      assert.doesNotMatch(error.message, /private info|mock-user-token/)
      return true
    })
  }
})

test('caller cancellation stops pagination', async () => {
  const controller = new AbortController()
  let requests = 0
  const fetchImpl = async () => {
    requests++
    controller.abort()
    return installs([install(1)], 3)
  }
  await assert.rejects(listPrivateRepos({ ...credentials, signal: controller.signal, fetchImpl }), { name: 'AbortError' })
  assert.equal(requests, 1)
})
