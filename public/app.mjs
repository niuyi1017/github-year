import { displayYear, starlight } from './cover.mjs'
import { exampleReport } from './demo.mjs'
import { esc, icon, ranking } from './story.mjs'
import {book,pane} from './book.mjs'
import {dateAt,flatImpact,snapshots} from './stats.mjs'
import {modelStatus,compose} from './insights.mjs'

import {languagePreference,regionDefaults,rememberLanguage,errorText,warningsText} from './locale.mjs'
import {loadingView,progressDisplay,reportResponse} from './progress.mjs'

const offline = document.documentElement.hasAttribute('data-offline')
const staticSite = !offline && document.documentElement.hasAttribute('data-static')
const $ = s => document.querySelector(s)
const params = new URLSearchParams(location.search)
const field = $('#year')
let selectedYear=params.get('year')
field.onchange = () => {
  selectedYear=field.value
  displayYear(selectedYear)
}
starlight()

let timeZone,lang
let preferredLanguage=languagePreference(params.get('lang'))
const modal = $('#modal')
const panel = $('#dialog-content')
const story = $('#story')
const status = $('#status')
const cover = $('#cover')
let api = staticSite ? {configured:false,browserLookup:true,fullAvailable:false} : {}
let pages = []
let index = 0
let report
let demo = false
let posterUrl
let abortRequest
let openedFrom,dialogPane,extrasAbort
const t = (zh,en)=>lang==='zh'?zh:en
const message = code=>errorText(code,lang)
const warnings = list=>esc(warningsText(list,lang))
const scope = $('#private')
const mode = ()=>scope.checked?'full':'public'
const authLink = edition=>'/auth/github?'+new URLSearchParams({year:field.value,mode:edition,lang,timeZone})

const track=$('#soundtrack')
const music=$('#music')
let resumeMusic=false
function updateMusic() {
  const playing=!track.paused && !track.error
  const retry=music.hasAttribute('data-error')
  music.title=retry ? t('配乐未能播放，点击重试','Music unavailable. Try again') :
    playing ? t('暂停配乐《提交之后》','Pause After the Commit') : t('播放配乐《提交之后》','Play After the Commit')
  music.setAttribute('aria-label',music.title)
  music.setAttribute('aria-pressed',String(playing))
}
async function playMusic() {
  // Assign the source only on demand, even on browsers that ignore preload.
  if (!track.hasAttribute('src') || track.error) track.src=track.dataset.src
  music.removeAttribute('data-error')
  track.volume=.55
  try {
    await track.play()
  } catch (error) {
    if (error.name!=='AbortError') music.setAttribute('data-error','')
  }
  updateMusic()
}
music.onclick=()=>track.paused || track.error ? playMusic() : track.pause()
track.onplay=track.onpause=updateMusic
track.onerror=()=>{
  music.setAttribute('data-error','')
  updateMusic()
}
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) {
    resumeMusic=!track.paused && !track.error
    track.pause()
  } else if (resumeMusic) {
    resumeMusic=false
    playMusic()
  }
})

function reflectUrl() {
  if (offline) return
  const search = new URLSearchParams({year:field.value,lang})
  if (demo) search.set('demo',report.mode==='full'?'full':'1')
  history.replaceState(null,'','?'+search)
}

function initializeCover() {
  const defaults=regionDefaults(api.region)
  lang=preferredLanguage || defaults.lang
  timeZone=defaults.timeZone
  const current=Number(dateAt(timeZone).slice(0,4))
  if (field.options[0]?.value!==String(current)) {
    field.replaceChildren()
    for (let y=current; y>=2008; y--) field.add(new Option(y,y))
    if (Array.from(field.options).some(o=>o.value===selectedYear)) field.value=selectedYear
    displayYear(field.value)
  }
  localize()
  document.body.classList.remove('starting')
}

