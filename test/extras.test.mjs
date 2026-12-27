import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { request } from 'node:http'
import { createYearServer } from '../server.mjs'
import { extraPaths, readExtra } from '../server/extras.mjs'
import { buildBadges, parseBadges } from '../server/badges.mjs'

const origin = 'https://report.example'
const token = 'fake-access-only'
const paths = ['/api/history', '/api/impact', '/api/lines', '/api/badges']
const builders = build => new Map(paths.map(path => [path, args => build(path, args)]))
const card = (label, tier = 'default') =>
  `<img class="achievement-badge-card" alt="Achievement: ${label}" src="/badge-${tier}-abcdef12.png">`
const html = content => new Response(content, { headers: { 'Content-Type':'text/html; charset=utf-8' } })

// All outbound calls, including the authorization-code exchange, are simulated.
// Only the ephemeral server under test is contacted over the loopback interface.
async function fixture(t, extraBuilders, upstream) {
  const calls = []
  const fetchImpl = async (url, options) => {
    calls.push({url, options})
    if (url === 'https://github.com/login/oauth/access_token') {
      return Response.json({ access_token: token, scope: '' })
    }
    if (!upstream) throw new Error('Unexpected external request')
    return upstream(url, options)
  }
  const server = createYearServer({
    baseUrl:origin, appSlug:'test-year', appClientId:'fake-id', appClientSecret:'fake-secret',
    fetchImpl, extraBuilders,
  })
  server.listen(0, '127.0.0.1')
  await once(server,'listening')
  t.after(() => server.close())

  async function visit(path, cookie = '', method = 'POST', headers = { Origin:origin }, payload = '') {
    const response = await new Promise((resolve, reject) => {
      request({
        host:'127.0.0.1', port:server.address().port, method, path,
        headers:{ Host:new URL(origin).host, Cookie:cookie, ...headers },
      }, resolve).on('error', reject).end(payload)
    })
    const { headers:reply, statusCode:status } = response
    let body = ''
    response.setEncoding('utf8')
    for await (const chunk of response) body += chunk
    assert.doesNotMatch(body + JSON.stringify(reply), /fake-access-only|fake-secret|private-error|secret-project/)
    assert.equal(reply['cache-control'],'no-store')
    return {
      status, body:body ? JSON.parse(body) : null, location:reply.location,
      cookie:reply['set-cookie']?.at(-1).split(';')[0],
    }
  }
  async function login(mode='public') {
    const start = await visit('/auth/github?year=2024&mode='+mode,'','GET')
    const state = new URL(start.location).searchParams.get('state')
    const done = await visit('/auth/callback?code=stub&state='+state,start.cookie,'GET')
    assert.equal(done.status,303)
    assert.match(done.location,/connected=1/)
    return done.cookie
  }
  return { visit, login, calls, fetchImpl }
}

test('all four extra endpoints require a same-origin POST and a valid session', async t => {
  assert.deepEqual([...extraPaths].sort(), [...paths].sort())
  const inputs = []
  const f = await fixture(t, builders((path,args) => {
    inputs.push({path,args})
    return {login:'alice',path}
  }))
  const cookie = await f.login()
  for (const path of paths) {
    assert.equal((await f.visit(path)).status,401)
    assert.equal((await f.visit(path,'invalid')).status,401)
    assert.equal((await f.visit(path,cookie,'GET')).status,405)
    assert.equal((await f.visit(path,cookie,'POST',{})).status,403)
    assert.equal((await f.visit(path,cookie,'POST',{Origin:'https://elsewhere.example'})).status,403)
    assert.equal((await f.visit(path,cookie,'POST',{Origin:origin,'Sec-Fetch-Site':'cross-site'})).status,403)
    assert.equal((await f.visit(path+'?year=1900',cookie)).body.error,'year')
    assert.equal((await f.visit(path+'?timeZone=Unknown',cookie)).body.error,'time_zone')
  }
  assert.equal(inputs.length,0)
  for (const path of paths) {
    const result = await f.visit(path+'?year=2024&timeZone=Europe%2FLondon&login=bob&token=wrong&mode=full',
      cookie,'POST',{Origin:origin,'Content-Type':'application/json'},JSON.stringify({ids:[9],login:'bob'}))
    assert.equal(result.status,200)
    assert.deepEqual(result.body,{login:'alice',path})
    const {args} = inputs.at(-1)
    assert.ok(args.signal instanceof AbortSignal)
    assert.deepEqual(args,{token,year:2024,timeZone:'Europe/London',signal:args.signal,fetchImpl:f.fetchImpl})
  }
  assert.deepEqual(inputs.map(item => item.path),paths)
  assert.equal(f.calls.length,1)
  await f.visit('/api/logout',cookie)
  for (const path of paths) assert.equal((await f.visit(path,cookie)).status,401)
})

