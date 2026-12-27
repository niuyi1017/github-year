import { randomBytes } from 'node:crypto'
import { lstat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'

const HOST = '127.0.0.1:4179'
const ORIGIN = 'http://' + HOST
const HOME = 'http://127.0.0.1:4178/'
const CALLBACK = HOME + 'auth/callback'
const ENV = new URL('./.env', import.meta.url)
const TTL = 10 * 60_000
const nonce = () => randomBytes(32).toString('base64url')

// GitHub requires a hook URL in the manifest, even though this app has no webhook.
const manifest = {
  url: HOME,
  public: false,
  description: '在本机生成 GitHub 年度报告，统计提交记录。',
  redirect_url: ORIGIN + '/manifest/callback',
  callback_urls: [CALLBACK],
  hook_attributes: { active: false, url: 'https://webhook.invalid/github-year' },
  request_oauth_on_install: false,
  setup_on_update: false,
  default_events: [],
  default_permissions: { contents: 'read' },
}

// Pin the operator's explicit inputs for the whole handshake. Nothing in the
// browser request or conversion response chooses the deployment destination.
function deploymentTarget(input) {
  const { origin, owner, save } = input ?? {}
  if (typeof origin !== 'string' ||
      !/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app\/?$/.test(origin) ||
      typeof owner !== 'string' || owner.length > 39 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(owner) ||
      typeof save !== 'function') throw new Error('请检查站点和个人账号配置。')
  const home = new URL(origin).href
  return {
    owner, save,
    manifest: {
      ...manifest,
      url: home, public: true, callback_urls: [home + 'auth/callback'],
      description: '生成个人 GitHub 年度报告，可按需加入指定仓库的提交记录。',
    },
  }
}

function page(res, status, title, content = '') {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title><style>
    body{margin:0;background:#170f29;color:#fff0d9;font:16px/1.8 system-ui,sans-serif}
    main{max-width:32rem;margin:10vh auto;padding:1.5rem}
    small{letter-spacing:.12em;color:#ffad76}h1{font-size:1.7rem;line-height:1.4}
    p{color:#ddcfe6}button,a{display:inline-block;background:#ffb276;color:#221134;
    border:0;border-radius:.6rem;padding:.7rem 1.2rem;font:inherit;font-weight:700;
    cursor:pointer;text-decoration:none}code{color:#ffc999}
    </style><main><small>GITHUB YEAR · 本地设置</small>
    <h1>${title}</h1>${content}</main></html>`)
}

function registrationPage(res, state, target) {
  const json = JSON.stringify(target?.manifest ?? manifest).replaceAll('"', '&quot;')
  const introduction = target
    ? `<p>请先确认 GitHub 当前登录的个人账号为 <strong>@${target.owner}</strong>。继续后在 GitHub 命名并确认创建，应用归此个人账号所有，允许任何账号公开安装。</p>
       <p>访客登录 GitHub 即可查看公开年报，无需安装到私有仓库。只有希望加入私有提交时才需要安装并选择仓库。</p>`
    : '<p>继续后，请在 GitHub 为应用命名并确认创建。应用属于你的个人账号，只有你能安装。</p>'
  const destination = target
    ? `<p>确认创建后，应用标识和客户端凭据将写入 <code>${target.manifest.url}</code> 对应的 Vercel Production 环境。本机不保存凭据，生成的私钥不会保留。</p>`
    : '<p>确认创建后，本机会将应用标识和客户端凭据写入项目的 <code>.env</code>，请勿分享或提交这个文件。生成的私钥不会保留。</p>'
  page(res, 200, target ? '创建公开可安装的 GitHub App' : '创建个人 GitHub App', `
    ${introduction}
    <p>GitHub 的 Contents 只读权限允许读取选定仓库的文件和提交记录。年报使用账号、仓库、提交与公开活动数据，不请求源码文件或差异内容。应用不订阅 Webhook，也不会在安装时自动发起登录授权。</p>
    ${destination}
    <form action="https://github.com/settings/apps/new?state=${state}" method="post">
    <input type="hidden" name="manifest" value="${json}">
    <button type="submit">我已了解，前往 GitHub 创建</button></form>
    <p>请在 10 分钟内用同一浏览器完成设置，期间保持终端运行。</p>`)
}

function validatedConfig(app, target) {
  const { id, slug, client_id, client_secret, owner, permissions, events } = app
  const expected = target?.manifest ?? manifest
  const valid = (value, pattern) => typeof value === 'string' && pattern.test(value)
  // The conversion API does not always echo callback, hook and visibility settings.
  if (!Number.isSafeInteger(id) || id <= 0 || owner?.type !== 'User' ||
      (target && (typeof owner.login !== 'string' || owner.login.toLowerCase() !== target.owner.toLowerCase())) ||
      !valid(slug, /^[a-z0-9][a-z0-9-]{0,99}$/i) ||
      !valid(client_id, /^[a-z0-9._-]{8,128}$/i) || !valid(client_secret, /^[a-z0-9._-]{20,256}$/i) ||
      ![expected.url, expected.url.slice(0, -1)].includes(app.external_url) || app.html_url !== 'https://github.com/apps/' + slug ||
      permissions?.contents !== 'read' || permissions.metadata !== 'read' || Object.keys(permissions).length !== 2 ||
      !Array.isArray(events) || events.length ||
      ('public' in app && app.public !== expected.public) ||
      ('request_oauth_on_install' in app && app.request_oauth_on_install !== false) ||
      ('setup_on_update' in app && app.setup_on_update !== false) ||
      ('hook_attributes' in app && app.hook_attributes?.active !== false) ||
      ('callback_urls' in app && (!Array.isArray(app.callback_urls) || app.callback_urls.length !== 1 ||
        app.callback_urls[0] !== expected.callback_urls[0]))) throw new Error('invalid registration')
  return { appSlug: slug, appClientId: client_id, appClientSecret: client_secret }
}

async function convert(code, fetchImpl, timeout, target) {
  const response = await fetchImpl(`https://api.github.com/app-manifests/${code}/conversions`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(Math.min(15_000, timeout)),
    headers: {
      'User-Agent': 'github-year', Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2026-03-10',
    },
  })
  if (response.status !== 201) throw new Error('conversion failed')
  return validatedConfig(await response.json(), target)
}

export async function createSetup({ fetchImpl = fetch, statImpl = lstat, writeImpl = writeFile, activate,
  now = Date.now, finish = () => {}, deployment } = {}) {
  const target = deployment === undefined ? null : deploymentTarget(deployment)
  if (!target) {
    try {
      await statImpl(ENV)
      return null
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('无法检查 .env。')
    }
  }
  const start = '/start/' + nonce()
  const state = nonce()
  const cookie = 'ghyear_setup=' + nonce()
  const cookieAttrs = '; Path=/manifest; HttpOnly; SameSite=Lax; Max-Age='
  const deadline = now() + TTL
  let phase = 'start'
  let slug
  async function route(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'; form-action https://github.com")
    if (req.headersDistinct.host?.length !== 1 || req.headers.host !== HOST ||
        !/^\/(?![\/\\])/.test(req.url)) return page(res, 403, '请使用终端显示的本地链接')
    if (req.method !== 'GET') return page(res, 405, '请求方式有误')
    const remaining = deadline - now()
    if (remaining <= 0) return page(res, 410, '本次设置已过期')
    if (phase === 'start' && req.url === start) {
      phase = 'callback'
      res.setHeader('Set-Cookie', cookie + cookieAttrs + Math.ceil(remaining / 1000))
      return registrationPage(res, state, target)
    }
    if (!req.headers.cookie?.split(/;\s*/).includes(cookie)) return page(res, 403, '请使用打开设置链接的浏览器')
    const { pathname, searchParams } = new URL(req.url, ORIGIN)
    if (phase === 'callback' && pathname === '/manifest/callback') {
      if (searchParams.getAll('state').length !== 1 || searchParams.get('state') !== state) {
        return page(res, 403, '无法验证这次注册请求')
      }
      phase = 'converting'
      const [code, duplicate] = searchParams.getAll('code')
      if (!searchParams.has('error') && duplicate === undefined && /^[a-z0-9_-]{12,256}$/i.test(code ?? '')) {
        try {
          const credentials = await convert(code, fetchImpl, remaining, target)
          if (now() >= deadline) return page(res, 410, '本次设置已过期')
          const { appSlug, appClientId, appClientSecret } = credentials
          if (target) {
            await target.save(credentials)
          } else {
            const env = `GITHUB_APP_SLUG=${appSlug}\nGITHUB_APP_CLIENT_ID=${appClientId}\nGITHUB_APP_CLIENT_SECRET=${appClientSecret}\n`
            await writeImpl(ENV, env, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
            activate?.(credentials)
          }
          slug = appSlug
        } catch {
          // A conversion URL, API response, or filesystem error might contain credentials.
        }
      }
      phase = 'result'
      res.writeHead(303, { Location: '/manifest/result' })
      res.end()
      return
    }
    if (phase !== 'result' || req.url !== '/manifest/result') return page(res, 410, '此链接不可用或已过期')
    phase = 'done'
    res.setHeader('Set-Cookie', 'ghyear_setup=' + cookieAttrs + '0')
    res.once('finish', () => finish(Boolean(slug)))
    if (target) {
      if (!slug) return page(res, 400, '未完成站点设置',
        '<p>请检查 GitHub 应用和站点配置。如果应用已创建，请使用已有应用继续配置，勿重复创建。</p>')
      return page(res, 200, '站点配置已保存',
        `<p>Vercel Production 配置已写入。部署生效后即可登录查看公开年报，无需安装到私有仓库。</p>
         <a href="${target.manifest.url}" rel="noreferrer">返回年报</a>`)
    }
    if (!slug) return page(res, 400, '未完成本地设置',
      '<p>请检查项目中是否已有 .env，以及 GitHub 账号下是否已创建应用。已有应用可以手动配置，请勿重复创建。</p>')
    page(res, 200, '本地凭据已保存', `<p>请在 GitHub 选择 <strong>Only select repositories</strong>，仅安装到需要统计的仓库。</p>
      <a href="https://github.com/apps/${slug}/installations/new" target="_blank" rel="noreferrer">选择要安装的仓库</a>
      ${activate ? `<p>完成安装后回到这里，进入年报并授权读取提交。</p><a href="${HOME}">返回年报</a>`
        : '<p>完成后重启主服务 <code>npm start</code>，打开年度报告并连接 GitHub。</p>'}`)
  }
  const server = createServer((req, res) => {
    route(req, res).catch(() => {
      if (res.headersSent) return res.destroy()
      page(res, 500, '无法完成本地设置')
    })
  })
  return { server, url: ORIGIN + start }
}

export async function launchSetup({activate,done}={}) {
  const setup = await createSetup({activate,finish(success) {
    clearTimeout(timer)
    setup.server.close()
    done?.(success)
  } })
  if (!setup) return null
  const timer = setTimeout(() => {
    close()
    done?.(false)
  }, TTL)
  function close() {
    clearTimeout(timer)
    setup.server.close()
    setup.server.closeAllConnections()
  }
  try {
    setup.server.listen(4179, '127.0.0.1')
    await once(setup.server,'listening')
  } catch {
    clearTimeout(timer)
    throw new Error('无法启动本地设置服务。')
  }
  return {url:setup.url,close}
}

async function main() {
  const setup = await launchSetup({done(success){
    if (success) console.log('已新建 .env。请在 GitHub 选择安装仓库，然后重启主服务 npm start。')
    else {
      console.error('本地设置未完成或已过期，请检查现有配置和 GitHub 应用。')
      process.exitCode = 1
    }
  }})
  if (!setup) {
    console.error('项目已存在 .env，本次设置已停止，原文件保持不变。')
    process.exitCode = 1
    return
  }
  console.log('请用本机浏览器打开以下一次性链接，在 10 分钟内确认注册。请勿转发。\n' + setup.url)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error('无法初始化设置，请检查本地项目的访问权限。')
    process.exitCode = 1
  })
}