function localize() {
  document.documentElement.lang=t('zh-CN','en')
  document.title=t('我的代码年报 · GitHub','My Year in Code · GitHub')
  $('meta[name="description"]').content=t('用 GitHub 公开提交与自己选定的私有仓库，回顾最忙的一天、最晚的一次提交和最常回去的项目。',
    'Rediscover your busiest day, latest commit and favorite projects with a recap of your public GitHub activity and selected private repositories.')
  const language=$('#language')
  language.textContent=t('EN','中文')
  language.lang=t('en','zh-CN')
  const label=(s,zh,en)=>$(s).setAttribute('aria-label',t(zh,en))
  label('#language','Switch to English','切换到中文')
  label('#year','选择报告年份','Report year')
  label('#brand','GitHub 代码年报首页','GitHub Year in Code home')
  updateMusic()
  const source=$('#source-link')
  source.title=t('在 GitHub 查看源码，喜欢的话点个 Star（新标签页打开）','View the source and star this project on GitHub (opens in a new tab)')
  source.setAttribute('aria-label',source.title)
  $('#source-link .source-text').textContent=t('查看源码','View source')
  $('#source-link .star-text').textContent=t('点个 Star','Star')
  label('#leave','回到首页','Back to home')
  label('nav','翻阅报告','Report navigation')
  label('#dismiss','关闭','Close')
  label('#prev','上一页','Previous page')
  label('#next','下一页','Next page')
  $('#contents').textContent=t('目录','Chapters')
  for (const option of field.options) option.textContent=option.value+t(' 年','')
  $('#logout').textContent=t('退出登录','Sign out')
  $('#years span').textContent=t('切换年份','Year')
  $('.cover-title').textContent=t('我的代码年报','My Year in Code')
  $('#cover p').textContent=t('这一年，你在 GitHub 写下了怎样的故事？','What did you build on GitHub this year?')
  $('#generate span').textContent=offline?t('开启示例年报','Open demo'):t('生成我的年报','Get my recap')
  $('#demo span').textContent=t('查看示例','View demo')
  $('#demo').hidden=offline
  $('.scope span').textContent=t('包含私有仓库','Include private repositories')
  $('#upgrade span').textContent=t('加入私有仓库','Add private repos')
  localizeAccess()
}

function localizeAccess() {
  $('.scope').hidden = !!api.browserLookup
  if (api.browserLookup) scope.checked=false
  $('#privacy').innerHTML=icon('lock')+(offline?t('离线示例 · 使用模拟数据','Offline demo · Sample data'):
    api.browserLookup?t('仅公开数据 <span>·</span> 数据与隐私','Public data only <span>·</span> Privacy'):
    t('只读授权 <span>·</span> 数据与隐私','Read-only access <span>·</span> Privacy'))
}
$('#language').onclick=()=>{
  lang=t('en','zh')
  preferredLanguage=lang
  rememberLanguage(lang)
  localize()
  if (report) {report.aiStatus=null;renderReport(index)}
  reflectUrl()
}

function show(title, html) {
  dialogPane=null
  $('#dialog-title').textContent = title
  panel.innerHTML = html
  if (!modal.open) {
    openedFrom = document.activeElement
    modal.showModal()
  }
  modal.scrollTop = 0
  ;(panel.querySelector('input,button,a') || $('#dismiss')).focus({preventScroll:true})
}

function closeDialog() {
  dialogPane=null
  abortRequest?.abort()
  abortRequest = null
  if (posterUrl) URL.revokeObjectURL(posterUrl)
  posterUrl = null
  modal.close()
  panel.replaceChildren()
  openedFrom?.focus({preventScroll:true})
}

$('#dismiss').onclick = closeDialog
modal.oncancel = e => { e.preventDefault(); closeDialog() }
modal.onclick = e => {
  if (e.target !== modal) return
  const box = modal.getBoundingClientRect()
  if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) closeDialog()
}

