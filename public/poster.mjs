import { yearPath } from './cover.mjs'
import qrcode from './qr.mjs'
import { awards, identity, paintIcon, publicYears } from './awards.mjs'

const white = '#fff9ed'
const gold = '#ffe39a'
const lavender = '#d0d3ff'

// The QR code is an invitation to the site, never a link to a personal report.
// URL canonicalizes alternate spellings of IPv4 literals before we inspect them.
export function shareRoot(input) {
  if (typeof input !== 'string' || !/^https:\/\//i.test(input) || /[\\\s]/.test(input)) return ''
  let url
  try { url = new URL(input) } catch { return '' }
  if (url.username || url.password || url.protocol !== 'https:') return ''
  const host = url.hostname.replace(/\.$/, '')
  if (host.startsWith('[')) {
    // Global unicast only. Exclude documentation, tunnelling and special ranges.
    if (!/^\[[23][\da-f]{3}:/.test(host) ||
        /^\[(2001:([0-1]?[\da-f]{1,2}|db8):|2002:|3fff:[\da-f]{0,3}:)/.test(host)) return ''
  } else if (/^[\d.]+$/.test(host)) {
    const [a,b,c] = host.split('.').map(Number)
    if ([0,10,127].includes(a) || a>=224 || (a===100 && b>=64 && b<=127) ||
        (a===169 && b===254) || (a===172 && b>=16 && b<=31) ||
        (a===192 && (b===168 || b===0 && (c===0 || c===2) || b===88 && c===99)) ||
        (a===198 && (b===18 || b===19 || b===51 && c===100)) ||
        (a===203 && b===0 && c===113)) return ''
  } else {
    const parts = host.split('.')
    if (host.length>253 || parts.length<2 || !parts.every(s=>/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(s)) ||
        !/^([a-z]{2,}|xn--[a-z\d-]+)$/.test(parts.at(-1)) ||
        /^(localhost|local|localdomain|intranet|home|lan|corp|internal|private|test|invalid|example|arpa|onion)$/.test(parts.at(-1))) return ''
  }
  return url.origin + '/'
}

function invitation(ctx, text, root, en) {
  const qr = qrcode(0, 'Q')
  qr.addData(root)
  qr.make()
  const n = qr.getModuleCount()
  // Four clear modules on each side and an integer number of pixels per module.
  const unit = Math.floor(224 / (n+8))
  const size = unit * (n+8)
  const x = Math.floor(166 - size/2)
  const y = 1818 - size
  const fade = ctx.createLinearGradient(0, 1610, 0, 1860)
  fade.addColorStop(0, '#090e4200')
  fade.addColorStop(0.5, '#090e42da')
  fade.addColorStop(1, '#090e42')
  ctx.fillStyle = fade
  ctx.fillRect(0, 1610, 1080, 250)
  ctx.fillStyle = '#fff'
  ctx.fillRect(x, y, size, size)
  ctx.fillStyle = '#091036'
  for (let row=0; row<n; row++) {
    for (let col=0; col<n; col++) {
      if (qr.isDark(row,col)) ctx.fillRect(x+(col+4)*unit, y+(row+4)*unit, unit, unit)
    }
  }
  text(en?'Scan for your year in code':'扫码生成你的代码年报', 316, 1735, 48, gold, 700, 'left')
  text(new URL(root).host, 316, 1794, 36, white, 700, 'left')
}

function heading(ctx, year, center=540, size=16) {
  const digits = new Path2D(yearPath(year))
  ctx.save()
  ctx.translate(center-17.5*size, 216-4.5*size)
  ctx.scale(size, size)
  ctx.fillStyle = '#c95863'
  ctx.fill(digits)
  ctx.translate(0, -0.75)
  const light = ctx.createLinearGradient(0, 0, 0, 9)
  light.addColorStop(0, '#fff1ae')
  light.addColorStop(0.55, '#ffdc78')
  light.addColorStop(0.55, '#ffce6f')
  light.addColorStop(1, '#ffa652')
  ctx.fillStyle = light
  ctx.fill(digits)
  ctx.restore()
}

function heatmap(ctx, { year, calendar }) {
  const first = Date.UTC(year, 0, 1)
  const days = (Date.UTC(year + 1, 0, 1) - first) / 86400000
  const offset = new Date(first).getUTCDay()
  const x = (1080 - Math.ceil((days + offset) / 7) * 17) / 2
  // A single record day shouldn't hide the colour differences between typical days.
  const counts = Object.values(calendar).sort((a, b) => a - b)
  const scale = counts[Math.floor(counts.length * 0.95)] || 1
  const palette = ['#363e91', '#7072da', '#ab91fa', '#fc9cb4', '#ffd993']
  for (let i = 0; i < days; i++) {
    const date = new Date(first + i * 86400000).toISOString().slice(0, 10)
    const count = calendar[date] || 0
    ctx.fillStyle = palette[Math.min(4, Math.ceil(4 * count / scale))]
    ctx.fillRect(Math.round(x + 2 + Math.floor((i + offset) / 7) * 17), 691 + (i + offset) % 7 * 17, 13, 13)
  }
}

// The renderer only receives the fields that may leave the user's reading view.
// A missing or contradictory privacy flag must never turn into a public name.
const number = n => Number.isSafeInteger(n) && n>=0 ? n : null
const fmt = n => number(n)===null?'—':n.toLocaleString('en-US')

export function shareableReport(report, lang='zh',variant='annual') {
  const en = lang==='en'
  const { mode, repos=[], latest, busiest, privateRepoCount, year, totalCommits, activeDays, repoCount } = report
  const top = repos[0]
  const hasPrivate = privateRepoCount > 0 || latest?.private === true || repos.some(repo => repo.private === true)
  const full = mode === 'full' || hasPrivate
  const base = {year,login:report.user.login,partial:Boolean(report.partial),full,hasPrivate}
  if (variant==='career') {
    const years = publicYears(report).map(row=>({
      year:row.year,commits:number(row.commits),days:number(row.days),streak:number(row.streak),
      peak:number(row.peak),prs:number(row.prs),partial:Boolean(row.partial)
    }))
    const fallback = !years.length
    if (fallback) years.push({
      year,commits:number(totalCommits),days:number(activeDays),streak:number(report.streak?.days),
      peak:number(busiest?.count ?? (totalCommits===0?0:null)),prs:null,partial:base.partial
    })
    const gaps = years.some((row,i)=>row.year!==years[0].year+i)
    const complete = !gaps && years.every(row=>!row.partial) &&
      years.at(-1).year===year && !report.history?.partial &&
      (!report.history?.joined || years[0].year<=Number(report.history.joined.slice(0,4)))
    const total = (key,reduce=(a,b)=>a+b)=>!gaps && years.every(row=>row[key]!==null) ?
      years.map(row=>row[key]).reduce((a,b)=>reduce(a,b)) : null
    return {
      ...base,variant,fallback,years,full:fallback&&full,hasPrivate:fallback&&hasPrivate,
      partial:fallback?base.partial:!complete || years.some(row=>row.commits===null || row.days===null),
      commits:total('commits'),days:total('days'),streak:total('streak',Math.max),
      peak:total('peak',Math.max),prs:total('prs')
    }
  }
  if (variant==='awards') {
    const badgeList = awards(report,lang)
    const earned = badgeList.filter(b=>b.earned)
    const pending = badgeList.filter(b=>b.progress===null).length
    // Pick a highlight from each group before filling the second row.
    const groups = new Map()
    for (const item of earned) {
      if (!groups.has(item.category)) groups.set(item.category,[])
      groups.get(item.category).push(item)
    }
    const featured = []
    const shown = new Set()
    while (featured.length<Math.min(earned.length,10)) {
      for (const list of groups.values()) if (list.length && featured.length<10) {
        const i=list.findLastIndex(item=>!shown.has(item.symbol))
        const [item]=list.splice(i,1)
        featured.push(item)
        shown.add(item.symbol)
      }
    }
    return {
      ...base,variant,featured,identity:identity(report,lang),pending,
      partial:base.partial || badgeList.some(b=>b.partial),earned:earned.length,total:badgeList.length
    }
  }
  const confirmed = (mode === 'full' || mode === 'public') &&
    repos.every(repo => typeof repo.private === 'boolean') &&
    repos.filter(repo => repo.private).length === privateRepoCount &&
    (!latest || repos.some(repo => repo.name === latest.repo && repo.private === latest.private))
  const visible = confirmed && top?.private === false &&
    !repos.some(repo => repo.private && repo.name.toLowerCase() === top.name.toLowerCase())
  const contributions = totalCommits===0 ?
    awards(report,lang).filter(b=>['pr','review','issue','release'].includes(b.id) && b.progress!==null)
      .map(b=>({id:b.id,count:b.progress})).sort((a,b)=>b.count-a.count).slice(0,3) : []
  return {
    ...base,variant:'annual',totalCommits:number(totalCommits), activeDays:number(activeDays), repoCount:number(repoCount),
    contributions,
    calendar:Object.fromEntries(Object.entries(report.calendar||{}).filter(([date,n])=>/^\d{4}-\d\d-\d\d$/.test(date) && number(n)!==null)),
    busiest: busiest && { date: busiest.date, count: number(busiest.count) },
    latest: latest && { date: latest.date, time: latest.time },
    project: !top ? '—' : visible ? top.name : en ? 'Mystery project' : '神秘项目',
    note: !top ? '' : !visible ? (en?'Project hidden · Handle and stats shown':'项目名已隐藏 · 保留账号与统计数据')
      : hasPrivate ? (en?'Only public project names are shown':'私有项目名已隐藏 · 仅展示公开项目名') : '',
  }
}

export async function poster(data, isDemo, {lang='zh', shareUrl='',variant='annual'}={}) {
  const en = lang==='en'
  const report = shareableReport(data, lang, variant)
  const art = new Image()
  art.src = new URL('./art/dusk.png', import.meta.url).href
  await Promise.all([art.decode(), document.fonts.load('48px Fusion', '我的代码年报 2026')])
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1860
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(art, 1080 - art.width, 1860 - art.height)
  const sky = ctx.createLinearGradient(0, 0, 0, 1260)
  const career=report.variant==='career', gallery=report.variant==='awards'
  sky.addColorStop(0, career?'#081d44':gallery?'#1b1049':'#0b1048')
  sky.addColorStop(0.66, career?'#103c6d':gallery?'#382270':'#191f73')
  sky.addColorStop(0.86, career?'#192e73f5':gallery?'#43287bf5':'#1c207bea')
  sky.addColorStop(1, '#1c207b00')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 1080, 1260)

  // Fit long GitHub handles and owner/repository names, preserving both ends.
  function text(value, x, y, size, color = white, width = 912, align = 'center') {
    const original = String(value)
    let str = original
    ctx.textAlign = align
    ctx.font = size + 'px Fusion, "Microsoft YaHei", sans-serif'
    while (size > 36 && ctx.measureText(str).width > width) {
      ctx.font = (size -= 6) + 'px Fusion, "Microsoft YaHei", sans-serif'
    }
    for (let n = str.length - 2; n > 1 && ctx.measureText(str).width > width; n--) {
      str = original.slice(0, Math.ceil(n / 2)) + '…' + original.slice(-Math.floor(n / 2))
    }
    const m = ctx.measureText(str)
    ctx.fillStyle = color
    ctx.fillText(str, x, Math.round(y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2))
  }

  function star(x, y, size, color) {
    ctx.fillStyle = color
    for (const [w, h] of [[1, 9], [9, 1], [3, 3]]) {
      ctx.fillRect(x - w * size / 2, y - h * size / 2, w * size, h * size)
    }
  }
  for (let i = 1; i < 88; i++) {
    const x = (i * 257) % 1080, y = (i * 433) % 1200
    if (x > 70 && x < 1010 && (y > 330 || Math.abs(x - 540) < 310)) continue
    ctx.fillStyle = i % 2 ? '#898bcb' : '#464d9d'
    ctx.fillRect(x, y, 5, 5)
  }
  if (!career || report.years.length===1) {
    star(181, 236, 6, gold)
    star(222, 185, 2, white)
    star(902, 152, 6, gold)
    star(950, 206, 2, white)
  }
  star(41, 895, 2, lavender)
  star(1024, 497, 2, lavender)

  const { year, login } = report
  const source = en ? [report.hasPrivate ? 'GitHub · Includes private commits' : report.full ? 'GitHub Full' : 'GitHub Public',
    isDemo && 'Demo', report.partial && 'Partial']
    : [report.full ? 'GitHub 完整版' : 'GitHub 公开提交', report.hasPrivate && '含私有提交',
      isDemo && '示例数据', report.partial && '部分数据']
  text(source.filter(Boolean).join(' · '), 540, 78, en && report.hasPrivate && isDemo && report.partial ? 30 : 36, lavender, 980)
  if (career && report.years.length>1) {
    heading(ctx,report.years[0].year,285,12)
    heading(ctx,report.years.at(-1).year,795,12)
    ctx.fillStyle=gold
    ctx.fillRect(516,204,48,12)
  } else heading(ctx, career?report.years[0].year:year)
  const title = career ? en?'My Coding Journey':'我的开发者生涯' :
    gallery ? en?'My Badge Book':'我的成就册' : en?'My Year in Code':'我的代码年报'
  text(title, 540, 372, 108,career?'#2873a8':gallery?'#874ec1':'#6e65be')
  text(title, 540, 364, 108)
  text('@' + login, 540, 466, 48, gold)

  if (career) drawCareer(ctx,text,report,en)
  else if (gallery) drawAwards(ctx,text,report,en)
  else drawAnnual(ctx,text,report,en)
  const root = shareRoot(shareUrl)
  if (root) invitation(ctx, text, root, en)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('海报生成失败')), 'image/png')
  })
}

