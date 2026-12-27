import { createServer } from 'node:http'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createAuth } from './server/auth.mjs'
import { buildReport } from './server/report.mjs'
import { listPrivateRepos } from './server/installations.mjs'
import { extraPaths, readExtra } from './server/extras.mjs'

const publicDir = fileURLToPath(new URL('./public/', import.meta.url))
const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
}))

function json(res, status, value) {
  if (res.headersSent) {
    // A stream can fail after the first event committed the HTTP headers.
    return res.end(JSON.stringify({type:status<400?'report':'error',status,data:value})+'\n')
  }
  const body = JSON.stringify(value)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

function progressWriter(res) {
  const allowed = new Set(['permissions','profile','public','private','languages','summary'])
  return event => {
    if (res.destroyed || res.writableEnded || !allowed.has(event.stage)) return
    if (!res.headersSent) {
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'})
    }
    const message = {type:'progress',stage:event.stage}
    for (const key of ['pages','repos','total']) {
      if (Number.isSafeInteger(event[key]) && event[key]>=0) message[key]=event[key]
    }
    res.write(JSON.stringify(message)+'\n')
  }
}

function fail(res, status, error, message) {
  json(res, status, { error, message })
}

function redirect(res, location) {
  res.writeHead(303, { Location: location })
  res.end()
}

async function staticFile(req, res, pathname) {
  const name = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1))
  const mime = types.get(extname(name).toLowerCase())
  if (mime && !/[\\:\0]/.test(name) && name.split('/').every(part => part && !part.startsWith('.'))) {
    try {
      const path = await realpath(resolve(publicDir, name))
      if (path.startsWith(resolve(publicDir) + sep)) {
        // The OAuth round trip reloads the page. Reuse the cover and font if unchanged.
        const info = await stat(path)
        if (!info.isFile()) return fail(res,404,'not_found','没有找到这个页面。')
        const tag = `W/"${info.size}-${info.mtimeMs}"`
        res.setHeader('Cache-Control','no-cache')
        res.setHeader('ETag',tag)
        if (req.headers['if-none-match']?.split(/,\s*/).includes(tag)) {
          res.writeHead(304)
          return res.end()
        }
        const contents = req.method==='HEAD' ? undefined : await readFile(path)
        res.writeHead(200, { 'Content-Type': mime, 'Content-Length': contents?.length ?? info.size })
        return res.end(contents)
      }
    } catch (error) {
      if (!['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) throw error
    }
  }
  fail(res, 404, 'not_found', '没有找到这个页面。')
}

// Keep repository identifiers out of URLs, referrers and access logs.
async function selectedIds(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return null
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 4096) return null
    chunks.push(chunk)
  }
  try {
    const ids = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.ids
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 ||
        ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== ids.length) return null
    return ids
  } catch { return null }
}

async function getReport(req, res, auth, reportBuilder, session, { year, timeZone, publicLogin, privateAccess }) {
  if (!session) return fail(res, 401, 'unauthorized', '请先连接 GitHub。')
  if (privateAccess && !session.full) {
    return fail(res, 403, 'full_required', '请从完整版入口授权 GitHub App。')
  }
  if (session.job) return fail(res, 409, 'busy', '报告正在生成中，请稍候。')
  const job = new AbortController()
  session.job = job
  const signal = AbortSignal.any([job.signal, AbortSignal.timeout(privateAccess ? 85_000 : 60_000)])
  res.once('close', () => job.abort())
  try {
    const identity = publicLogin ? { publicLogin } : { token: session.token }
    if (req.headers.accept==='application/x-ndjson' && !(privateAccess && req.method==='GET')) {
      identity.onProgress = progressWriter(res)
    }
    if (privateAccess) {
      const listing = req.method === 'GET'
      const ids = listing ? null : await selectedIds(req)
      if (!listing && !ids) return fail(res, 400, 'selection', '请选择 1 至 100 个不同的私有仓库。')
      identity.onProgress?.({stage:'permissions'})
      const {repos, warnings, installations} = await listPrivateRepos({
        token:session.token, ...privateAccess, signal:AbortSignal.any([signal,AbortSignal.timeout(25_000)])
      })
      signal.throwIfAborted()
      if (listing) return json(res, 200, {
        repos: repos.map(({id,full_name})=>({id,name:full_name})), warnings, installations
      })
      // Rebuild the allowlist on every generation. Never trust a posted repository name.
      const byId = new Map(repos.map(repo=>[repo.id,repo]))
      if (!ids.every(id=>byId.has(id))) {
        return fail(res, 409, 'selection_changed', '仓库访问权限已变化，请刷新列表并重新选择。')
      }
      identity.privateRepos = ids.map(id=>byId.get(id))
    }
    const report = await reportBuilder({ ...identity, year, timeZone, signal })
    signal.throwIfAborted()
    json(res, 200, report)
  } catch (error) {
    if (res.destroyed) return
    if (publicLogin && error.status === 404) {
      return fail(res, 404, 'user_not_found', '这位 GitHub 用户不存在，请检查用户名。')
    }
    if (!publicLogin && (job.signal.aborted || error.status === 401)) {
      if (!job.signal.aborted) auth.logout(req, res)
      return fail(res, 401, 'unauthorized', '连接已失效，请重新授权。')
    }
    if (signal.aborted || error.name === 'TimeoutError') {
      return fail(res, 504, 'timeout', 'GitHub 响应超时，请稍后重试。')
    }
    if ([403, 429].includes(error.status)) {
      return fail(res, 429, 'rate_limit', 'GitHub 暂时限制了请求，请稍后重试。')
    }
    if (error.incomplete) {
      return fail(res, 502, 'incomplete', 'GitHub 没有返回完整记录，暂时无法确认这一年的提交。请稍后重试。')
    }
    fail(res, 502, 'github', '暂时无法读取 GitHub 数据，请稍后重试。')
  } finally {
    delete session.job
  }
}