function details() {
  const issues = report?.warnings || []
  const scopeTitle = report?.mode==='full'?t('完整版 · 含选定的私有仓库','Full recap · Selected private repositories'):
    report ? t('公开版 · 仅含公开提交','Public recap · Public commits only') : t('统计范围','What counts')
  show(report ? t('关于这份年报','About this recap') : t('数据与隐私','Data and privacy'),`
    ${issues.length?`<p class="warn">${warnings(issues)}</p>`:''}
    ${demo||offline?`<p class="warn">${t('这是 Luna 的模拟数据，用于体验报告。','This demo uses fictional data for Luna.')}</p>`:''}
    <h3>${scopeTitle}</h3>
    <p>${api.browserLookup?t('这里仅统计 GitHub 可检索的公开提交。','Only searchable public commits are counted here. '):
      t('默认统计 GitHub 可检索的公开提交，私有仓库仅计入本次勾选的部分。','By default we count searchable public commits. Private repositories count only when selected. ')}${t('按默认分支的作者提交计数，含合并提交，同一 SHA 只计一次。项目按仓库统计，语言取当前主语言。',
    'We count authored commits on default branches, including merges, once per SHA. Each project is a repository, grouped by its current primary language.')}</p>
    ${report?.mode==='full'?`<p>${t(`本次有 ${report.privateRepoCount} 个私有仓库计入提交。跨年很久才合入的提交可能遗漏。`,`Private repositories with commits: ${report.privateRepoCount}. Long delays between authoring and merging across years can cause omissions.`)}</p>`:''}
    <h3>${t('时间怎么算','How we count time')}</h3>
    <p>${t(`以 ${esc(timeZone)} 的作者时间为准。活跃日从零点开始。比较最晚提交时以凌晨 4 点为界，凌晨 3 点比晚上 11 点更晚，日期显示实际当天。`,
    `All author timestamps use ${esc(timeZone)}. Active days begin at midnight. The latest commit is ranked with a 4 am cutoff, so 3 am comes after 11 pm. Dates are shown as recorded locally.`)}</p>
    <h3>${t('权限与保存','Access and storage')}</h3>
    <p>${api.browserLookup ? t('浏览器直接向 GitHub 查询公开资料与提交记录，报告在这台设备上生成。本站不接收用户名和提交内容，无需登录或提供令牌。GitHub 可能限制匿名查询次数。',
      'Your browser requests public profile and commit data directly from GitHub and builds the recap on this device. This site does not receive your username or commits. No sign-in or token is needed. GitHub may limit anonymous requests.') :
      t('GitHub App 的 Contents 只读权限允许读取源码。年报查询账号、安装、仓库、提交和公开活动，不请求文件内容或代码差异。仓库数据和报告仅在内存中处理。',
      'GitHub’s read-only Contents permission can access source files. This app fetches profile, installation, repository, commit and public activity data. It never requests source files or diffs. Reports and repository data stay in memory. ') +
      (api.sealedSession ? t('登录令牌由服务器加密后保存在浏览器的 HttpOnly Cookie 中，最长有效 30 分钟。退出登录会清除该 Cookie。',
        'The server encrypts your login token in an HttpOnly cookie that lasts up to 30 minutes. Signing out clears the cookie.') :
        t('授权令牌仅在服务器内存暂存，最长 30 分钟。','The server keeps your token in memory for up to 30 minutes.'))}</p>
    <p>${t('历年贡献、作品影响力和协作只查公开记录。代码行数和公开徽章需手动读取。粉丝记录由你主动保存在本机，退出登录后仍保留，可单独清除。年度来信仅在本机分析数字。','History, reach and collaboration use public data. Line counts and achievements are opt-in. Saved follower snapshots stay on this device after logout until cleared. Reflections are computed locally.')}</p>
    <p>${t('阅读页显示真实项目名，导出的海报隐藏私有仓库名，保留用户名、统计数字和可能出现的公开项目名。','Private repository names are visible here but hidden on posters. Your username, totals and public repository names may appear on the poster.')}</p>
    ${offline||api.browserLookup?'':`<p>${t('退出会清除本地会话。你也可以在 GitHub 上','Signing out clears this session. On GitHub, you can ')}<a href="https://github.com/settings/installations" target="_blank" rel="noreferrer">${t('管理仓库','manage repositories')}</a> · <a href="https://github.com/settings/apps/authorizations" target="_blank" rel="noreferrer">${t('撤销 GitHub App 授权','revoke app access')}</a> · <a href="https://github.com/settings/applications" target="_blank" rel="noreferrer">${t('撤销 OAuth 授权','revoke OAuth access')}</a></p>`}
    ${api.authenticated?`<button class="sub" data-action="logout">${t('退出登录','Sign out')}</button>`:''}`)
}
$('#privacy').onclick = status.onclick = details

function home() {
  extrasAbort?.abort()
  if (modal.open) closeDialog()
  report = null
  pages = []
  demo = false
  story.replaceChildren()
  document.body.classList.remove('reading')
  document.body.dataset.sky = 'dusk'
  cover.hidden = $('#years').hidden = $('#privacy').hidden = false
  $('nav').hidden = story.hidden = status.hidden = $('#leave').hidden = $('#upgrade').hidden = true
  $('#logout').hidden = !api.authenticated
  scope.checked=false
  initializeCover()
  reflectUrl()
}

function pageAt(i) {
  if (i<0 || i>=pages.length) return
  index = i
  const [title,sky,content] = pages[index]
  const number = n => String(n).padStart(2,'0')
  document.body.dataset.sky = sky
  document.title = title + ' · ' + report.year + t(' 我的代码年报',' My Year in Code')
  document.body.dataset.chapter = String(index+1)
  story.innerHTML = `<article><div class="chapter">
    <span>${number(index+1)} / ${number(pages.length)}</span><i></i>${title}
    </div>${content}</article>`
  $('#steps').querySelectorAll('button').forEach((el,n) => el.setAttribute('aria-current', String(n===index)))
  $('#prev').disabled = index===0
  $('#next').disabled = index===pages.length-1
  $('#next').classList.toggle('hint',index===0)
  const next=pages[index+1]?.[1]
  if(!offline&&next&&next!==sky)new Image().src='art/'+next+'.png'
}

function renderReport(i) {
  pages = book(report,demo && !offline,lang)
  const full = report.mode==='full'
  const edition = full?t('完整版','Full'):t('公开版','Public')
  status.innerHTML = `${report.year} · ${demo ? edition+t('示例',' demo') : report.partial ? t('部分数据','Partial') : edition} ${icon('drop')}`
  status.classList.toggle('partial',report.partial)
  $('#upgrade').hidden = full || demo || !api.fullAvailable
  $('#steps').innerHTML = pages.map(([label],n)=>`<button aria-label="${t('第 '+(n+1)+' 页，','Page '+(n+1)+', ')}${esc(label)}" title="${esc(label)}" data-page="${n}"></button>`).join('')
  pageAt(i)
}