function drawAnnual(ctx,text,report,en) {
  const {totalCommits,activeDays,repoCount,busiest,latest,project,note} = report
  const stats = [[totalCommits, en?'Commits':'提交次数'], [activeDays, en?'Active days':'活跃天数'], [repoCount, en?'Projects':'参与项目']]
  stats.forEach(([count, label], index) => {
    const x = 228 + 312 * index
    text(fmt(count), x, 572, 96, white, 300)
    text(label, x, 646, 36, lavender)
  })
  heatmap(ctx, report)

  const day = date => en
    ? new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(date))
    : Number(date.slice(5, 7)) + ' 月 ' + Number(date.slice(8)) + ' 日'
  const labels = {
    pr:en?'PRs opened':'发起公开 PR',review:en?'Reviews':'公开评审',
    issue:en?'Issues':'发起议题',release:en?'Releases':'发布版本'
  }
  const rows = report.contributions.length ? report.contributions.map(c=>[labels[c.id],fmt(c.count)]) : [
    [en?'Busiest day':'最忙的一天', busiest ? day(busiest.date) + '  ·  ' + busiest.count + (en?busiest.count===1?' commit':' commits':' 次') : '—'],
    [en?'Latest commit':'最晚的提交', latest ? day(latest.date) + '  ·  ' + latest.time : '—'],
    [en?'Top project':'常驻项目', project],
  ]
  rows.forEach(([label, value], i) => {
    const y = note ? 867 + i * 81 : 893 + i * 89
    text(label, 92, y, 42, lavender, en?320:240, 'left')
    text(value, 988, y, 48, gold, en?550:640, 'right')
  })
  if (note) text(note, 540, 1112, 36, white)
}

