import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { shareRoot } from './public/poster.mjs'
import qrcode from './public/qr.mjs'

const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)))
export const files = [
  '.env.example', '.gitignore', 'README.md', 'README.en.md', 'package.json',
  '.gitattributes', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'CHANGELOG.md',
  'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md',
  '.github/PULL_REQUEST_TEMPLATE.md', '.github/workflows/ci.yml',
  ...['bug_report','feature_request','config'].map(s=>'.github/ISSUE_TEMPLATE/'+s+'.yml'),
  'build-demo.mjs', 'build-site.mjs', 'cloud-handler.mjs', 'vercel.json', '.vercelignore', 'release.mjs', 'server.mjs', 'setup.mjs', 'setup-vercel.mjs', 'demo.html',
  'server/auth.mjs', 'server/report.mjs', 'server/installations.mjs',
  'server/badges.mjs', 'server/extras.mjs', 'server/history.mjs', 'server/impact.mjs',
  'public/awards.mjs', 'public/book.mjs', 'public/insights.mjs', 'public/stats.mjs',
  ...['extras','awards','history','impact','book'].map(s=>'test/'+s+'.test.mjs'),
  'public/index.html', 'public/style.css', 'public/story-en.css', 'public/heart.svg',
  'public/audio/after-the-commit.mp3',
  ...['app','cover','demo','guest','locale','poster','progress','qr','story'].map(s=>'public/'+s+'.mjs'),
  ...['dawn','dusk','night'].map(s=>'public/art/'+s+'.png'),
  'public/fonts/fusion.woff2', 'public/fonts/OFL.txt',
  'public/fonts/LICENSES/ark-pixel/OFL.txt', 'public/fonts/LICENSES/cubic-11/OFL.txt',
  'public/fonts/LICENSES/galmuri/LICENSE.txt',
  ...['auth','cloud-auth','demo','guest','installations','poster','progress','release','report','setup','story','vercel'].map(s=>'test/'+s+'.test.mjs'),
  'docs/art.md', 'docs/deployment.md', 'docs/architecture.md', 'docs/privacy.md',
  ...['private-projects-en','timeline','timeline-en','trophies','trophies-en'].map(s=>'docs/'+s+'.png'),
  ...['anonymous-share','cover','cover-en','mobile','progress','private-projects','repositories'].map(s=>'docs/'+s+'.png')
]

export function validateConfiguration(env) {
  const failures = []
  const base = env.BASE_URL || ''
  const url = shareRoot(base)
  if (!url || !/^https:\/\/[^/?#]+\/?$/i.test(base) || url !== new URL(base).href ||
      /^example\.(com|org|net)\.?$/.test(new URL(url).hostname)) {
    failures.push('请将 BASE_URL 设置为实际的 HTTPS 公网站点根地址。')
  } else {
    const code = qrcode(0, 'Q')
    code.addData(url)
    code.make()
  }
  const keys = ['GITHUB_APP_SLUG','GITHUB_APP_CLIENT_ID','GITHUB_APP_CLIENT_SECRET']
  if (env.GITHUB_CLIENT_ID?.trim() || env.GITHUB_CLIENT_SECRET?.trim()) keys.push('GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET')
  for (const key of keys) {
    const value = env[key]?.trim()
    if (!value || /[\s<>]|^(?:change[-_]?me|replace[-_]?me|your[-_].*|example|placeholder)$/i.test(value) ||
        (key==='GITHUB_APP_SLUG' && !/^[a-z0-9][a-z0-9-]*$/i.test(value))) {
      failures.push('请检查 '+key+'。')
    }
  }
  return failures
}

function checkPublicDirectory(dir = 'public') {
  for (const item of readdirSync(resolve(root,dir), {withFileTypes:true})) {
    const name = dir+'/'+item.name
    if (item.isDirectory() && !item.name.startsWith('.')) checkPublicDirectory(name)
    else if (!item.isFile() || !files.includes(name)) {
      throw new Error('public 中存在未审核的文件、隐藏目录或链接，请先检查静态目录。')
    }
  }
}

export function checkFile(path, env) {
  if (!lstatSync(path).isFile() || realpathSync(path)!==path) throw new Error('发布文件必须为普通文件，不能是链接。')
  const contents = readFileSync(path)
  for (const secret of [env.GITHUB_APP_CLIENT_SECRET,env.GITHUB_CLIENT_SECRET,env.SESSION_SECRET]) {
    if (secret?.trim() && contents.includes(secret.trim())) throw new Error('发布文件含有已配置的客户端密钥，请移除并轮换密钥。')
  }
}

function pack() {
  const version = JSON.parse(readFileSync(resolve(root,'package.json'))).version
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('请检查版本号。')
  const dir = resolve(root,'dist')
  mkdirSync(dir, {recursive:true})
  if (realpathSync(dir)!==dir) throw new Error('dist 不可指向其他目录。')
  const target = 'dist/github-year-'+version+'.tgz'
  const tmp = target+'.'+process.pid+'.tmp'
  const tar = (...args)=>execFileSync('tar',args,{cwd:root,encoding:'utf8',windowsHide:true})
  tar('-czf',tmp,...files)
  const actual = tar('-tzf',tmp).trim().split(/\r?\n/).sort()
  if (actual.join('\n')!==[...files].sort().join('\n')) throw new Error('压缩包内容与发布清单不一致。')
  renameSync(resolve(root,tmp),resolve(root,target))
  console.log(`已生成 ${target}，核对了 ${files.length} 个文件。`)
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const packing = process.argv[2]==='--pack'
    if (!packing && process.argv[2]!=='--check') throw new Error('请选择 --pack 或 --check。')
    checkPublicDirectory()
    for (const file of files) {
      if (packing && file==='demo.html') continue
      if (packing || file==='demo.html' || file.startsWith('public/')) checkFile(resolve(root,file),process.env)
    }
    if (packing) {
      const demo = resolve(root,'demo.html')
      const stat = lstatSync(demo,{throwIfNoEntry:false})
      if (stat && (!stat.isFile() || stat.nlink!==1)) throw new Error('离线示例必须为独立的普通文件。')
      await import('./build-demo.mjs')
      checkFile(demo,process.env)
      pack()
    } else {
      const errors = validateConfiguration(process.env)
      if (errors.length) throw new Error(errors.join('\n'))
      console.log('站点地址、二维码、应用配置和前端文件检查通过。请继续实测 GitHub 授权与回调。')
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