function read(data, isDemo) {
  if (modal.open) closeDialog()
  if (!data.totalCommits && !api.authenticated) {
    const canAdd = data.mode==='public' && api.fullAvailable
    show(t('这一年，日历还是空的','A quiet year'),`<p>${t(`@${esc(data.user.login)} 在 ${data.year} 年的统计范围内没有默认分支提交。`,
      `No default-branch commits for @${esc(data.user.login)} in ${data.year} within this selection.`)}</p>
      ${canAdd?`<button class="sub" data-action="full">${t('加入私有仓库','Add private repositories')}</button>`:''}
      <button class="minor" data-action="home">${t('回到首页切换年份','Choose a different year')}</button>`)
    return
  }
  extrasAbort?.abort()
  extrasAbort=new AbortController()
  report = data
  data.live=!!(!isDemo&&api.authenticated&&!api.browserLookup)
  data.pending=[]
  data.failed={}
  if(data.impact)data.impact=flatImpact(data.impact)
  if(data.live)try{data.samples=snapshots(data)}catch{data.storageError=true}
  demo = isDemo
  cover.hidden = $('#years').hidden = $('#logout').hidden = $('#privacy').hidden = true
  $('nav').hidden = story.hidden = status.hidden = $('#leave').hidden = false
  document.body.classList.add('reading')
  renderReport(0)
  reflectUrl()
  if(data.live){
    enrich('history')
    enrich('impact')
  }
  if (data.partial) show(t('已生成部分年报','Partial recap'),`<p>${warnings(data.warnings)}</p>
    <p>${t('以下数字与排名仅基于已获取的记录。','The charts and rankings only reflect the records we retrieved.')}</p>
    <button class="sub" data-action="close">${t('继续查看','View recap')}</button>`)
}

function startDemo(edition=mode()) {
  read(exampleReport(+field.value,timeZone,edition),true)
}

function notice(text) {
  show(t('暂时无法生成年报','Could not build your recap'),`<p>${esc(text)}</p>
    <div class="dialog-actions"><button class="sub" data-action="mine">${t('重新开始','Try again')}</button><button data-action="demo">${t('查看示例','View demo')}</button></div>`)
}

async function loadReport(login,ids) {
  const controller = new AbortController()
  abortRequest = controller
  show(t(`正在整理 ${field.value} 年的提交`,`Building your ${field.value} recap`),loadingView(t))
  try {
    const onProgress = progressDisplay(t,panel)
    if (api.browserLookup) {
      const {guestReport} = await import('./guest.mjs')
      const result = await guestReport({login,year:+field.value,timeZone,signal:controller.signal,onProgress})
      if (controller.signal.aborted) return
      abortRequest = null
      if (result.error) return notice(message(result.error))
      return read(result.data,false)
    }
    const search = new URLSearchParams({year:field.value,timeZone})
    if (login) search.set('login', login)
    const path = ids ? '/api/full-report?' : login ? '/api/public-report?' : '/api/report?'
    const options = {signal:controller.signal,headers:{Accept:'application/x-ndjson'}}
    if (ids) {
      options.method='POST'
      options.headers['Content-Type']='application/json'
      options.body=JSON.stringify({ids})
    }
    const response = await fetch(path+search,options)
    const {status:code,data} = await reportResponse(response,onProgress)
    if (controller.signal.aborted) return
    if (code===401) {
      clearSession()
      // A streamed response cannot clear its cookie once headers have been sent.
      if (api.sealedSession && response.ok) {
        await fetch('/api/logout',{method:'POST',signal:AbortSignal.timeout(3000)}).catch(()=>{})
        if (controller.signal.aborted) return
      }
    }
    abortRequest = null
    if (data.error==='selection_changed') {
      show(t('请重新选择仓库','Reselect repositories'),`<p>${message(data.error)}</p><button class="sub" data-action="refresh">${t('刷新列表','Refresh list')}</button>`)
      return
    }
    if (code!==200) return notice(errorText(data.error,lang,data.message))
    read(data,false)
  } catch {
    if (!controller.signal.aborted) notice(message('offline'))
  } finally {
    if (abortRequest === controller) abortRequest = null
  }
}

function publicLookup() {
  show(t('生成我的年报','Get my recap'),`<p>${api.browserLookup ?
    t('输入 GitHub 用户名即可。浏览器直接向 GitHub 查询公开提交，在本机生成报告，无需登录。','Enter a GitHub username. Your browser reads public commits directly from GitHub and builds the recap on this device. No sign-in needed.') :
    t('本机试用可直接输入 GitHub 用户名，统计公开提交。','Enter a GitHub username to try this local version with public commits.')}</p>
    <form id="lookup"><label for="login">${t('GitHub 用户名','GitHub username')}</label><div class="username"><span>@</span><input id="login" maxlength="39" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="octocat"></div>
    <p id="validation" role="alert"></p>
    <button class="sub" type="submit">${t('读取公开数据并生成','Build my public recap')} ${icon('arrow')}</button></form>
    ${api.browserLookup?'':`<button class="minor" data-action="full">${icon('lock')} ${t('加入私有仓库','Include private repositories')}</button>`}`)
  $('#lookup').onsubmit = e => {
    e.preventDefault()
    const login = $('#login').value.trim()
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(login)) {
      $('#validation').textContent = t('用户名只能包含字母、数字和中间的单个连字符。','Use letters, numbers and single hyphens between characters.')
      return
    }
    loadReport(login)
  }
}