function drawCareer(ctx,text,report,en) {
  const {years,commits,days,streak,peak,prs,fallback} = report
  const teal = '#81f0db'
  const subtitle = fallback ? (en?'This year only · History unavailable':'仅展示本年 · 历年记录待补充') :
    report.partial ? (en?'Available public records · Some data missing':'仅展示可用公开记录 · 部分数据缺失') :
    (en?'Public activity across the years shown':'图示年份的公开贡献')
  text(subtitle,540,536,36,teal)
  const stats = [[commits,en?'Commits':'提交次数'],[days,en?'Active days':'活跃天数'],[streak,en?'Best streak':'最长连续天数']]
  stats.forEach(([value,label],i)=>{
    const x=228+i*312
    text(fmt(value),x,627,84,white,300)
    text(label,x,697,36,lavender,300)
  })
  const max = Math.max(...years.map(y=>y.commits??-1))
  const span = 888 / years.length
  const width = Math.min(96,Math.floor(span*.69))
  const stride = Math.ceil(108/span)
  ctx.fillStyle='#6d8cd7'
  ctx.fillRect(90,901,900,4)
  years.forEach(({year,commits:n},i)=>{
    const x = Math.round(96 + (i+.5)*span)
    const left = x-Math.floor(width/2)
    if (n===null) text('?',x,857,30,lavender)
    else {
      const height=n ? Math.max(12,Math.round(n/max*12)*12) : 4
      ctx.fillStyle=n && n===max?gold:n?teal:'#6d8cd7'
      ctx.fillRect(left,901-height,width,height)
      ctx.fillStyle='#13346466'
      for (let h=12;h<height;h+=12) ctx.fillRect(left,901-h,width,3)
    }
    if (i===years.length-1 || (i%stride===0 && years.length-1-i>=stride)) text(year,x,942,30,lavender)
  })
  const top = years.find(y=>y.commits===max && max>0)
  text(en?'Peak year':'提交最多的年份',92,1029,42,lavender,350,'left')
  text(top ? top.year+'  ·  '+fmt(max)+(en?(max===1?' commit':' commits'):' 次') : '—',988,1029,48,gold,530,'right')
  text(prs===null?(en?'Daily record':'单日最高提交'):(en?'Pull requests':'发起公开 PR'),92,1112,42,lavender,350,'left')
  text(fmt(prs??peak),988,1112,48,white,530,'right')
}

