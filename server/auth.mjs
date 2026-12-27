import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const LOGIN_TTL = 10 * 60
const SESSION_TTL = 30 * 60
const MAX_RECORDS = 2000
const randomId = () => randomBytes(32).toString('base64url')

// Only enabled with a dedicated, randomly generated server secret. Authenticate
// the deployment and cookie purpose as well as the encrypted payload.
function cookieCodec(secret, context) {
  if (typeof secret !== 'string' || secret.trim().length < 32 || !context.origin.startsWith('https://')) {
    throw new Error('跨实例会话需要 HTTPS 和至少 32 个随机字符的 SESSION_SECRET。')
  }
  const key = createHash('sha256').update(secret).digest()
  const aad = kind => Buffer.from(JSON.stringify(['github-year/v1', context, kind]))
  function seal(kind, record) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(aad(kind))
    const ciphertext = cipher.update(JSON.stringify(record), 'utf8')
    const value = Buffer.concat([iv, ciphertext, cipher.final(), cipher.getAuthTag()]).toString('base64url')
    if (value.length > 3800) throw new Error('授权响应过长。')
    return value
  }
  function open(kind, value) {
    if (!value || value.length > 3800) return
    try {
      const bytes = Buffer.from(value, 'base64url')
      if (bytes.length <= 28 || bytes.toString('base64url') !== value) return
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), {authTagLength:16})
      decipher.setAAD(aad(kind))
      decipher.setAuthTag(bytes.subarray(-16))
      const plain = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()])
      const record = JSON.parse(plain.toString('utf8'))
      if (record.id && Number.isSafeInteger(record.expires) && record.expires > Date.now()) return record
    } catch { /* Invalid, expired or rotated cookies require a fresh sign-in. */ }
  }
  return { seal, open }
}