export function createYearHandler({ baseUrl, clientId, clientSecret, appClientId, appClientSecret, appSlug, sessionSecret, fetchImpl, extraBuilders, reportBuilder = buildReport, setupLauncher, regionFor }) {
  const base = new URL(baseUrl)
  const loopback = ['127.0.0.1', 'localhost'].includes(base.hostname)
  if (base.href !== base.origin + '/' || (base.protocol !== 'https:' && !(loopback && base.protocol === 'http:'))) {
    throw new Error('BASE_URL 应为 HTTPS 站点根地址。本地测试可使用 http://127.0.0.1:4178。')
  }
  let auth = createAuth({ origin: base.origin, clientId, clientSecret, appClientId, appClientSecret, appSlug, sessionSecret, fetchImpl })
  let wizard
  let settingUp = false
  // Unauthenticated GitHub queries share the machine's IP-based rate limit.
  const publicSlot = {}
  async function route(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://avatars.githubusercontent.com",
      "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    ].join('; '))
    if (!req.url.startsWith('/') || /^\/[\/\\]/.test(req.url)) return fail(res, 400, 'url', '地址有误。')
    const { pathname, searchParams } = new URL(req.url, base)
    if (req.headers.host !== base.host) {
      const alias = base.hostname === 'localhost' ? '127.0.0.1' : 'localhost'
      if (loopback && req.headers.host === alias + (base.port ? ':' + base.port : '')) {
        return redirect(res, base.origin + req.url)
      }
      return fail(res, 403, 'host', '请通过配置的站点地址访问。')
    }
    const allowed = ['/api/logout','/api/full-report','/api/local-setup',...extraPaths].includes(pathname) ? ['POST'] : ['GET', 'HEAD']
    if (!allowed.includes(req.method) || (req.method === 'HEAD' && /^\/(auth|api)\//.test(pathname))) {
      return fail(res, 405, 'method', '请求方式有误。')
    }
    if (pathname.startsWith('/api/') && (
      (req.headers.origin && req.headers.origin !== base.origin) ||
      (req.method === 'POST' && !req.headers.origin && req.headers['sec-fetch-site'] !== 'same-origin') ||
      ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])
    )) return fail(res, 403, 'origin', '请从本站发起请求。')

    const publicLookup = !auth.configured && loopback &&
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
      !['forwarded', 'x-forwarded-for', 'x-real-ip'].some(key => key in req.headers)
    const localSetup = publicLookup && base.origin==='http://127.0.0.1:4178' && !!setupLauncher
    if (pathname === '/api/local-setup') {
      if (!localSetup || req.headers.origin!==base.origin || req.headers['x-year-setup']!=='start') {
        return fail(res,403,'disabled','当前站点未启用本地设置。')
      }
      if (settingUp) return fail(res,409,'busy','请在原窗口完成设置，或在 10 分钟后重新开始。')
      settingUp = true
      try {
        wizard = await setupLauncher({
          activate:config=>{
            auth.close()
            appSlug = config.appSlug
            auth = createAuth({origin:base.origin,...config,fetchImpl})
          },
          done:()=>{ settingUp=false; wizard=null }
        })
        if (!wizard) {
          settingUp=false
          return fail(res,409,'exists','本机已有 .env。为保护原有配置，请按项目说明手动接入。')
        }
        return json(res,200,{url:wizard.url})
      } catch {
        settingUp=false
        return fail(res,503,'setup','无法启动注册向导，请检查 4179 端口是否已被占用。')
      }
    }
    if (pathname === '/api/session') {
      const session = auth.session(req)
      return json(res, 200, {
        configured:auth.configured, authenticated:Boolean(session), publicLookup,
        region:regionFor?.(req),
        ...(sessionSecret && {sealedSession:true}),
        fullAvailable:auth.fullAvailable, fullSession:Boolean(session?.full),
        ...(!loopback && {shareUrl:base.href}),
        ...(localSetup && {localSetup:true}),
        installUrl:auth.fullAvailable ? `https://github.com/apps/${appSlug}/installations/new` : null
      })
    }
    if (pathname === '/api/logout') {
      auth.logout(req, res)
      return json(res, 200, { authenticated: false })
    }
    if (pathname.startsWith('/auth/')) res.setHeader('Referrer-Policy', 'no-referrer')
    if (pathname === '/auth/callback') return redirect(res, await auth.finish(req, res, searchParams))
    if (['/auth/github','/api/report','/api/public-report','/api/full-report','/api/private-repos',...extraPaths].includes(pathname)) {
      const requestedYear = searchParams.get('year')
      // Login links can omit the time zone. UTC+14 enters the selected year first.
      // Every data request checks the year again in the actual report time zone.
      const loginWithYear = pathname === '/auth/github' && requestedYear !== null
      const timeZone = searchParams.get('timeZone') ?? (loginWithYear ? 'Pacific/Kiritimati' : 'Asia/Shanghai')
      let current
      try {
        current = Number(new Intl.DateTimeFormat('en-US', {timeZone, year:'numeric'}).format(Date.now()))
      } catch {
        return fail(res, 400, 'time_zone', '请选择有效的时区。')
      }
      const year = requestedYear ?? String(current)
      if (!/^\d{4}$/.test(year) || +year < 2008 || +year > current) {
        return fail(res, 400, 'year', `请选择 2008 到 ${current} 年之间的年份。`)
      }
      if (pathname === '/auth/github') {
        const mode = searchParams.get('mode') ?? 'public'
        if (!['full','public'].includes(mode)) return fail(res,400,'mode','请选择公开版或完整版。')
        return redirect(res, auth.begin(req, res, +year, mode==='full',searchParams.get('lang')))
      }
      const filters = { year: +year, timeZone }
      if (extraPaths.includes(pathname)) {
        const session=auth.session(req)
        if (!session) return fail(res,401,'unauthorized','请重新授权。')
        try {
          const result=await readExtra(pathname,session,{...filters,fetchImpl},res,extraBuilders)
          if (!res.destroyed) json(res,200,result)
        } catch(error) {
          if (res.destroyed) return
          if (error.status===401) {
            auth.logout(req,res)
            return fail(res,401,'unauthorized','请重新授权。')
          }
          if (error.status===409) return fail(res,409,'busy','正在查询。')
          if ([403,429].includes(error.status)) return fail(res,429,'rate_limit','GitHub 暂时限制了请求。')
          return fail(res,502,'github','本项未能完整读取。')
        }
        return
      }
      if (pathname === '/api/full-report' || pathname === '/api/private-repos') {
        filters.privateAccess = { appSlug, fetchImpl }
      }
      if (pathname === '/api/public-report') {
        if (!publicLookup) return fail(res, 403, 'public_disabled', '当前环境不支持按用户名查询。')
        const login = searchParams.get('login') ?? ''
        if (login.length > 39 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(login)) {
          return fail(res, 400, 'login', '请输入有效的 GitHub 用户名。')
        }
        return getReport(req, res, auth, reportBuilder, publicSlot, { ...filters, publicLogin: login })
      }
      return getReport(req, res, auth, reportBuilder, auth.session(req), filters)
    }
    return staticFile(req, res, pathname)
  }

  function handler(req,res) {
    return route(req, res).catch(error => {
      if (res.headersSent || res.destroyed) return res.destroy()
      if (error instanceof URIError) return fail(res, 400, 'url', '地址有误。')
      fail(res, 500, 'server', '服务暂时不可用，请稍后重试。')
    })
  }
  handler.close = ()=>{auth.close();wizard?.close()}
  return handler
}

export function createYearServer(options) {
  const handler = createYearHandler(options)
  const server = createServer(handler)
  server.on('close', handler.close)
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4178)
  const baseUrl = process.env.BASE_URL || `http://127.0.0.1:${port}`
  const server = createYearServer({
    baseUrl, clientId: process.env.GITHUB_CLIENT_ID?.trim(), clientSecret: process.env.GITHUB_CLIENT_SECRET?.trim(),
    appClientId:process.env.GITHUB_APP_CLIENT_ID?.trim(), appClientSecret:process.env.GITHUB_APP_CLIENT_SECRET?.trim(),
    appSlug:process.env.GITHUB_APP_SLUG?.trim(),
    setupLauncher:process.argv.includes('--local-setup') ? (await import('./setup.mjs')).launchSetup : undefined,
  })
  server.listen(port, '127.0.0.1', () => console.log(`GitHub 年度报告已启动  ${baseUrl}`))
}
