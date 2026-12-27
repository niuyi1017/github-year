import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { createSetup } from '../setup.mjs'

const app = {
  id: 7, slug: 'year-test-app', owner: { type: 'User' },
  client_id: 'Iv1.mockClientId', client_secret: 'mockSecretOnlyForLocalTesting',
  pem: 'unusedPrivateKey', webhook_secret: 'unusedHookSecret',
  external_url: 'http://127.0.0.1:4178/', html_url: 'https://github.com/apps/year-test-app',
  permissions: { metadata: 'read', contents: 'read' }, events: [],
}
const missing = async () => { throw Object.assign(new Error(), { code: 'ENOENT' }) }
const host = '127.0.0.1:4179'
const code = 'fakeTemporaryCode1234'

async function fixture(t, overrides = {}) {
  const calls = []
  const writes = []
  const results = []
  let now = 0
  const { server, url } = await createSetup({
    statImpl: missing, now: () => now,
    fetchImpl: async (url, init) => {
      calls.push({ url, ...init })
      return Response.json(app, { status: 201 })
    },
    writeImpl: async (...args) => writes.push(args),
    finish: success => results.push(success),
    ...overrides,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const start = new URL(url).pathname
  async function visit(path, cookie = '', hostname = host, method = 'GET') {
    const response = await new Promise((resolve, reject) => {
      request({
        host: '127.0.0.1', port: server.address().port, path, method,
        headers: { Host: hostname, Cookie: cookie },
      }, resolve).on('error', reject).end()
    })
    let html = ''
    response.setEncoding('utf8')
    for await (const chunk of response) html += chunk
    const headers = response.headers
    assert.doesNotMatch(html + JSON.stringify(headers),
      /mockClientId|mockSecret|unusedPrivateKey|unusedHookSecret|fakeTemporaryCode|privateError/)
    return { status: response.statusCode, html, headers }
  }
  async function begin() {
    const first = await visit(start)
    assert.equal(first.status, 200)
    const cookie = first.headers['set-cookie'][0].split(';')[0]
    const state = first.html.match(/apps\/new\?state=([\w-]{43})"/)[1]
    return { first, cookie, callback: `/manifest/callback?code=${code}&state=${state}` }
  }
  return { start, begin, calls, writes, results, visit, expire: () => { now += 600_000 } }
}

test('one explicit personal app form, safe defaults and exclusive minimal .env write', async t => {
  const { start, begin, visit, calls, writes, results } = await fixture(t)
  assert.match(start, /^\/start\/[\w-]{43}$/)
  const { first, cookie, callback } = await begin()
  assert.equal(calls.length, 0)
  assert.match(first.headers['set-cookie'][0], /Path=\/manifest; HttpOnly; SameSite=Lax; Max-Age=600/)
  assert.match(first.html, /action="https:\/\/github.com\/settings\/apps\/new\?state=[\w-]+" method="post"/)
  assert.doesNotMatch(first.html, /<script/)
  const manifest = JSON.parse(first.html.match(/name="manifest" value="([^"]+)"/)[1].replaceAll('&quot;', '"'))
  assert.equal(manifest.public, false)
  assert.equal(manifest.hook_attributes.active, false)
  assert.equal(manifest.request_oauth_on_install, false)
  assert.deepEqual(manifest.default_permissions, { contents: 'read' })
  assert.deepEqual(manifest.default_events, [])
  assert.deepEqual(manifest.callback_urls, ['http://127.0.0.1:4178/auth/callback'])
  assert.equal(manifest.redirect_url, 'http://127.0.0.1:4179/manifest/callback')
  const done = await visit(callback, cookie)
  assert.equal(done.status, 303)
  assert.equal(done.headers.location, '/manifest/result')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.github.com/app-manifests/' + code + '/conversions')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].redirect, 'error')
  assert.equal(writes.length, 1)
  const [file, content, options] = writes[0]
  assert.equal(file.href, new URL('../.env', import.meta.url).href)
  assert.deepEqual(options, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  assert.equal(content, `GITHUB_APP_SLUG=${app.slug}\nGITHUB_APP_CLIENT_ID=${app.client_id}\nGITHUB_APP_CLIENT_SECRET=${app.client_secret}\n`)
  assert.equal((await visit(callback, cookie)).status, 410)
  const result = await visit(done.headers.location, cookie)
  assert.match(result.html, /https:\/\/github.com\/apps\/year-test-app\/installations\/new/)
  assert.deepEqual(results, [true])
  assert.equal((await visit(done.headers.location, cookie)).status, 410)
  assert.equal(calls.length, 1)
})

test('requires exact host, unused URL, browser cookie, state and a ten-minute window', async t => {
  const { start, begin, visit, calls, expire, writes } = await fixture(t)
  assert.equal((await visit(start, '', 'malicious.example')).status, 403)
  assert.equal((await visit(start, '', host, 'POST')).status, 405)
  assert.equal((await visit('/')).status, 403)
  const { callback, cookie } = await begin()
  assert.equal((await visit(start, cookie)).status, 410)
  assert.equal((await visit(callback)).status, 403)
  assert.equal((await visit(callback + '-wrong', cookie)).status, 403)
  assert.equal((await visit(callback + '&state=other', cookie)).status, 403)
  assert.equal((await visit(callback, cookie, 'localhost:4179')).status, 403)
  expire()
  assert.equal((await visit(callback, cookie)).status, 410)
  assert.equal(calls.length, 0)
  assert.equal(writes.length, 0)
})

test('existing env stops startup, late file creation is not overwritten or disclosed', async t => {
  assert.equal(await createSetup({ statImpl: async () => ({}) }), null)
  const { begin, visit, results } = await fixture(t, {
    writeImpl: async () => { throw Object.assign(new Error('privateError'), { code: 'EEXIST' }) },
  })
  const { cookie, callback } = await begin()
  await visit(callback, cookie)
  assert.equal((await visit('/manifest/result', cookie)).status, 400)
  assert.deepEqual(results, [false])
})

test('conversion failure, unexpected permissions, alternate ownership, callbacks and unsafe fields are rejected', async t => {
  for (const patch of [
    null, { permissions: { contents: 'write', metadata: 'read' } },
    { permissions: { ...app.permissions, issues: 'read' } }, { owner: { type: 'Organization' } },
    { client_secret: app.client_secret + '\nEXTRA=1' }, { slug: 'invalid/name' },
    { events: ['push'] }, { public: true }, { hook_attributes: { active: true } },
    { callback_urls: ['https://example.org'] }, { request_oauth_on_install: true },
  ]) {
    const { begin, visit, writes } = await fixture(t, { fetchImpl: async () => {
      if (!patch) throw new Error('privateError')
      return Response.json({ ...app, ...patch }, { status: 201 })
    } })
    const { cookie, callback } = await begin()
    const response = await visit(callback, cookie)
    assert.equal((await visit(response.headers.location, cookie)).status, 400)
    assert.equal(writes.length, 0)
  }
})

const site = 'https://github-year-example.vercel.app'
const operator = 'example-user'
const productionApp = {
  ...app, public: true, owner: { type: 'User', login: operator },
  external_url: site, callback_urls: [site + '/auth/callback'],
}

test('production target pins a Vercel HTTPS origin, a GitHub login and a save callback', async () => {
  const deployment = { origin: site, owner: operator, save: async () => {} }
  for (const patch of [
    ...['http://year.vercel.app', 'https://vercel.app', 'https://year.vercel.app.evil.example',
      'https://year.vercel.app/path', site + '/..', site + '?foo', site + '#fragment', site + ':8080',
      'https://foo@year.vercel.app', 'https://-year.vercel.app', 'https://127.0.0.1'].map(origin => ({ origin })),
    ...['', '-user', 'a--b', 'bad_name', 'a'.repeat(40), '<script>'].map(owner => ({ owner })),
    { save: null },
  ]) {
    await assert.rejects(createSetup({ deployment: { ...deployment, ...patch } }), /站点和个人账号/)
  }
})

test('public app confirmation and credentials are bound to production, without local file access', async t => {
  const saving = Promise.withResolvers()
  const saved = Promise.withResolvers()
  let localCalls = 0
  const options = {
    deployment: { origin: site, owner: operator, save: async credentials => {
      saving.resolve(credentials)
      await saved.promise
    } },
    statImpl: async () => { localCalls++ },
    activate: () => { localCalls++ },
    fetchImpl: async () => Response.json(productionApp, { status: 201 }),
  }
  const { begin, visit, writes, results } = await fixture(t, options)
  const { first, callback, cookie } = await begin()
  assert.match(first.html, /Vercel Production/)
  assert.match(first.html, /@example-user/)
  assert.match(first.html, /无需安装到私有仓库/)
  assert.doesNotMatch(first.html, /\.env|只有你能安装/)
  const manifest = JSON.parse(first.html.match(/name="manifest" value="([^"]+)"/)[1].replaceAll('&quot;', '"'))
  assert.equal(manifest.public, true)
  assert.equal(manifest.url, site + '/')
  assert.deepEqual(manifest.callback_urls, [site + '/auth/callback'])
  assert.equal(manifest.redirect_url, 'http://127.0.0.1:4179/manifest/callback')
  assert.equal(manifest.hook_attributes.active, false)
  assert.equal(manifest.request_oauth_on_install, false)
  assert.deepEqual(manifest.default_permissions, { contents: 'read' })
  assert.deepEqual(manifest.default_events, [])
  assert.equal((await visit(callback)).status, 403)
  assert.equal((await visit(callback + '-wrong', cookie)).status, 403)
  const pending = visit(callback, cookie)
  const creds = await Promise.race([saving.promise, pending.then(() => null)])
  assert.deepEqual(creds, { appSlug: app.slug, appClientId: app.client_id, appClientSecret: app.client_secret })
  assert.equal((await visit('/manifest/result', cookie)).status, 410)
  assert.equal((await visit(callback, cookie)).status, 410)
  assert.deepEqual(results, [])
  saved.resolve()
  const done = await pending
  const result = await visit(done.headers.location, cookie)
  assert.equal(result.status, 200)
  assert.ok(result.html.includes('href="' + site + '/"'))
  assert.match(result.html, /返回年报/)
  assert.deepEqual(results, [true])
  assert.equal(localCalls, 0)
  assert.deepEqual(writes, [])
})

test('public deployment rejects wrong owners, permissions and site settings before saving', async t => {
  for (const patch of [
    { owner: { type: 'User', login: 'another-user' } }, { owner: { type: 'User' } },
    { owner: { type: 'Organization', login: operator } }, { public: false },
    { permissions: { contents: 'write', metadata: 'read' } },
    { permissions: { ...app.permissions, issues: 'read' } }, { hook_attributes: { active: true } },
    { external_url: site + '/path' }, { callback_urls: ['https://elsewhere.vercel.app/auth/callback'] },
  ]) {
    let saves = 0
    const { begin, visit, writes, results } = await fixture(t, {
      deployment: { origin: site, owner: operator, save: async () => { saves++ } },
      fetchImpl: async () => Response.json({ ...productionApp, ...patch }, { status: 201 }),
    })
    const { callback, cookie } = await begin()
    const response = await visit(callback, cookie)
    assert.equal((await visit(response.headers.location, cookie)).status, 400)
    assert.equal(saves, 0)
    assert.deepEqual(results, [false])
    assert.deepEqual(writes, [])
  }
})

test('failed production save exposes no details and never falls back to writing .env', async t => {
  let saves = 0
  const { begin, visit, writes, results } = await fixture(t, {
    deployment: { origin: site + '/', owner: operator, save: async () => {
      saves++
      throw new Error('privateError ' + app.client_secret)
    } },
    fetchImpl: async () => Response.json(productionApp, { status: 201 }),
  })
  const { callback, cookie } = await begin()
  const response = await visit(callback, cookie)
  const result = await visit(response.headers.location, cookie)
  assert.equal(result.status, 400)
  assert.match(result.html, /勿重复创建/)
  assert.equal((await visit(callback, cookie)).status, 410)
  assert.equal(saves, 1)
  assert.deepEqual(writes, [])
  assert.deepEqual(results, [false])
})