export function createAuth({ origin, clientId, clientSecret, appClientId, appClientSecret, appSlug, sessionSecret, fetchImpl = fetch }) {
  const pending = new Map()
  const sessions = new Map()
  const secure = origin.startsWith('https:')
  const callback = origin + '/auth/callback'
  const legacy = clientId && clientSecret ? {clientId, clientSecret} : null
  const app = appClientId && appClientSecret && /^[a-z0-9][a-z0-9-]*$/i.test(appSlug || '')
    ? {clientId:appClientId, clientSecret:appClientSecret} : null
  const configured = Boolean(legacy || app)
  // A separate OAuth App may continue to handle public reports. Without it,
  // the GitHub App can also authorize a strictly public-only session.
  const credentials = full => full ? app : legacy || app
  const prefix = secure ? '__Host-ghyear_' : 'ghyear_'
  const codec = sessionSecret === undefined ? null : cookieCodec(sessionSecret, {
    origin, publicClient:credentials(false)?.clientId, fullClient:app?.clientId, appSlug
  })
  const retired = new Map()
  const records = kind => kind === 'login' ? pending : sessions

  function read(req, key) {
    const start = prefix + key + '='
    const value = req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(start))?.slice(start.length)
    if (!codec) return value
    const decoded = codec.open(key, value)
    if (!decoded || retired.has(decoded.id)) return
    const { id, ...record } = decoded
    // The same warm instance must share the running report's abort controller.
    const store = records(key)
    if (!store.has(id)) {
      if (store.size >= MAX_RECORDS) sweep()
      if (store.size >= MAX_RECORDS) return
      store.set(id, record)
    }
    return id
  }

  function write(res, key, value, seconds) {
    res.appendHeader('Set-Cookie',
      `${prefix}${key}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`)
  }

  function issue(res, kind, data, seconds) {
    const id = randomId()
    const record = { ...data, expires:Date.now() + seconds * 1000 }
    // The default Node server sends only a random lookup key. A new function
    // instance can restore the record directly from a sealed cookie instead.
    if (!codec) records(kind).set(id, record)
    write(res, kind, codec ? codec.seal(kind, {id,...record}) : id, seconds)
  }

  function drop(id, kind='session') {
    const store = records(kind)
    const item = store.get(id)
    if (!item) return
    item.job?.abort()
    for (const request of item.extras?.values() || []) request.abort()
    store.delete(id)
    // Best-effort replay prevention within this instance. Other instances rely
    // on GitHub's single-use code, browser cookie deletion and signed expiry.
    if (codec && item.expires > Date.now()) {
      if (retired.size >= MAX_RECORDS) retired.delete(retired.keys().next().value)
      retired.set(id, item.expires)
    }
  }

  function sweep() {
    const now = Date.now()
    for (const [id, expiry] of retired) if (expiry <= now) retired.delete(id)
    for (const [id, flow] of pending) if (flow.expires <= now) pending.delete(id)
    for (const [id, session] of sessions) if (session.expires <= now) drop(id)
  }

  function begin(req, res, year, full = false, lang = null) {
    const provider = credentials(full)
    if (!provider) return full ? '/?error=app_unconfigured' : '/?error=unconfigured'
    sweep()
    drop(read(req, 'login'), 'login')
    if (pending.size >= MAX_RECORDS || sessions.size >= MAX_RECORDS) return '/?error=oauth'
    const state = randomId()
    const verifier = randomId()
    issue(res, 'login', { state, verifier, year, full, lang:['zh','en'].includes(lang) ? lang : null }, LOGIN_TTL)
    const params = new URLSearchParams({
      client_id: provider.clientId, redirect_uri: callback, state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    })
    return 'https://github.com/login/oauth/authorize?' + params
  }

  async function finish(req, res, params) {
    if (!configured) return '/?error=unconfigured'
    const id = read(req, 'login')
    const flow = pending.get(id)
    if (!flow || flow.expires <= Date.now() || flow.state !== params.get('state')) {
      return '/?error=state'
    }
    drop(id, 'login')
    write(res, 'login', '', 0)
    if (params.has('error')) return params.get('error') === 'access_denied' ? '/?error=denied' : '/?error=oauth'
    if (!params.get('code')) return '/?error=oauth'
    const provider = credentials(flow.full)
    try {
      const response = await fetchImpl('https://github.com/login/oauth/access_token', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({
          client_id: provider.clientId, client_secret: provider.clientSecret, redirect_uri: callback,
          code: params.get('code'), code_verifier: flow.verifier,
        }),
      })
      if (!response.ok) return '/?error=oauth'
      const data = await response.json()
      if (typeof data.access_token !== 'string' || !data.access_token) return '/?error=oauth'
      // GitHub may inherit earlier grants when the same OAuth App is reused.
      if (data.scope !== '') return '/?error=scope'
      if (res.destroyed) return '/?error=oauth'
      const seconds = Math.min(SESSION_TTL, data.expires_in ?? SESSION_TTL)
      if (!Number.isInteger(seconds) || seconds <= 0) return '/?error=oauth'
      drop(read(req, 'session'))
      issue(res, 'session', { token: data.access_token, full:flow.full }, seconds)
      const language = ['zh','en'].includes(flow.lang) ? '&lang='+flow.lang : ''
      return `/?year=${flow.year}&connected=1${flow.full ? '&mode=full' : ''}${language}`
    } catch {
      return '/?error=oauth'
    }
  }

  function session(req) {
    const id = read(req, 'session')
    const item = sessions.get(id)
    if (item?.expires <= Date.now()) drop(id)
    return sessions.get(id)
  }

  function logout(req, res) {
    drop(read(req, 'session'))
    drop(read(req, 'login'), 'login')
    if (res.headersSent) return // Streamed 401 responses need another POST /api/logout to expire browser cookies.
    write(res, 'session', '', 0)
    write(res, 'login', '', 0)
  }

  const timer = setInterval(sweep, 30_000).unref()
  function close() {
    clearInterval(timer)
    pending.clear()
    for (const id of sessions.keys()) drop(id)
    retired.clear()
  }
  return { configured, fullAvailable:Boolean(app), begin, finish, session, logout, close }
}
