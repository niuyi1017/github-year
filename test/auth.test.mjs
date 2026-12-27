import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { once } from 'node:events'
import { createYearServer } from '../server.mjs'

// Use an ephemeral local port and simulate the Host header of the HTTPS reverse proxy.
const origin = 'https://annual.example'
const grant = { access_token: 'test-only-token', scope: '' }
const local = { baseUrl: 'http://127.0.0.1:4178', clientId: '', clientSecret: '' }
const noApp = {fullAvailable:false,fullSession:false,installUrl:null}
const app = {appClientId:'new-client',appClientSecret:'new-secret',appSlug:'year-test'}
const streamHeaders = { Accept: 'application/x-ndjson' }

function streamEvents(response) {
  assert.equal(response.status, 200)
  assert.match(response.headers['content-type'], /^application\/x-ndjson\b/)
  assert.equal(response.headers['x-accel-buffering'], 'no')
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.ok(response.body.endsWith('\n'))
  return response.body.slice(0, -1).split('\n').map(line => JSON.parse(line))
}

async function fixture(t, options = {}) {
  const trades = []
  const server = createYearServer({
    baseUrl: origin, clientId: 'fake-id', clientSecret: 'test-only-secret',
    fetchImpl: async (url, init) => {
      trades.push({ url, ...init })
      return Response.json(grant)
    },
    reportBuilder: async () => ({ commits: 7 }),
    ...options,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  function visit(path, cookie = '', method = 'GET', headers = {}, signal, payload) {
    return new Promise((resolve, reject) => {
      request({
        host: '127.0.0.1', port: server.address().port, path, method, signal,
        headers: { Host: new URL(options.baseUrl || origin).host, Cookie: cookie, ...headers },
      }, response => {
        let body = ''
        response.setEncoding('utf8')
        response.on('error', reject)
        response.on('data', chunk => { body += chunk })
        response.on('end', () => {
          assert.doesNotMatch(body + JSON.stringify(response.headers), /test-only-(secret|token)/)
          resolve({
            status: response.statusCode, headers: response.headers, location: response.headers.location,
            body: response.headers['content-type']?.includes('application/json') ? JSON.parse(body) : body,
            cookie: response.headers['set-cookie']?.at(-1).split(';')[0],
          })
        })
      }).on('error', reject).end(payload)
    })
  }
  async function begin(mode='public', lang) {
    const query = new URLSearchParams({ year: '2024', mode })
    if (lang !== undefined) query.set('lang', lang)
    const start = await visit('/auth/github?' + query)
    const params = new URL(start.location).searchParams
    const callback = '/auth/callback?code=fake-code&state=' + params.get('state')
    return { start, params, callback }
  }
  async function login(mode='public') {
    const { callback, start } = await begin(mode)
    return (await visit(callback, start.cookie)).cookie
  }
  function full(cookie, ids, from=origin) {
    return visit('/api/full-report?year=2024', cookie, 'POST',
      {Origin:from,'Content-Type':'application/json'}, undefined, JSON.stringify({ids}))
  }
  return { visit, begin, login, trades, full }
}

test('no credentials still allow preview, and static files cannot expose server configuration', async t => {
  const { visit, trades } = await fixture(t, { clientSecret: '' })
  assert.deepEqual((await visit('/api/session')).body, { ...noApp, shareUrl:origin+'/', configured: false, authenticated: false, publicLookup: false })
  assert.equal((await visit('/api/public-report?login=name')).status, 403)
  assert.equal((await visit('/auth/github')).location, '/?error=unconfigured')
  assert.equal((await visit('/api/report')).status, 401)
  for (const path of ['/.env', '/..%2Fserver.mjs', '/%2e%2e%5Cserver.mjs', '/server/auth.mjs']) {
    assert.equal((await visit(path)).status, 404)
  }
  assert.equal((await visit('/auth/github?year=2007')).status, 400)
  assert.equal((await visit('/auth/github?year=9999')).status, 400)
  assert.equal((await visit('/auth/github', '', 'GET', { Host: 'example.org' })).status, 403)
  assert.equal(trades.length, 0)
})

test('OAuth accepts the new year once it starts in the first time zone', async t => {
  let now = Date.parse('2026-12-31T09:59:59Z')
  t.mock.method(Date, 'now', () => now)
  const { visit } = await fixture(t)
  const path = '/auth/github?year=2027'
  assert.equal((await visit(path)).body.error, 'year')
  now += 1000
  const start = await visit(path)
  assert.equal(start.status, 303)
  const state = new URL(start.location).searchParams.get('state')
  const done = await visit('/auth/callback?code=stub&state=' + state, start.cookie)
  assert.equal(done.location, '/?year=2027&connected=1')
  assert.equal((await visit(path + '&timeZone=Asia%2FShanghai')).body.error, 'year')
  assert.equal((await visit(path + '&timeZone=Invalid')).body.error, 'time_zone')
  assert.equal((await visit('/api/report?year=2027', done.cookie)).body.error, 'year')
})

test('report and signed-in extras use the local year on both sides of UTC New Year', async t => {
  let now
  t.mock.method(Date, 'now', () => now)
  const routes = ['/api/history', '/api/impact', '/api/lines', '/api/badges']
  const filters = async ({year, timeZone}) => ({year, timeZone})
  const { visit, login } = await fixture(t, {
    reportBuilder: filters,
    extraBuilders: new Map(routes.map(path => [path, filters])),
  })
  for (const instant of ['2026-12-31T16:30:00Z', '2027-01-01T03:00:00Z']) {
    now = Date.parse(instant)
    const cookie = await login()
    for (const path of ['/api/report', ...routes]) {
      const query = params => visit(path + params, cookie, path === '/api/report' ? 'GET' : 'POST', {Origin: origin})
      const east = {year: 2027, timeZone: 'Asia/Shanghai'}
      assert.deepEqual((await query('')).body, east)
      assert.deepEqual((await query('?year=2027&timeZone=Asia%2FShanghai')).body, east)
      const west = '?timeZone=America%2FLos_Angeles'
      assert.deepEqual((await query(west)).body, {year: 2026, timeZone: 'America/Los_Angeles'})
      assert.equal((await query(west + '&year=2027')).body.error, 'year')
    }
  }
})

test('background music is opt-in and served locally as MP3',async t=>{
  const {visit}=await fixture(t)
  const page=await visit('/')
  const audio=page.body.match(/<audio\b[^>]*>/)?.[0]
  assert.match(audio,/ loop /)
  assert.match(audio,/ preload="none"/)
  assert.doesNotMatch(audio,/ (autoplay|src)\b/)
  const source=audio.match(/ data-src="\.(\/audio\/[^"]+\.mp3)"/)[1]
  const track=await visit(source,'','HEAD')
  assert.equal(track.status,200)
  assert.equal(track.headers['content-type'],'audio/mpeg')
  assert.ok(Number(track.headers['content-length'])>0)
})

test('static assets can be revalidated on return from GitHub, sessions cannot',async t=>{
  const {visit}=await fixture(t)
  const head=await visit('/art/dusk.png','','HEAD')
  assert.equal(head.status,200)
  assert.ok(head.headers.etag)
  assert.ok(+head.headers['content-length']>0)
  const headers={'If-None-Match':head.headers.etag}
  const reused=await visit('/art/dusk.png','','GET',headers)
  assert.equal(reused.status,304)
  assert.equal(reused.body,'')
  const session=await visit('/api/session','','GET',headers)
  assert.equal(session.status,200)
  assert.equal(session.headers['cache-control'],'no-store')
  assert.equal(session.headers.etag,undefined)
})

test('one-time OAuth state binds browser, year and PKCE verifier', async t => {
  const { visit, begin, trades } = await fixture(t)
  const { start, params, callback } = await begin()
  assert.equal(start.status, 303)
  assert.equal(new URL(start.location).origin, 'https://github.com')
  assert.equal(params.get('redirect_uri'), origin + '/auth/callback')
  assert.equal(params.get('scope'), null)
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.match(start.headers['set-cookie'][0], /__Host-.*HttpOnly; SameSite=Lax; Max-Age=600; Secure/)
  assert.equal((await visit(callback)).location, '/?error=state')
  assert.equal((await visit(callback + '-wrong', start.cookie)).location, '/?error=state')
  assert.equal(trades.length, 0)
  const result = await visit(callback, start.cookie)
  assert.equal(result.location, '/?year=2024&connected=1')
  assert.match(result.headers['set-cookie'].at(-1), /HttpOnly; SameSite=Lax; Max-Age=1800; Secure/)
  assert.equal((await visit(callback, start.cookie)).location, '/?error=state')
  assert.equal(trades.length, 1)
  const [exchange] = trades
  assert.equal(exchange.url, 'https://github.com/login/oauth/access_token')
  assert.equal(exchange.method, 'POST')
  assert.equal(exchange.body.get('client_secret'), 'test-only-secret')
  assert.equal(exchange.body.get('redirect_uri'), params.get('redirect_uri'))
  const hash = createHash('sha256').update(exchange.body.get('code_verifier')).digest('base64url')
  assert.equal(hash, params.get('code_challenge'))
  assert.deepEqual((await visit('/api/session', result.cookie)).body, { ...noApp, shareUrl:origin+'/', configured: true, authenticated: true, publicLookup: false })
})

test('denial and unexpected scopes never create a session', async t => {
  const { visit, begin } = await fixture(t, {
    fetchImpl: async () => Response.json({ ...grant, scope: 'repo' }),
  })
  const denied = await begin()
  assert.equal((await visit(denied.callback + '&error=access_denied', denied.start.cookie)).location, '/?error=denied')
  const { callback, start } = await begin()
  const result = await visit(callback, start.cookie)
  assert.equal(result.location, '/?error=scope')
  assert.equal((await visit('/api/session', result.cookie)).body.authenticated, false)
})

test('OAuth returns the original supported language without changing the registered callback', async t => {
  const { visit, begin, trades } = await fixture(t, app)
  for (const [mode, lang, suffix] of [
    ['public', 'en', '&lang=en'],
    ['full', 'en', '&mode=full&lang=en'],
    ['public', 'fr', ''],
    ['public', 'en&mode=full', ''],
  ]) {
    const { start, params, callback } = await begin(mode, lang)
    assert.equal(params.get('redirect_uri'), origin + '/auth/callback')
    const result = await visit(callback + '&lang=zh', start.cookie)
    assert.equal(result.location, '/?year=2024&connected=1' + suffix)
    assert.equal(trades.at(-1).body.get('redirect_uri'), origin + '/auth/callback')
  }
})

test('NDJSON progress allows only known stages and safe counts before the final report', async t => {
  const { visit, login } = await fixture(t, { reportBuilder: async ({ onProgress }) => {
    onProgress({ stage: 'unrecognized', pages: 5, repo: 'luna/hidden' })
    onProgress({ stage: 'profile', login: 'luna', pages: -1, repos: 2.5, total: Number.MAX_SAFE_INTEGER + 1 })
    onProgress({ stage: 'public', pages: 0, repos: 2, total: 9, name: 'luna/hidden', sha: 'private-sha' })
    onProgress({ stage: 'summary', pages: '2', type: 'report', data: { message: 'sensitive' } })
    return { commits: 17 }
  } })
  const response = await visit('/api/report', await login(), 'GET', streamHeaders)
  assert.deepEqual(streamEvents(response), [
    { type: 'progress', stage: 'profile' },
    { type: 'progress', stage: 'public', pages: 0, repos: 2, total: 9 },
    { type: 'progress', stage: 'summary' },
    { type: 'report', status: 200, data: { commits: 17 } },
  ])
})

test('an upstream 401 after progress terminates the stream and invalidates the old cookie', async t => {
  const { visit, login } = await fixture(t, { reportBuilder: async ({ onProgress }) => {
    onProgress({ stage: 'profile' })
    throw Object.assign(new Error('sensitive upstream details'), { status: 401 })
  } })
  const cookie = await login()
  const response = await visit('/api/report', cookie, 'GET', streamHeaders)
  const events = streamEvents(response)
  assert.equal(events.length, 2)
  assert.deepEqual(events[0], { type: 'progress', stage: 'profile' })
  assert.equal(events[1].type, 'error')
  assert.equal(events[1].status, 401)
  assert.equal(events[1].data.error, 'unauthorized')
  assert.doesNotMatch(response.body, /sensitive upstream details/)
  assert.equal((await visit('/api/session', cookie)).body.authenticated, false)
  assert.equal((await visit('/api/report', cookie)).status, 401)
})

test('reports pass validated filters to the session owner and logout drops the session', async t => {
  const calls = []
  const { visit, login } = await fixture(t, { reportBuilder: async args => {
    calls.push(args)
    return { commits: 5 }
  } })
  const cookie = await login()
  assert.equal((await visit('/api/report?timeZone=Invalid', cookie)).status, 400)
  assert.equal((await visit('/api/report', cookie, 'GET', { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  const report = await visit('/api/report?year=2024&timeZone=Asia%2FShanghai', cookie)
  assert.deepEqual(report.body, { commits: 5 })
  assert.equal(report.headers['cache-control'], 'no-store')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].year, 2024)
  assert.equal(calls[0].timeZone, 'Asia/Shanghai')
  assert.equal(calls[0].token, grant.access_token)
  assert.equal((await visit('/api/logout', cookie, 'POST', { Origin: 'https://evil.example' })).status, 403)
  assert.equal((await visit('/api/logout', cookie)).status, 405)
  assert.equal((await visit('/api/logout', cookie, 'POST', { Origin: origin })).status, 200)
  assert.equal((await visit('/api/report', cookie)).status, 401)
})

test('upstream failures are sanitized and revoked credentials are dropped', async t => {
  let status = 500
  const { visit, login } = await fixture(t, { reportBuilder: async () => {
    throw Object.assign(new Error(grant.access_token), { status })
  } })
  const cookie = await login()
  assert.equal((await visit('/api/report', cookie)).status, 502)
  status = 429
  assert.equal((await visit('/api/report', cookie)).status, 429)
  status = 401
  assert.equal((await visit('/api/report', cookie)).status, 401)
  assert.equal((await visit('/api/session', cookie)).body.authenticated, false)
})

test('one report runs per session, and logout cancels an in-flight request', async t => {
  const started = Promise.withResolvers()
  const { visit, login } = await fixture(t, { reportBuilder: ({ signal }) => {
    started.resolve()
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  } })
  const cookie = await login()
  const pending = visit('/api/report', cookie)
  await started.promise
  assert.equal((await visit('/api/report', cookie)).status, 409)
  await visit('/api/logout', cookie, 'POST', { Origin: origin })
  assert.equal((await pending).status, 401)
})

test('public lookup only works directly on loopback without OAuth', async t => {
  const endpoint = '/api/public-report?login=test-1'
  const configured = await fixture(t, { baseUrl: local.baseUrl })
  assert.equal((await configured.visit('/api/session')).body.publicLookup, false)
  assert.equal((await configured.visit(endpoint)).status, 403)
  const { visit } = await fixture(t, local)
  assert.deepEqual((await visit('/api/session')).body, { ...noApp, configured: false, authenticated: false, publicLookup: true })
  assert.equal((await visit('/api/report?login=test-1')).status, 401)
  assert.equal((await visit(endpoint, '', 'GET', { 'X-Forwarded-For': '192.0.2.1' })).status, 403)
  assert.equal((await visit(endpoint, '', 'GET', { Origin: origin })).status, 403)
  assert.equal((await visit(endpoint, '', 'POST')).status, 405)
})

test('public lookup validates login, year and timezone and never supplies a token', async t => {
  const calls = []
  const { visit } = await fixture(t, { ...local, reportBuilder: async args => {
    calls.push(args)
    if (args.publicLogin === 'missing') throw Object.assign(new Error(), { status: 404 })
    return { commits: 4 }
  } })
  const query = login => visit('/api/public-report?login=' + login)
  for (const login of ['', '-name', 'a--b', 'a-', 'user_name', 'a%2Fb', 'a'.repeat(40)]) {
    assert.equal((await query(login)).status, 400)
  }
  assert.equal((await query('ok&year=1997')).status, 400)
  assert.equal((await query('ok&timeZone=Invalid')).status, 400)
  assert.equal(calls.length, 0)
  const response = await query('A1-b&year=2024&timeZone=Europe%2FLondon')
  assert.deepEqual(response.body, { commits: 4 })
  assert.deepEqual(calls[0], { publicLogin: 'A1-b', year: 2024, timeZone: 'Europe/London', signal: calls[0].signal })
  assert.equal((await query('a'.repeat(39))).status, 200)
  assert.equal((await query('Z')).status, 200)
  const missing = await query('missing')
  assert.equal(missing.status, 404)
  assert.match(missing.body.message, /用户不存在/)
})

test('public lookups share one slot and client cancellation releases it', { timeout: 3000 }, async t => {
  const started = Promise.withResolvers()
  const interrupted = Promise.withResolvers()
  const { visit } = await fixture(t, { ...local, reportBuilder: async ({ publicLogin, signal }) => {
    if (publicLogin === 'first') {
      started.resolve()
      signal.addEventListener('abort', interrupted.resolve, { once: true })
      await interrupted.promise
      signal.throwIfAborted()
    }
    return { commits: 2 }
  } })
  const controller = new AbortController()
  const pending = visit('/api/public-report?login=first', '', 'GET', {}, controller.signal)
  await started.promise
  assert.equal((await visit('/api/public-report?login=second')).status, 409)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await interrupted.promise
  assert.equal((await visit('/api/public-report?login=second')).status, 200)
})

test('full consent and credentials are bound to the original login, never to an edited callback',async t=>{
  const old = await fixture(t)
  assert.equal((await old.visit('/auth/github?mode=full')).location,'/?error=app_unconfigured')
  const {visit,begin,trades,full} = await fixture(t, app)
  const pub = await begin()
  assert.equal(pub.params.get('client_id'),'fake-id')
  const result = await visit(pub.callback+'&mode=full',pub.start.cookie)
  assert.equal((await visit('/api/private-repos',result.cookie)).status,403)
  assert.equal((await full(result.cookie,[7])).status,403)
  const requested = await begin('full')
  assert.equal(requested.params.get('client_id'),app.appClientId)
  assert.equal(requested.params.has('scope'),false)
  const completed = await visit(requested.callback,requested.start.cookie)
  assert.equal(completed.location,'/?year=2024&connected=1&mode=full')
  assert.equal(trades[1].body.get('client_secret'),app.appClientSecret)
  assert.deepEqual((await visit('/api/session',completed.cookie)).body,{
    fullSession:true,fullAvailable:true,configured:true,authenticated:true,publicLookup:false,
    installUrl:'https://github.com/apps/year-test/installations/new',shareUrl:origin+'/'
  })
  const one = await fixture(t,{...app,clientId:'',clientSecret:''})
  assert.equal((await one.begin()).params.get('client_id'),app.appClientId)
  assert.equal((await one.visit('/api/private-repos',await one.login())).status,403)
})

test('only selected, currently installed repositories reach the report builder',async t=>{
  const inventory = [
    {id:7,full_name:'luna/hidden',private:true,language:'Rust',fork:false,description:'private text'},
    {id:42,full_name:'luna/second',private:true,language:'Go',fork:false},
    {id:5,full_name:'luna/visible',private:false,language:'Go',fork:false}
  ]
  const calls = []
  let lookups = 0
  const {visit,login,full} = await fixture(t,{...app,
    fetchImpl:async (url,options)=>{
      if(url.includes('access_token')) return Response.json(grant)
      assert.equal(options.headers.Authorization, 'Bearer '+grant.access_token)
      if(new URL(url).pathname==='/user/installations') {
        return Response.json({total_count:1,installations:[
          {id:17,app_slug:app.appSlug,permissions:{contents:'read',metadata:'read'},suspended_at:null}
        ]})
      }
      assert.equal(new URL(url).pathname,'/user/installations/17/repositories')
      lookups++
      return Response.json({total_count:inventory.length,repositories:inventory})
    },
    reportBuilder:async input=>{calls.push(input);return {count:2}}
  })
  assert.equal((await full('',[7])).status,401)
  const cookie=await login('full')
  const list=await visit('/api/private-repos',cookie)
  assert.deepEqual(list.body.repos,[{name:'luna/hidden',id:7},{name:'luna/second',id:42}])
  assert.equal(list.headers['cache-control'],'no-store')
  assert.equal((await visit('/api/full-report',cookie)).status,405)
  assert.equal((await full(cookie,[7],'https://external.example')).status,403)
  for(const ids of [[],[7,7],[-1],['luna/hidden'],[{id:7}],Array.from({length:101},(_,i)=>i+1)]){
    assert.equal((await full(cookie,ids)).status,400)
  }
  assert.equal(lookups,1)
  assert.equal((await full(cookie,[42])).status,200)
  assert.equal(lookups,2)
  assert.deepEqual(calls[0].privateRepos,[inventory[1]])
  inventory.shift()
  assert.equal((await full(cookie,[7])).body.error,'selection_changed')
  const changed = await visit('/api/full-report?year=2024', cookie, 'POST',
    { ...streamHeaders, Origin: origin, 'Content-Type': 'application/json' }, undefined, JSON.stringify({ ids: [7] }))
  const events = streamEvents(changed)
  assert.equal(events.length, 2)
  assert.deepEqual(events[0], { type: 'progress', stage: 'permissions' })
  assert.equal(events[1].type, 'error')
  assert.equal(events[1].status, 409)
  assert.equal(events[1].data.error, 'selection_changed')
  assert.doesNotMatch(changed.body, /luna|hidden|second/)
  assert.equal((await full(cookie,[5])).status,409)
  assert.equal(calls.length,1)
  await visit('/api/report?mode=full&ids=42',cookie)
  assert.equal(calls[1].privateRepos,undefined)
  await visit('/api/logout',cookie,'POST',{Origin:origin})
  assert.equal((await visit('/api/private-repos',cookie)).status,401)
  assert.equal((await full(cookie,[42])).status,401)
})

test('local registration is loopback-only, explicit and enables the app without restarting', async t=>{
  let wizard
  const opts = {...local,setupLauncher:async options=>{
    wizard=options
    return {url:'http://127.0.0.1:4179/start/one-use',close(){}}
  }}
  const {visit,begin} = await fixture(t,opts)
  const headers = {Origin: local.baseUrl,'X-Year-Setup':'start'}
  const start = (h=headers) => visit('/api/local-setup','','POST',h)
  assert.equal((await visit('/api/session')).body.localSetup,true)
  assert.equal((await start({Origin:local.baseUrl})).status,403)
  assert.equal((await start({...headers,Origin:'https://foreign.invalid'})).status,403)
  assert.equal((await start({...headers,'X-Forwarded-For':'192.0.2.99'})).status,403)
  assert.equal((await start()).status,200)
  assert.equal((await start()).status,409)
  wizard.activate(app)
  wizard.done(true)
  const state=(await visit('/api/session')).body
  assert.equal(state.publicLookup,false)
  assert.equal(state.fullAvailable,true)
  assert.equal(state.installUrl,'https://github.com/apps/year-test/installations/new')
  assert.equal((await begin('full')).params.get('client_id'),app.appClientId)
  assert.equal((await start()).status,403)
  const remote=await fixture(t,{...opts,baseUrl:origin})
  assert.equal((await remote.visit('/api/local-setup','','POST',{...headers,Origin:origin})).status,403)
})