async function generate() {
  const edition = mode()
  if (offline) return startDemo(edition)
  if (report) home()
  if (modal.open) closeDialog()
  await sessionReady
  if (edition==='full') return startFull()
  startPublic()
}

function startPublic() {
  scope.checked=false
  if (api.authenticated) return loadReport()
  if (api.configured) location.assign(authLink('public'))
  else if (api.publicLookup || api.browserLookup) publicLookup()
  else notice(message(api.configured===false?'unconfigured':'offline'))
}

function clearSession() {
  api.authenticated = api.fullSession = false
  $('#logout').hidden = true
}

function startFull() {
  scope.checked = true
  if (!api.fullAvailable) {
    if (api.configured===undefined) return notice(message('offline'))
    const local = api.localSetup
    show(local?t('接入私有仓库','Connect private repositories'):t('体验完整版','Full demo'),`
      <p>${local?t('本机首次接入需要创建一个 GitHub App。在 GitHub 确认后即可选择仓库。','Create your own GitHub App for local testing. Confirm it on GitHub, then choose repositories.'):
      t('此站点还没启用私有仓库。可以先体验模拟数据和海报匿名效果。','Private access is unavailable here. Try the demo to see how sharing hides private names.')}</p>
      ${local?`<p class="hint-text">${t('仅用于本机试用，应用归你的个人账号所有。向导只会新建 .env，不会覆盖已有配置。','The app belongs to your personal account. The wizard creates a new .env file and never overwrites an existing one.')}</p>
        <button class="sub" data-action="setup">${t('启动本机注册向导','Start local setup')} ${icon('arrow')}</button>`:''}
      <button class="${local?'minor':'sub'}" data-action="full-demo">${t('查看完整版示例','View full demo')} ${icon('arrow')}</button>
      <button class="minor" data-action="public">${t('只统计公开提交','Use public commits only')}</button>`)
    return
  }
  if (api.fullSession) return listRepositories()
  show(t('加入私有仓库','Add private repositories'),`
    <p>${t('授权后，选择要统计的私有仓库。首次安装建议选','After signing in, choose the private repositories to include. When installing the app, choose')} <b>Only select repositories</b>.</p>
    <p>${t('GitHub 的 Contents 只读权限允许读取源码。年报使用账号、仓库资料、提交记录与公开活动数据，不请求源码或文件差异。','GitHub’s read-only Contents permission can access code. We use profile data, repository details, commit lists and public activity. We never request source files or diffs.')}</p>
    <p class="hint-text">${t('报告中显示真实仓库名，分享海报自动隐藏私有仓库名。组织可能需要管理员批准。','The recap shows private names. Posters hide them. Organizations may require admin approval.')}</p>
    <button class="sub" data-action="authorize">${icon('github')} ${t('前往 GitHub 授权','Continue with GitHub')}</button>
    <button class="minor" data-action="close">${t('返回','Back')}</button>`)
}

async function setup(button) {
  button.disabled=true
  try {
    const res = await fetch('/api/local-setup',{method:'POST',headers:{'X-Year-Setup':'start'}})
    const data = await res.json()
    if (!modal.open || !button.isConnected) return
    if (!res.ok) return notice(errorText(data.error,lang,data.message))
    if (new URL(data.url).origin!=='http://127.0.0.1:4179') throw new Error()
    location.assign(data.url)
  } catch {
    if (button.isConnected) notice(message('offline'))
  }
}

async function listRepositories() {
  const controller = new AbortController()
  abortRequest = controller
  show(t('正在核对仓库','Checking access'),loadingView(t))
  progressDisplay(t,panel)({stage:'permissions'})
  try {
    const response = await fetch('/api/private-repos',{signal:controller.signal})
    const data = await response.json()
    if (controller.signal.aborted) return
    abortRequest = null
    if (response.status===401) clearSession()
    if (!response.ok) return notice(errorText(data.error,lang,data.message))
    repositoryPicker(data)
  } catch {
    if (!controller.signal.aborted) notice(message('offline'))
  } finally {
    if (abortRequest===controller) abortRequest = null
  }
}