test('extra errors are sanitized and a revoked token invalidates subsequent calls', async t => {
  let code
  const {visit,login} = await fixture(t,builders(() => {
    throw Object.assign(new Error('private-error secret-project '+token),{status:code})
  }))
  const cookie = await login('full')
  for (const [upstream,status,error] of [
    [500,502,'github'], [429,429,'rate_limit'], [403,429,'rate_limit'], [401,401,'unauthorized'],
  ]) {
    code = upstream
    const result = await visit('/api/impact',cookie)
    assert.equal(result.status,status)
    assert.equal(result.body.error,error)
  }
  assert.equal((await visit('/api/session',cookie,'GET')).body.authenticated,false)
  assert.equal((await visit('/api/lines',cookie)).status,401)
})

test('one request per session and section, with independent jobs and logout cancellation', {timeout:4000}, async t => {
  const started = Promise.withResolvers()
  const stopped = Promise.withResolvers()
  const {login,visit} = await fixture(t,builders((path,{signal}) => {
    if (path !== '/api/lines') return {login:'alice'}
    started.resolve()
    return new Promise(resolve => signal.addEventListener('abort',() => {
      stopped.resolve()
      resolve({login:'alice',name:'secret-project'})
    },{once:true}))
  }))
  const cookie = await login()
  const pending = visit('/api/lines',cookie)
  await started.promise
  const duplicate = await visit('/api/lines',cookie)
  assert.equal(duplicate.status,409)
  assert.equal(duplicate.body.error,'busy')
  assert.equal((await visit('/api/history',cookie)).status,200)
  assert.equal((await visit('/api/logout',cookie)).status,200)
  await stopped.promise
  assert.notEqual((await pending).status,200)
})

test('client disconnect discards a late result and releases the slot', async () => {
  const res = new EventEmitter()
  const session = {token}
  let active
  const result = Promise.withResolvers()
  const pending = readExtra('/api/lines',session,{},res,builders((path,args) => {
    active = args.signal
    return result.promise
  }))
  res.emit('close')
  assert.ok(active.aborted)
  result.resolve({name:'secret-project'})
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal(session.extras.size,0)
  assert.deepEqual(await readExtra('/api/lines',session,{},new EventEmitter(),builders(() => ({commits:4}))),{commits:4})
})

test('badge parsing keeps names and tiers only, caps results and treats missing cards as unavailable', () => {
  const ignored = [
    '<img alt="Achievement: Fake">',
    '<img class="achievement-badge-card" alt="Achievement: unsafe/script">',
    card('X'.repeat(81)),
    '<a href="https://unknown.example/secret-project">GitHub</a>',
  ].join('')
  assert.deepEqual(parseBadges(ignored),{available:false,badges:[]})
  const content = ignored + card('Pull Shark','gold') + card('Pull Shark','gold') +
    card('Quickdraw','silver') + card('Pair Extraordinaire','bronze') + card('YOLO')
  assert.deepEqual(parseBadges(content),{available:true,badges:[
    {name:'Pull Shark',level:'gold'}, {name:'Quickdraw',level:'silver'},
    {name:'Pair Extraordinaire',level:'bronze'}, {name:'YOLO',level:'default'}
  ]})
  assert.equal(parseBadges(Array.from({length:105},(_,i)=>card('Badge '+i)).join('')).badges.length,100)
})

test('default badge route reads only the authenticated profile, without forwarding token or cookies to HTML', async t => {
  const {visit,login,calls} = await fixture(t,undefined,url=>url==='https://api.github.com/user'
    ? Response.json({login:'alice',bio:'secret-project'})
    : html('<script>private-error</script>'+card('Pull Shark','gold')))
  const response = await visit('/api/badges?login=bob&url=https://elsewhere.example',await login())
  assert.deepEqual(response.body,{login:'alice',available:true,badges:[{name:'Pull Shark',level:'gold'}]})
  assert.equal(calls.length,3)
  const [,profile,page] = calls
  assert.equal(profile.url,'https://api.github.com/user')
  assert.equal(profile.options.headers.Authorization,'Bearer '+token)
  assert.equal(page.url,'https://github.com/alice?tab=achievements')
  assert.equal(page.options.credentials,'omit')
  assert.equal(page.options.redirect,'error')
  assert.equal(profile.options.redirect,'error')
  assert.equal(page.options.signal,profile.options.signal)
  assert.doesNotMatch(JSON.stringify(page.options.headers),/authorization|cookie|fake-access-only/i)
})

test('badges refuse unexpected profile paths, wrong MIME types, oversized HTML and upstream failure', async () => {
  for (const login of ['bad/name','alice?tab=other','x'.repeat(40),'']) {
    let requests=0
    await assert.rejects(buildBadges({token,fetchImpl:async () => {
      requests++
      return Response.json({login})
    }}),/profile/)
    assert.equal(requests,1)
  }
  for (const page of [Response.json({text:card('Fake')}),html('x'.repeat(1_500_001)),new Response('private-error',{status:403})]) {
    await assert.rejects(buildBadges({token,fetchImpl:async url=>url==='https://api.github.com/user'
      ? Response.json({login:'alice'}) : page}),/badges|size/)
  }
  await assert.rejects(buildBadges({token,fetchImpl:async ()=>new Response('private-error',{status:401})}),{status:401})
})