function drawAwards(ctx,text,report,en) {
  const {identity:cat,featured,earned,total,pending} = report
  paintIcon(ctx,cat,185,504,5)
  text(cat.title,380,556,60,cat.color,580,'left')
  text(en?`${earned} of ${total} badges unlocked`:`解锁 ${earned} / ${total} 枚成就`,380,622,36,white,620,'left')
  const rows=featured.length>5?2:1
  for (let row=0;row<rows;row++) {
    const line=featured.slice(row*5,row*5+5)
    const y=rows===1 ? 788 : 690+row*199
    line.forEach((item,i)=>{
      const x=540+(i-(line.length-1)/2)*194
      paintIcon(ctx,item,x-60,y,6)
      text(item.name,x,y+148,en?30:36,white,184)
    })
  }
  if (!earned) {
    text(en?'More to discover':'还在等待第一枚成就',540,831,54,gold)
    text(en?'Your next contribution may unlock a badge.':'下一次参与，也许就能点亮新的徽章。',540,932,36,lavender)
  }
  const note = pending ? (en?`${pending} ${pending===1?'badge needs':'badges need'} more data`:`另有 ${pending} 枚成就等待补充数据`) :
    earned>featured.length ? (en?'Highlights from your collection':'从已解锁的成就中精选') :
    (en?'My Year in Code':'我的代码年报')
  text(note,540,1120,36,lavender)
}