function repositoryPicker({repos,warnings:issues,installations}) {
  const install = `<a href="${esc(api.installUrl)}" target="_blank" rel="noreferrer">${t('安装 GitHub App','Install app')} ↗</a>`
  const manage = `<a href="https://github.com/settings/installations" target="_blank" rel="noreferrer">${t('管理仓库','Manage')} ↗</a>`
  const refresh = `<button data-action="refresh">${t('刷新列表','Refresh')}</button>`
  const warning = issues.length ? `<p class="hint-text warn">${warnings(issues)}</p>` : ''
  if (!repos.length) {
    show(t('还没有可选仓库','No repositories yet'),`${warning}
      <p>${t('在 GitHub 安装应用并选择允许访问的仓库。完成后回到本页刷新列表。组织仓库可能需要管理员批准。','Install the app on GitHub, select repositories, then return here and refresh. Your organization may require admin approval.')}</p>
      <div class="repo-controls">${install} ${installations?manage:''}</div>
      <button class="sub" data-action="refresh">${t('刷新列表','Refresh list')}</button>
      <button class="minor" data-action="public">${t('只生成公开版','Use public commits only')}</button>`)
    return
  }
  const searchText=t('搜索组织或仓库名','Search by owner or repository')
  show(t('选择私有仓库','Private repositories'),`
    <p class="hint-text">${t('公开提交会自动计入。仅勾选这次想加入的私有仓库，最多 100 个。','Public commits are included automatically. Select up to 100 private repositories for this recap.')}</p>${warning}
    <form id="choose-repos">
      <input type="search" id="filter" aria-label="${searchText}" placeholder="${searchText}" autocomplete="off" spellcheck="false">
      <div class="repo-controls"><span id="selected" aria-live="polite"></span><button type="button" id="select-all">${t('全选匹配项','Select matches')}</button><button type="button" id="clear-all">${t('清空','Clear')}</button></div>
      <div id="repo-list"></div>
      <button class="sub" type="submit" disabled>${t('生成完整版年报','Build full recap')} ${icon('arrow')}</button>
    </form>
    <div class="repo-controls manage">${manage} ${install} ${refresh}</div>`)
  const selected = new Set()
  const list = $('#repo-list')
  const filter = $('#filter')
  const submit = $('#choose-repos [type=submit]')
  let matches
  function update() {
    $('#selected').textContent = `${t('已选','Selected')} ${selected.size} / ${repos.length}`
    submit.disabled = !selected.size
    $('#select-all').disabled = !matches.length || selected.size + matches.filter(r=>!selected.has(r.id)).length>100
    $('#clear-all').disabled = !selected.size
    for (const input of list.querySelectorAll('input')) input.disabled = !input.checked && selected.size>=100
  }
  function render() {
    const search = filter.value.trim().toLowerCase()
    matches = repos.filter(r=>r.name.toLowerCase().includes(search))
    list.innerHTML = matches.map(({id,name}) =>
      `<label><input type="checkbox" value="${id}" ${selected.has(id)?'checked':''}>${esc(name)}</label>`
    ).join('') || `<p>${t('没有匹配的仓库。','No matching repositories.')}</p>`
    update()
  }
  filter.oninput = () => { render(); list.scrollTop=0 }
  list.onchange = ({target}) => {
    if (target.checked) selected.add(Number(target.value))
    else selected.delete(Number(target.value))
    update()
  }
  $('#select-all').onclick = () => { matches.forEach(r=>selected.add(r.id)); render() }
  $('#clear-all').onclick = () => { selected.clear(); render() }
  $('#choose-repos').onsubmit = e => {
    e.preventDefault()
    if (selected.size && selected.size<=100) loadReport(null,[...selected])
  }
  render()
  filter.blur()
}

// Don't restore private project names or a previous selection from back-forward cache.
window.addEventListener('pagehide',()=>{
  if (offline) return
  if (modal.open) closeDialog()
  if (report?.mode==='full' && !demo) home()
})

async function logout() {
  try {
    const result = await fetch('/api/logout',{method:'POST'})
    if (!result.ok) throw new Error()
    clearSession()
    home()
    show(t('已退出登录','Signed out'),t('<p>本次会话已清除。你仍可以查看示例报告。</p>','<p>Your session has been cleared. You can still try the demo.</p>'))
  } catch { show(t('退出失败','Sign-out failed'),t('<p>请检查网络后再试。</p>','<p>Check your connection and try again.</p>')) }
}

