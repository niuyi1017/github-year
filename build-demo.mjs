import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const base = new URL('./public/', import.meta.url)
// Use stable input on Windows and Linux, including in base64-encoded modules.
const read = file => readFileSync(new URL(file, base), 'utf8').replace(/\r\n/g, '\n')
const data = (mime, bytes) => `data:${mime};base64,${bytes.toString('base64')}`
const asset = (file, mime) => data(mime, readFileSync(new URL(file, base)))

// Keep the ES module scopes and dynamic imports intact under file://.
function inlineModule(file) {
  let source = read(file)
  // Offline stories never query a live GitHub account.
  if (file === 'app.mjs') source = source.replace(/import\(['"]\.\/guest\.mjs['"]\)/g,"Promise.reject(new Error('Offline'))")
  if (file === 'poster.mjs') {
    // Reuse the illustration already embedded in CSS.
    source = source.replace("new URL('./art/dusk.png', import.meta.url).href",
      `getComputedStyle(document.querySelector('.dusk')).backgroundImage.slice(5, -2)`)
    if (source.includes('import.meta.url')) throw new Error('海报背景仍引用外部文件')
  }
  return source.replace(/(['"])\.\/([\w.-]+\.mjs)\1/g, (_, quote, dependency) =>
    JSON.stringify(data('text/javascript', Buffer.from(inlineModule(dependency)))))
}

const css = (read('style.css')+'\n'+read('story-en.css')).replace(/url\(["']?([\w./-]+\.(png|woff2))["']?\)/g,
  (_, file, ext) => `url("${asset(file, ext === 'png' ? 'image/png' : 'font/woff2')}")`)
const licenses = readdirSync(new URL('fonts/', base), { recursive: true })
  .filter(name => name.endsWith('.txt')).sort()
  .map(name => read('fonts/' + name.replaceAll('\\', '/'))).join('\n\n')
const codeLicenses = [read('../LICENSE'), read('qr.mjs').split('*/')[0]+'*/'].join('\n\n')
const html = read('index.html')
  .replace('<html ', '<html data-offline ')
  .replaceAll('./heart.svg', asset('heart.svg', 'image/svg+xml'))
  .replace('./audio/after-the-commit.mp3', asset('audio/after-the-commit.mp3','audio/mpeg'))
  .replace(/\s*<link rel="preload"[^>]*>/g, '')
  .replace('<link rel="stylesheet" href="./style.css">', () => `<style>${css}</style>`)
  .replace('<link rel="stylesheet" href="./story-en.css">','')
  .replace('<script type="module" src="./app.mjs"></script>',
    () => `<script type="module">\n${inlineModule('app.mjs')}\n</script>`)
  .replace('</body>', () => `<script type="text/plain" id="code-licenses">\n${codeLicenses}\n</script>
<script type="text/plain" id="font-licenses">\n${licenses}\n</script>\n</body>`)

if (/(?:href|src)="\.\/|url\(["']?(?:art|fonts)\//.test(html)) throw new Error('示例仍引用外部资源')
writeFileSync(new URL('./demo.html', import.meta.url), html)
console.log(`已生成 demo.html（${(Buffer.byteLength(html) / 1024 ** 2).toFixed(1)} MiB）`)
