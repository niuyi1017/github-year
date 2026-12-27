import { createYearHandler } from './server.mjs'

const paths = new Set([
  '/api/history','/api/impact','/api/lines','/api/badges',
  '/api/session','/api/report','/api/private-repos','/api/full-report','/api/logout',
  '/auth/github','/auth/callback'
])

// Derive defaults per request without forwarding or persisting the country.
const countries = new Intl.DisplayNames('en',{type:'region',fallback:'none'})
function regionFor(req) {
  const country = req.headers['x-vercel-ip-country']
  if (!/^[A-Z]{2}$/.test(country) || country==='ZZ' || !countries.of(country)) return
  if (country==='CN') return {lang:'zh', timeZone:'Asia/Shanghai'}
  const timeZone = req.headers['x-vercel-ip-timezone']
  if (timeZone==='UTC' || timeZone?.includes('/')) {
    try {
      new Intl.DateTimeFormat('en',{timeZone})
      return {lang:'en', timeZone}
    } catch { /* Keep the language hint if the runtime does not know this zone. */ }
  }
  return {lang:'en'}
}

// Only a fixed HTTPS origin may receive OAuth codes. Without a configured app,
// allow the browser to fetch public activity directly, never via an open proxy.
export function createVercelHandler(env, overrides={}) {
  const base = env.BASE_URL?.trim()
  const appClientId = env.GITHUB_APP_CLIENT_ID?.trim()
  const appClientSecret = env.GITHUB_APP_CLIENT_SECRET?.trim()
  const appSlug = env.GITHUB_APP_SLUG?.trim()
  const sessionSecret = env.SESSION_SECRET?.trim()
  let handler
  if (base && appClientId && appClientSecret && /^[a-z0-9][a-z0-9-]*$/i.test(appSlug || '') &&
      sessionSecret?.length>=32 && base.startsWith('https://')) {
    const url = new URL(base)
    if (url.href !== url.origin+'/' || ['127.0.0.1','localhost','[::1]'].includes(url.hostname)) {
      throw new Error('Invalid production origin')
    }
    handler = createYearHandler({baseUrl:base, appClientId, appClientSecret, appSlug, sessionSecret, regionFor, ...overrides})
  }
  function route(req, res) {
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    const send = (code, payload)=>{
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(payload))
    }
    const url = new URL(req.url,'https://year.invalid')
    const path = url.pathname==='/year' ? '/'+url.searchParams.get('__endpoint') : url.pathname
    if (!paths.has(path)) return send(404,{error:'not_found'})
    url.searchParams.delete('__endpoint')
    req.url = path+url.search
    if (handler) return handler(req,res)
    if (path!=='/api/session' || req.method!=='GET') return send(403,{error:'unconfigured'})
    // Never turn a user-supplied query parameter into a poster destination.
    const host = req.headers.host || ''
    const shareUrl = /^[a-z0-9-]+\.vercel\.app$/i.test(host) ? 'https://'+host+'/' : ''
    return send(200,{
      configured:false, authenticated:false, publicLookup:false, browserLookup:true,
      fullAvailable:false, fullSession:false, installUrl:null, shareUrl, region:regionFor(req)
    })
  }
  route.close=()=>handler?.close()
  return route
}

let active
export default function handler(req,res) {
  active ??= createVercelHandler(process.env)
  return active(req,res)
}