function openPane(id,medal) {
  if (['history','impact','lines','badges'].includes(id)) return enrich(id)
  if (['snap','forget'].includes(id)) {
    try {report.samples=snapshots(report,id==='snap'?'add':'clear')}
    catch {report.storageError=true}
    id='reach'
  }
  if (id==='ai') return writeLetter()
  const data=report
  if (id==='insight'&&!data.aiStatus) {
    const language=lang
    modelStatus(language).then(state=>{
      if(report!==data||lang!==language) return
      data.aiStatus=state
      if(dialogPane?.id==='insight') refreshPane()
    })
  }
  const [title,html]=pane(report,id,lang,medal)
  show(title,html)
  dialogPane={id,medal,html}
}
function refreshPane() {
  if(!modal.open||!dialogPane||!report)return
  const {id,medal}=dialogPane
  const top=modal.scrollTop
  const [title,html]=pane(report,id,lang,medal)
  if(dialogPane.html===html)return
  dialogPane.html=html
  $('#dialog-title').textContent=title
  panel.innerHTML=html
  modal.scrollTop=top
}
async function writeLetter() {
  const data=report,language=lang
  if(data.composing)return
  const controller=new AbortController()
  abortRequest=controller
  data.composing=true
  data.aiError=false
  refreshPane()
  try {
    const note=await compose(data,language,controller.signal)
    if(!controller.signal.aborted) {
      data.letters??={}
      data.letters[language]=note
      data.aiStatus='available'
    }
  } catch {data.aiError=!controller.signal.aborted}
  finally {
    if(abortRequest===controller) abortRequest=null
    data.composing=false
    if(data===report) refreshPane()
  }
}
async function enrich(key) {
  const data=report,signal=extrasAbort.signal
  if(!data.live||data.pending.includes(key))return
  data.pending.push(key)
  delete data.failed[key]
  const render=()=>{
    const prev=pages[index]?.[2]
    pages=book(data,demo&&!offline,lang)
    if(prev!==pages[index][2])pageAt(index)
    refreshPane()
  }
  render()
  try {
    const params=new URLSearchParams({year:data.year,timeZone:data.timeZone})
    const res=await fetch('/api/'+key+'?'+params,{method:'POST',signal})
    if(report!==data||signal.aborted)return
    if(res.status===401) {
      clearSession()
      home()
      return notice(message('unauthorized'))
    }
    if(!res.ok)throw new Error()
    const payload=await res.json()
    if(report!==data||signal.aborted)return
    if(payload.login?.toLowerCase()!==data.user.login.toLowerCase()||
      (key!=='badges'&&(payload.year!==data.year||payload.timeZone!==data.timeZone)))throw new Error()
    data[key==='badges'?'official':key]=key==='impact'?flatImpact(payload):payload
  } catch {data.failed[key]=true}
  finally {
    if(report===data&&!signal.aborted){
      data.pending=data.pending.filter(k=>k!==key)
      render()
    }
  }
}

$('#contents').onclick=()=>{
  show(t('年报目录','Chapters'),`<div class="contents">${pages.map(([title],i)=>
    `<button data-action="go-page" data-page="${i}" aria-current="${i===index}"><span>${String(i+1).padStart(2,'0')}</span>${esc(title)}</button>`).join('')}</div>`)
}

async function save(variant='annual') {
  if(posterUrl)URL.revokeObjectURL(posterUrl)
  posterUrl=null
  const currentReport = report
  show(t('你的年度海报','Your poster'),`<p id="creating">${t('正在绘制海报…','Drawing your poster…')}</p>`)
  const drawing=$('#creating')
  try {
    const {poster} = await import('./poster.mjs')
    const fallback = api.browserLookup && location.pathname==='/' ? location.origin : ''
    const blob = await poster(currentReport,demo,{variant,lang,shareUrl:offline?'':api.shareUrl || fallback})
    if ($('#creating')!==drawing || currentReport!==report) return
    posterUrl = URL.createObjectURL(blob)
    const file = `github-${report.year}-${demo?'demo-':''}${variant}.png`
    const note = report.mode==='full' ? t('私有项目名已隐藏，海报仍含用户名和统计数字。','Private names are hidden. Your username and stats are visible.') :
      t('也可以长按图片保存到手机','On mobile, press and hold to save.')
    const tabs=[['annual',t('年度','Year')],['career',t('生涯','Career')],['awards',t('成就','Badges')]]
    panel.innerHTML = `<div class="switches poster-tabs">${tabs.map(([k,label])=>`<button data-action="poster" data-variant="${k}" aria-pressed="${variant===k}">${label}</button>`).join('')}</div><img class="poster" alt="${t('年度分享海报','Shareable year in code poster')}" src="${posterUrl}"><a class="sub" href="${posterUrl}" download="${file}">${icon('save')}${t('下载 PNG 海报','Download PNG')}</a><p class="save-note">${note}</p>`
  } catch {
    if ($('#creating')===drawing) show(t('海报生成失败','Could not create poster'),t('<p>请检查网络后，再次尝试保存海报。</p>','<p>Check your connection and try again.</p>'))
  }
}

