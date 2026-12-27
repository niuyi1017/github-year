import { mkdirSync, writeFileSync, realpathSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { resolve, dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkFile, files } from './release.mjs'

const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)))
const mode = process.argv[2]
if (!['pages','vercel'].includes(mode)) throw new Error('Choose pages or vercel')
const pages = mode==='pages'
const target = resolve(root, pages ? 'dist/pages' : '.vercel/output')
const output = new Map()
const contentPolicy = [
  "default-src 'self'", "style-src 'self' 'unsafe-inline'", "connect-src 'self' https://api.github.com",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com", "media-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'"
].join('; ')

function get(path) {
  const file = resolve(root,path)
  checkFile(file,process.env)
  return readFileSync(file)
}
const asset = (path,contents) => output.set((pages?'':'static/')+path,contents)
for (const path of files.filter(path=>path.startsWith('public/'))) {
  const bytes = get(path)
  if (pages && path==='public/index.html') {
    const header = `<meta http-equiv="Content-Security-Policy" content="${contentPolicy}"><meta name="referrer" content="no-referrer">`
    asset('index.html',bytes.toString().replace('<html ','<html data-static ').replace('<head>','<head>'+header))
  } else asset(path.slice(7),bytes)
}
asset('report.mjs',get('server/report.mjs'))

if (pages) {
  asset('.nojekyll','')
} else {
  const func='functions/year.func/'
  for (const path of ['cloud-handler.mjs','server.mjs',...files.filter(f=>f.startsWith('server/'))]) {
    output.set(func+path,get(path))
  }
  output.set(func+'.vc-config.json',JSON.stringify({
    runtime:'nodejs22.x',launcherType:'Nodejs',handler:'cloud-handler.mjs',maxDuration:100,
    shouldAddHelpers:false,supportsResponseStreaming:true
  }))
  output.set('config.json',JSON.stringify({
    version:3,
    routes:[
      {src:'^/.*$',headers:{
        'Content-Security-Policy':contentPolicy+"; frame-ancestors 'none'",
        'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
        'Permissions-Policy':'camera=(), geolocation=(), microphone=()'
      },continue:true},
      {src:'^/(api|auth)/([a-z-]+)$',dest:'/year?__endpoint=$1/$2'},
      {src:'^/$',dest:'/index.html'},
      {handle:'filesystem'}
    ],
    overrides: Object.fromEntries([...output.keys()].filter(p=>p.startsWith('static/')&&p.endsWith('.mjs'))
      .map(p=>[p.slice(7),{contentType:'text/javascript; charset=utf-8'}]))
  }))
}

// Explicit output list. Refuse stale files and symlinks instead of uploading
// unknown content or recursively deleting a directory the operator controls.
function ensureDir(path) {
  if (path===root) return
  ensureDir(dirname(path))
  if (!lstatSync(path,{throwIfNoEntry:false})) mkdirSync(path)
  if (!lstatSync(path).isDirectory() || realpathSync(path)!==path) throw new Error('Invalid output directory')
}
ensureDir(target)
function audit(path) {
  for (const entry of readdirSync(path,{withFileTypes:true})) {
    const file = resolve(path,entry.name)
    if (entry.isDirectory()) audit(file)
    else if (!entry.isFile() || !output.has(relative(target,file).split(sep).join('/')) || lstatSync(file).nlink!==1) {
      throw new Error('Unexpected file in build output. Check the target directory before deploying.')
    }
  }
}
audit(target)
for (const [name,contents] of output) {
  const file = resolve(target,name)
  ensureDir(dirname(file))
  writeFileSync(file,contents)
  checkFile(file,process.env)
}
console.log(`Built ${output.size} files in ${relative(root,target)}`)