function action(e) {
  const el = e.target.closest('[data-action]')
  if (!el) return
  switch (el.dataset.action) {
    case 'demo': startDemo(); break
    case 'full-demo': startDemo('full'); break
    case 'public': startPublic(); break
    case 'full': startFull(); break
    case 'setup': setup(el); break
    case 'home': home(); break
    case 'authorize': location.assign(authLink('full')); break
    case 'refresh': listRepositories(); break
    case 'mine': generate(); break
    case 'again': pageAt(0); break
    case 'save': save(); break
    case 'explore':openPane(el.dataset.pane,el.dataset.medal);break
    case 'trend':report.trendKey=el.dataset.key;renderReport(index);break
    case 'poster':save(el.dataset.variant);break
    case 'go-page':closeDialog();pageAt(Number(el.dataset.page));break
    case 'close': closeDialog(); break
    case 'logout': logout(); break
    case 'list': {
      const language = el.dataset.kind==='language'
      show(language?t('仓库主语言','Primary languages'):t('参与的项目','Projects'),ranking(language ? report.languages : report.repos,language,true,lang))
      break
    }
  }
}
panel.addEventListener('click',action)
story.addEventListener('click',action)

function inspect(e) {
  const el = e.target.closest('[data-detail]')
  if (!el) return
  const figure = el.closest('figure')
  figure.querySelector('.detail').textContent = el.dataset.detail
  figure.querySelector('.selected')?.classList.remove('selected')
  el.classList.add('selected')
  if (el.classList.contains('cell')) {
    const heat = el.parentNode
    heat.setAttribute('aria-valuenow', [...heat.querySelectorAll('.cell')].indexOf(el)+1)
    heat.setAttribute('aria-valuetext', el.dataset.detail)
  }
}
for (const type of ['click','focusin']) story.addEventListener(type,inspect)
story.addEventListener('pointermove',e=>{
  if (e.pointerType==='mouse') inspect(e)
  else if (e.target.closest('.heat')) {
    const target = document.elementFromPoint(e.clientX,e.clientY)
    if (target) inspect({target})
  }
})
$('#leave').onclick = $('#brand').onclick = home
$('#demo').onclick = () => startDemo()
$('#upgrade').onclick = startFull
$('#generate').onclick = generate
$('#logout').onclick = logout
$('#prev').onclick = () => pageAt(index-1)
$('#next').onclick = () => pageAt(index+1)
$('#steps').onclick = e => {
  const target = e.target.closest('button')
  if (target) pageAt(+target.dataset.page)
}

document.addEventListener('keydown',e=>{
  if (!report || modal.open || e.ctrlKey || e.altKey || e.metaKey) return
  if (e.key==='Escape') return home()
  const delta = ({ArrowLeft:-1,ArrowUp:-1,PageUp:-1,ArrowRight:1,ArrowDown:1,PageDown:1})[e.key]
  if (e.target.matches('.heat') && e.key.startsWith('Arrow') && delta) {
    e.preventDefault()
    const cells = e.target.querySelectorAll('.cell')
    const step = (e.key==='ArrowLeft' || e.key==='ArrowRight') ? 7 : 1
    const n = Number(e.target.getAttribute('aria-valuenow')) - 1
    inspect({target:cells[Math.max(0,Math.min(cells.length-1,n+step*delta))]})
    return
  }
  if (delta) { e.preventDefault(); pageAt(index+delta) }
})

let from
document.addEventListener('touchstart',e=>{
  from = !modal.open && report && e.touches.length===1 && !e.target.closest('.heat') ? e.touches[0] : null
},{passive:true})
document.addEventListener('touchend',e=>{
  if (!from || modal.open || !report) return
  const x = from.clientX-e.changedTouches[0].clientX
  const y = from.clientY-e.changedTouches[0].clientY
  const dist = Math.abs(x)>Math.abs(y) ? x : y
  if (Math.abs(dist)>46) pageAt(index+Math.sign(dist))
  from = null
},{passive:true})
let lastWheel = 0
document.addEventListener('wheel',e=>{
  if (modal.open || !report || e.ctrlKey || Math.abs(e.deltaY)<18) return
  const now=Date.now()
  if (now-lastWheel>650) pageAt(index+Math.sign(e.deltaY))
  lastWheel=now
},{passive:true})

// Use the existing session request. A slow server must not block the demo
// or change the time zone of a recap that is already open.
const sessionReady = offline || staticSite ? Promise.resolve() : fetch('/api/session')
  .then(res=>res.ok ? res.json() : null).catch(()=>null).then(data=>{
    if (!data) return
    api=data
    if (report) $('#upgrade').hidden=demo || report.mode==='full' || !api.fullAvailable
    else {
      initializeCover()
      if (modal.open && openedFrom===$('#privacy')) details()
    }
    $('#logout').hidden = !api.authenticated || !!report
  })
await Promise.race([sessionReady,new Promise(resolve=>setTimeout(resolve,650))])
if (!timeZone) initializeCover()
if (!offline) {
  if (params.get('demo')==='full') startDemo('full')
  else if (params.get('demo')==='1') startDemo('public')
  else if (!staticSite && (params.has('error') || params.has('connected'))) {
    await sessionReady
    reflectUrl()
    if (params.has('error')) notice(message(params.get('error')))
    else if (params.get('mode')==='full' && api.fullSession) startFull()
    else if (api.authenticated && params.get('mode')!=='full') loadReport()
    else notice(message('state'))
  }
}
