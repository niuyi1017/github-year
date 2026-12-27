import {chapters,ranking,esc,icon} from './story.mjs'
import {awards,identity} from './awards.mjs'
import {rhythm,career,nfmt as fmt,ago,dateAt,metricKeys,finite,signed,delta} from './stats.mjs'
import {reading} from './insights.mjs'

const titles=[
  ['初次相遇','Where it began'],['年度足迹','Your footprint'],['日常节奏','Your rhythm'],['最忙的一天','Busiest day'],
  ['最晚的一次提交','Latest commit'],['你创造的世界','Your projects'],['星光收藏','Stargazers'],['走进开源','Open source'],
  ['一起写代码的人','Collaborators'],['代码之外','Beyond commits'],['代码的颜色','Your languages'],['你的影响力','Your reach'],
  ['成就收藏馆','Trophy room'],['那些年','Through the years'],['刷新纪录','Personal bests'],['年度称号','Your yearly title']
]
const metrics=[
  ['提交','Commits'],['活跃天数','Active days'],['项目','Projects'],['发起 PR','PRs opened'],['合入 PR','PRs merged'],['发起 Issue','Issues'],
  ['提交评审','Reviews'],['创建仓库','New repos'],['最长连续','Streak'],['单日最高','Daily high'],['外部提交项目','External repos']
]
const metric=(key,en)=>metrics[metricKeys.indexOf(key)][en?1:0]
const button=(id,text,extra='')=>`<button class="link more" data-action="explore" data-pane="${id}" ${extra}>${text} ${icon('arrow')}</button>`
const star=()=>`<svg viewBox="0 0 15 15" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="M6 0h3v4h2v1h4v3h-2v2h-2v2h1v3H9v-2H6v2H3v-3h1v-2H2V8H0V5h4V4h2z"/></svg>`
const grid=list=>`<dl class="triples">${list.map(([label,val])=>`<div><dt>${label}</dt><dd>${esc(typeof val==='string'?val:fmt(val))}</dd></div>`).join('')}</dl>`
const headline=(value,unit='')=>`<h2 class="big jumbo" style="--digits:${Math.max(4,String(value).length)}">${value}<small>${unit}</small></h2>`
const paragraph=s=>'<'+'p>'+s+'</p>'
const strip=(title,items=[])=>`<div class="short-list">${items.map(([name,num],i)=>`<div><span>${i+1}</span><b title="${esc(name)}">${esc(name)}</b><em>${num}</em></div>`).join('')}</div>`
const list=items=>`<dl class="ledger">${items.map(([name,num])=>`<div><dt>${esc(name)}</dt><dd>${typeof num==='string'?esc(num):fmt(num)}</dd></div>`).join('')}</dl>`
const spell=(row,en)=>row?.name==='其他'&&en?'Other':row?.name
const statusText=(r,key,t)=>{
  if(r[key]) return r[key].partial?`<small class="limit">${t('部分数据','Partial')}</small>`:''
  if(r.pending?.includes(key)) return `<span class="pulse-label">${t('正在补齐公开记录…','Checking public records…')}</span>`
  return r.live?button(key,t('重新读取','Try again')):`<span class="pulse-label">${t('登录版可查看详细数据','Available when signed in')}</span>`
}
const zoom=(id,zh,en,t)=>button(id,t(zh,en))
const rangeNote=(r,t)=>`<p class="muted">${t('只统计当前可见的公开贡献。历年数据按 GitHub 贡献记录归档，可能与默认分支提交检索结果不同。空缺表示无法核实。','Public GitHub contribution records only. They may differ from default-branch commit search. A dash indicates unavailable data.')}</p>`
function trend(years,key,en) {
  const max=Math.max(1,...years.map(y=>y[key]||0))
  const title=y=>`${y.year} · ${metric(key,en)} ${fmt(y[key])}`
  if(!years.length)return ''
  return `<figure class="trend"><div>${years.map((y,i)=>`<button data-detail="${title(y)}" aria-label="${title(y)}" class="${finite(y[key])?'':'missing'}" style="--h:${Math.round(100*y[key]/max)}%;--i:${i}"><i></i><span>${years.length>11&&i%3&&i!==years.length-1?'':String(y.year).slice(-2)}</span></button>`).join('')}</div><figcaption class="detail">${title(years.at(-1))}</figcaption></figure>`
}
function stars(n) {
  if(!n) return ''
  return `<div class="sky-dots" aria-hidden="true">${Array.from({length:Math.min(60,n)},(_,i)=>`<i style="--x:${(i*67)%99}%;--y:${(i*i*5+i*3)%94}%;--delay:${(i%12)*.12}s">${i%7?'':star()}</i>`).join('')}</div>`
}
function palette(lang) {
  const en=lang==='en'
  const t=(zh,english)=>en?english:zh
  return {en,t,go:(id,zh,english)=>zoom(id,zh,english,t)}
}
export function book(r,demo,lang='zh') {
  const {en,t,go}=palette(lang)
  const {year,user,history:h,impact:i}=r
  const {years,total,current,records,best}=career(h)
  const s=rhythm(r), o=i?.owned, a=i?.collaboration, ext=i?.external
  const joined=user.joined||h?.joined
  const asOf=dateAt(r.timeZone)<year+'-12-31'?dateAt(r.timeZone):year+'-12-31'
  const age=joined?ago(joined,asOf)+1:0
  const old=r.totalCommits?chapters(r,demo,lang):[]
  const raw=k=>old[k]?.[2]||paragraph(t('这段时间，没有可见的提交。','No visible commits in this period.'))
  const ledger=awards(r,lang), unlocked=ledger.filter(b=>b.earned)
  const who=identity(r,lang)
  const pages=[]
  const add=(sky,text)=>pages.push([titles[pages.length][en?1:0],sky,text])
  const wait=key=>statusText(r,key,t)
  const scene=(key,body)=>r[key]?body+wait(key):`<div class="empty-illustration">${icon('star')}</div>${wait(key)}`
  const days=t('天','days')
  const avatar=typeof user.avatarUrl==='string'&&/^https:\/\/avatars\.githubusercontent\.com\//.test(user.avatarUrl)
    ?`<img alt="" referrerpolicy="no-referrer" src="${esc(user.avatarUrl)}">`:who.icon
  add('dusk',`<div class="greeting">${avatar}<div><p class="hello">${t('你好，','Hello, ')}<span>@${esc(user.login)}</span></p>
    <small>${joined?esc(joined)+' · '+t('加入 GitHub','Joined GitHub'):t('欢迎回到','Welcome to')+' '+year}</small></div></div>`+
    (age>0?paragraph(t('截至这份年报，你和 GitHub 相伴了','By the end of this recap, you’ve spent'))+headline(fmt(age),days):
      headline(year)+paragraph(t('来翻开你的年度故事。','Open your year in code.')))+
    paragraph(t('这一年，以及走过的每一年。','This year, and every year along the way.'))+
    go('moments','看看成长里程碑','See milestones'))
  add('dusk',raw(0)+go('compare','对比去年同期与生涯累计','Compare with past years'))
  add('dusk',raw(1)+go('habits','作息、周末与休息日','Weekends and daily patterns'))
  add('dusk',raw(2)+go('day','这一天的首末提交与最忙周','Daily timeline and busiest week'))
  add('night',raw(3)+go('habits','查看凌晨活跃记录','See late-night activity'))
  add('night',raw(4).replace(/<button class="link".*$/s,'')+go('projects','项目档案与版本发布','Project history and releases'))
  add('night',scene('impact',paragraph(t('你的原创公开项目，目前共收获','Your original public projects now have'))+
    headline(fmt(o?.stars),star()+' Stars')+stars(o?.stars)+
    paragraph(finite(o?.starsThisYear)?t(`其中 <strong>${fmt(o.starsThisYear)}</strong> 颗在 ${year} 年点亮。`,`<strong>${fmt(o.starsThisYear)}</strong> of them arrived in ${year}.`):t('每一颗星，都来自一次收藏。','Each star is a bookmark.'))+
    strip('',(o?.top||[]).slice(0,2).map(p=>[p.name,fmt(p.stars)+' ★']))+
    go('stars','星标里程碑和我的收藏','Star milestones and bookmarks')))
  add('night',scene('impact',paragraph(t('这一年，你参与了','This year, you joined'))+
    headline(fmt(ext?.openSourceCount),t('个外部开源项目','open source projects'))+
    paragraph(t(`你在 ${fmt(ext?.count)} 个外部公开仓库留下了足迹。`,`Across ${fmt(ext?.count)} external public repositories.`))+
    strip('',(ext?.openSourceTop||[]).slice(0,3).map(p=>[p.name,fmt(p.stars)+' ★']))+
    go('open','参与的组织与项目','Projects and organizations')))
  add('night',scene('impact',paragraph(t('在公开讨论和评审里，你遇见了','In public discussions and reviews, you met'))+
    headline(fmt(a?.people),t('位开发者','developers'))+
    `<div class="orbit">${(a?.top||[]).slice(0,6).map(({login},k)=>`<i style="--i:${k}" title="@${esc(login)}">${esc(login[0]?.toUpperCase())}</i>`).join('')}</div>`+
    paragraph(a?.top?.length?t(`和 <strong>@${esc(a.top[0].login)}</strong> 的交集最多。`,`Most overlap with <strong>@${esc(a.top[0].login)}</strong>.`):t('一个人的探索，也值得记录。','Solo projects matter, too.'))+
    go('people','看看一起协作的人','Meet your collaborators')))
  add('night',scene('history',paragraph(t('在公开项目中，你留下了','In public projects, you left'))+
    headline(fmt(current?.reviews),t('次评审','reviews'))+
    grid([['Issue',current?.issues],[t('发起 PR','PRs opened'),current?.prs],[t('合入 PR','PRs merged'),current?.merged]]))+
    go('work','协作详情与代码行数','Review activity and lines changed'))
  add('night',raw(5).replace(/<button class="link".*$/s,'')+go('languages','技术变化与完整排名','Language history and ranking'))
  add('night',paragraph(t('截至今天，关注你的开发者有','Your audience today'))+
    headline(fmt(i?.followers??user.followers),t('人','followers'))+
    grid([[t('正在关注','Following'),i?.following??user.following],[t('公开仓库','Public repos'),user.public_repos],['Forks',o?.forks]])+
    go('reach','影响力与粉丝增长','Reach and follower growth')+wait('impact'))
  add('dawn',headline(fmt(unlocked.length),'/ '+ledger.length+' '+t('枚年报勋章','badges'))+
    `<div class="trophies">${[...unlocked,...ledger.filter(b=>!b.earned)].slice(0,6).map(m=>`<button class="${m.earned?'':'dim'}" aria-label="${esc(m.name)}" data-action="explore" data-pane="medals" data-medal="${m.id}">${m.icon}</button>`).join('')}</div>`+
    paragraph(t('你的每一步，都值得被记住。','Small steps deserve a place on the shelf.'))+
    go('medals','打开勋章墙','All badges')+go('official','GitHub 官方徽章','GitHub achievements'))
  const key=r.trendKey||'commits'
  add('dawn',scene('history',paragraph(t('从加入 GitHub 到这份年报','From your first year on GitHub to this one'))+
    headline(fmt(total[key]),metric(key,en))+
    `<div class="switches">${['commits','days','projects','prs'].map(k=>`<button aria-pressed="${key===k}" data-action="trend" data-key="${k}">${metric(k,en)}</button>`).join('')}</div>`+
    trend(years,key,en)+go('compare','公开贡献全览','Public contribution totals')))
  add('dawn',scene('history',years.length>1&&metricKeys.some(k=>finite(best[k]))?
    paragraph(t('这一年，你刷新了','This year you set'))+headline(records.length,t('项个人纪录','personal bests'))+
    strip('',[...records,...metricKeys.filter(k=>!records.includes(k)&&finite(best[k]))].slice(0,3).map(k=>[metric(k,en),fmt(best[k])+' → '+fmt(current[k])]))+
    go('records','对比各项历史最佳','Compare personal bests'):
    paragraph(t('这一年，是下一次回望的起点。','This year is your starting point.'))+go('compare','查看已知年份','See available years')))
  add('dawn',`<div class="hero-cat">${who.icon}<p class="hello"><span>@${esc(user.login)}</span> · ${year}</p></div>
    <h2 class="big badge-title">${esc(who.title)}</h2><p>${esc(who.description)}</p>
    ${go('insight','读一封 AI 年度来信','Your AI reflection')}
    <div class="start"><button class="primary" data-action="save">${icon('save')}${t('保存年报海报','Save poster')}</button>
    <button class="ghost" data-action="${demo?'mine':'again'}">${demo?t('生成我的','My turn'):t('再看一次','Replay')}</button></div>`)
  return pages
}

const momentLabels={
  joined:['加入 GitHub','Joined GitHub'],firstCommit:['首次公开提交','First commit'],firstProject:['创建首个公开仓库','First repository'],
  firstIssue:['第一次发起 Issue','First issue'],firstPR:['第一次发起 PR','First pull request'],firstMerge:['第一个 PR 合入','First PR merged'],
  firstReview:['第一次评审代码','First review'],firstExternal:['首次向外部仓库提交','First external commit'],
  commits1000:['第 1,000 次公开提交','1,000th commit'],commits10000:['第 10,000 次公开提交','10,000th commit']
}
const table=(head,rows)=>`<div class="table-scroll"><table><thead><tr>${head.map(k=>`<th>${esc(k)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(row=>`<tr>${row.map(k=>`<td>${esc(k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
const heading=title=>`<h3>${esc(title)}</h3>`
const note=s=>`<p class="muted">${esc(s)}</p>`
export function pane(r,id,lang='zh',medal) {
  const {t,en,go}=palette(lang)
  const {year,history:h,impact:i,lines,official}=r
  const s=rhythm(r),{years,current,total,records,best,languages,newLanguages,growth}=career(h)
  const a=i?.collaboration,o=i?.owned,e=i?.external
  const wait=k=>statusText(r,k,t)
  const show=(zh,english,html)=>[t(zh,english),html]
  const scope=k=>!r[k]?wait(k):!r[k].partial?'':note(t(r[k].warnings?.join(' ')||'只显示部分可见数据。','Partial results. GitHub limits or missing records may affect the totals.'))+(r.live?go(k,'重新读取','Reload'):'')
  const foot=rangeNote(r,t)+scope('history')
  const pub=note(t('个人名下当前可见的公开非 Fork 仓库。年度获星仅计至今仍保留的 Star。','Your current public, non-fork repositories. Only stars still present today can be counted.'))+scope('impact')
  const starred=rows=>list((rows||[]).map(p=>[p.name,fmt(p.stars)+' ★']))
  const day=t(' 天',' days')
  const at=k=>k||'—'
  switch(id) {
    case 'moments': {
      const items=h?.milestones?.length?h.milestones:r.user.joined?[{kind:'joined',date:r.user.joined}]:[]
      return show('我的里程碑','Milestones',`<ol class="moments">${items.map(m=>`<li><time>${esc(m.date)}</time>${esc(momentLabels[m.kind]?.[+en]||m.kind)}</li>`).join('')}</ol>`+foot+go('records','历史最佳','Personal bests'))
    }
    case 'compare': {
      const prev=h?.previous
      const diff=k=>signed(delta(current?.[k],prev?.[k]))
      return show('我的公开贡献','Public contributions',
        note(t(`截至 ${h?.asOf||year}。上一年取相同日期区间，累计含所选年份。`,`Through ${h?.asOf||year}. Previous figures cover the same period. Totals include the selected year.`))+
        table([t('指标','Metric'),year,t('上年同期','Prior'),t('变化','Δ'),t('累计','Total')],metricKeys.map(k=>[metric(k,en),fmt(current?.[k]),fmt(prev?.[k]),diff(k),fmt(h?.totals?.[k]??total[k])]))+
        note(t('项目按有提交的仓库去重。连续天数与单日最高取最大值。合入 PR 按合并时间统计。','Projects count unique repositories with commits. Streaks and daily highs use maxima. Merged PRs use merge dates.'))+foot+
        heading(t('逐年明细','Year by year'))+table([t('年份','Year'),...metricKeys.map(k=>metric(k,en))],years.slice().reverse().map(y=>[y.year,...metricKeys.map(k=>fmt(y[k]))]))+
        go('records','查看纪录','Personal bests'))
    }
    case 'records': {
      const then=k=>years.slice(0,-1).find(y=>finite(best[k])&&y[k]===best[k])?.year
      return show('刷新个人纪录','Personal bests',note(t('将这一年与此前各年全年最高值比较。★ 标记严格超过往年纪录的项目。','Compared with all earlier full years. A star marks a new high.'))+
        table([t('指标','Metric'),year,t('往年最高','Previous best'),t('年份','Year')],metricKeys.map(k=>[metric(k,en),(records.includes(k)?'★ ':'')+fmt(current?.[k]),fmt(best[k]),then(k)||'—']))+foot)
    }
    case 'habits': case 'day': {
      const b=s.milestone
      const daily=heading(t('最忙的一天','Busiest day')+' · '+at(r.busiest?.date))+
        list([[t('首次提交','First commit'),at(b?.first)],[t('最后提交','Last commit'),at(b?.last)],[t('项目数','Projects'),b?.projects],[t('提交数','Commits'),r.busiest?.count],
          [t('最忙周 · 周一','Peak week starting'),at(s.week?.[0])],[t('该周提交','Week total'),s.week?.[1]],[t('单日最多项目','Most projects in a day'),s.most?s.most.date+' · '+s.most.projects:null]])
      const routine=heading(t('我与日历','Daily patterns'))+
        list([[t('第一天','First active day'),at(s.first)],[t('最后一天','Last active day'),at(s.last)],[t('连续活跃月数','Consecutive months'),s.months],
          [t('周一至周五提交','Weekday commits'),s.workdays],[t('周末提交','Weekend commits'),s.weekend],
          [t('常用时段','Peak hour'),r.totalCommits?s.peakHour+':00 – '+s.peakHour+':59':null],[t('每天首次提交中位数','Median start'),at(s.median)],
          [t('凌晨提交 · 0–4 时','Midnight–4 am commits'),s.late],[t('凌晨活跃天数','Days active before 4 am'),r.dayStats?s.nights:null],
          [t('两次提交间最长空白','Longest break'),s.maxGap+day],[t('再次出发','Returned on'),at(s.gapEnd)]])
      return show('我的时间表','Daily log',(id==='day'?daily+routine:routine+daily)+note(t('按当地时间统计，提交间隔不代表工作时长。','Local time. Intervals between commits do not measure hours worked.')))
    }
    case 'projects': {
      const active=new Map((r.activity||[]).map(v=>[v.name,v]))
      const back=[...active.values()].filter(p=>p.gap>=30).sort((a,b)=>b.gap-a.gap)
      return show('项目档案','Project archive',heading(t('个人原创公开项目','Your original public projects'))+
        list([[t('本年新建','Created this year'),o?.newCount],[t('发布版本数','Releases'),o?.releases],[t('收到他人 PR 的项目','Repos receiving PRs'),o?.contributedCount],
          [t('新作获星最多','Top new project'),o?.rising?.name||'—']])+scope('impact')+
        (o?.top?.length?table([t('热门作品','Top projects'),'Releases','Stars','Forks'],o.top.map(p=>[p.name,fmt(p.releases),fmt(p.stars),fmt(p.forks)])):'')+
        heading(t('陪伴最久的公开项目','Longest-running public projects'))+list((h?.projects||[]).slice(0,5).map(p=>[p.name,p.first+'–'+p.last+' · '+p.years+t(' 年',' yrs')]))+scope('history')+
        (back.length?heading(t('时隔 30 天以上，再次提交','Back after 30+ days'))+list(back.map(p=>[p.name,p.resumed+' · '+p.gap+day])):'')+
        heading(t('年度项目排名','Annual project ranking'))+
        r.repos.map((p,k)=>{const v=active.get(p.name)
          return `<details class="project"><summary>${k+1} · ${esc(p.name)} ${p.private?icon('lock'):''}<b>${fmt(p.count)}</b></summary>${list([[t('仓库主语言','Primary language'),spell({name:p.language},en)],[t('首次提交','First commit'),v?.first],[t('末次提交','Last commit'),v?.last],[t('活跃天数','Active days'),v?.days]])}</details>`
        }).join(''))
    }
    case 'stars': return show('收获与收藏','Stargazers and bookmarks',list([
      [t('当前总星数','Current stars'),o?.stars],[year+t(' 年获得',' stars'),o?.starsThisYear],[t('拥有 Star 的项目','Starred projects'),o?.starredCount],
      [t('本年收获首颗留存星','First retained star this year'),o?.firstStarCount],
      ...[10,100,1000].map(n=>[n+'+ Stars · '+t('项目数','repos'),o?.milestones?.[n]])])+
      table([t('我的作品','Project'),year,t('现有 Star','Stars now')],(o?.top||[]).map(p=>[p.name,fmt(p.starsThisYear),fmt(p.stars)]))+pub+
      heading(t('这一年我收藏的公开项目','Public bookmarks this year')+' · '+fmt(i?.starred?.count))+starred(i?.starred?.top)+note(t('仅含至今仍在收藏夹的项目。','Only bookmarks you still keep.')))
    case 'open': return show('走进开源','Open source',
      list([[t('参与外部公开项目','External public repos'),e?.count],[t('其中确认开源许可','Recognized licenses'),e?.openSourceCount],[t('外部组织','Organizations'),e?.organizationCount]])+
      note(t('汇总在非本人名下公开仓库的提交、PR、Issue 与评审。按常见开源许可证保守识别。Star 属于各项目。','Counts commits, PRs, issues and reviews in public repos owned by others. We recognize common open source licenses. Stars belong to the projects.'))+
      table([t('开源项目','Open source'),t('许可','License'),'Stars'],(e?.openSourceTop||[]).map(p=>[p.name,p.license||'—',fmt(p.stars)]))+
      heading(t('外部公开项目 · 按星数','External public repos by stars'))+starred(e?.top)+
      heading(t('参与的组织 · 项目数','Organizations by projects'))+list((e?.organizations||[]).map(o=>[o.login,o.count]))+scope('impact'))
    case 'people':return show('同行的人','Collaborators',list([
      [t('协作开发者','Collaborators'),a?.people],[t('去年也有互动','Also seen last year'),a?.returningPeople],[t('今年可见，去年未见','Unseen last year'),a?.newPeople],
      [t('评审过的作者','Authors reviewed'),a?.reviewedAuthors],[t('收到的评审','Reviews received'),a?.receivedReviews]])+
      heading(t('互动最多 · 可见次数','Most interactions'))+list((a?.top||[]).map(p=>['@'+p.login,p.count]))+
      note(t('按公开 PR、Issue、评审及合并等可见互动去重，排除自己和机器人。去年未见不一定代表第一次合作。','From visible public PRs, issues, reviews and merges, excluding bots and yourself. Someone unseen last year may be a past collaborator.'))+scope('impact'))

    case 'work': return show('代码之外','Beyond commits',heading(t('我的公开 PR','Public pull requests'))+list([
      [t('年度发起','Opened during the year'),a?.prs],[t('其中至今已合入','Of those, merged to date'),a?.merged],
      [t('其中合入比例','Share merged'),a?.prs&&finite(a.merged)?Math.round(a.merged/a.prs*100)+'%':null],
      [t('提交正式评审','Formal reviews given'),a?.reviewed],[t('收到正式评审','Formal reviews received'),a?.receivedReviews]])+
      note(t('本页按 PR 创建年分组。历史对比按合并日期统计，贡献日历中的评审与逐条评审记录也可能不同。','Grouped by the year a PR was opened. Historical totals use merge dates. Review events may differ from contribution counts.'))+scope('impact')+
      heading(t('公开代码变更','Public lines changed'))+
      note(t('按需读取公开默认分支的行数统计，不请求文件内容和差异。行数可能包含生成文件，不能衡量工作量。','On request, we read line counts from public default branches, without source files or diffs. Generated files may count. Lines do not measure effort.'))+
      (lines?list([[t('增加行数','Lines added'),lines.additions],[t('删除行数','Lines removed'),lines.deletions],[t('覆盖提交','Commits counted'),lines.commits],[t('覆盖项目','Projects counted'),lines.projects]])+
        table([t('项目','Project'),'+','−'],lines.top.map(p=>[p.name,fmt(p.additions),fmt(p.deletions)]))+scope('lines'):
        r.live&&!r.pending?.includes('lines')?go('lines',r.failed?.lines?'重新统计行数':'统计公开代码行数',r.failed?.lines?'Retry line counts':'Count lines changed'):wait('lines')))
    case 'languages':return show('技术足迹','Language history',ranking(r.languages,true,true,lang)+note(t('按提交所在仓库的当前主语言归类。','Grouped by the repository’s current primary language.'))+
      heading(t('历年公开主语言','Top public language by year'))+list(years.slice().reverse().map(y=>[y.year,spell({name:y.language},en)||'—']))+
      heading(t('今年首次出现','First seen this year'))+paragraph(h?.projectsCount==null||years.some(y=>!y.languages)?'—':esc(newLanguages.map(p=>p.name).join(' · ')||'—'))+
      heading(t('比去年同期增加的公开提交','Gains over the same period last year'))+list(growth.map(p=>[p.name,signed(p.gain)]))+
      table([t('语言','Language'),t('首次','First'),t('活跃年数','Years'),t('提交','Commits')],languages.map(p=>[p.name,p.first,p.years,fmt(p.count)]))+foot)
    case 'reach': {
      const samples=r.samples||[],first=samples[0],last=samples.at(-1)
      const annual=samples.filter(v=>dateAt(r.timeZone,new Date(v.at)).startsWith(year+'-'))
      const actual=annual.length<2?'':heading(t('年内有记录的区间','Recorded interval this year'))+
        list([[dateAt(r.timeZone,new Date(annual[0].at))+' → '+dateAt(r.timeZone,new Date(annual.at(-1).at)),signed(annual.at(-1).count-annual[0].count)]])
      const rows=samples.slice().reverse().map(v=>[new Date(v.at).toLocaleString(en?'en-US':'zh-CN',{timeZone:r.timeZone}),v.count])
      const buttons=r.live&&r.user.id&&finite(r.user.followers)&&r.observedAt
      return show('影响力与粉丝','Reach and followers',list([
        [t('当前粉丝','Followers now'),i?.followers??r.user.followers],[t('原创公开作品','Public originals'),o?.count],
        ['Stars',o?.stars],['Forks',o?.forks],[t('获得他人 PR 的作品','Projects with incoming PRs'),o?.contributedCount]])+pub+
        heading(t('粉丝净增长','Net follower growth'))+
        note(t('只在你点击后，在本机保存本次生成时的粉丝数与时间。下次重新生成年报并记录后，可比较两次快照。无法还原首次记录前的变化。','Save this recap’s follower count and timestamp on this device. Generate a new recap and save again to compare. Earlier growth cannot be reconstructed.'))+
        (r.sample?note(t('示例不保存记录。','The demo does not store counts.')):r.storageError?note(t('此设备无法访问本地存储。','Storage unavailable on this device.')):!buttons?note(t('登录后可记录。','Sign in to record snapshots.')):
          (samples.length>1?list([[t('首末记录净变化','First to latest'),signed(last.count-first.count)],[t('较上次记录','Since previous'),signed(last.count-samples.at(-2).count)]])+actual:'')+
          (last?.at===r.observedAt?note(t('本次数据已记录。','This snapshot is saved.')):go('snap','记下本次粉丝数','Save follower count'))+
          (samples.length?go('forget','清除本机记录','Clear saved counts')+list(rows):'')))
    }
    case 'medals': {
      const badges=awards(r,lang),groups=[...new Set(badges.map(m=>m.group))]
      const target=badges.find(m=>m.id===medal)
      return show('年报勋章墙','Recap badges',
        note(t('根据年报数据计算的原创勋章。点选勋章查看条件和进度，缺失值不会解锁。','Original recap badges. Pick a badge to view progress. Unknown values cannot unlock it.'))+
        (target?`<div class="picked">${target.icon}<div><b>${esc(target.name)}</b><p>${esc(target.description)}</p>${fmt(target.progress)} / ${fmt(target.goal)} · ${target.earned?t('已获得','Earned'):t('待解锁','Locked')}${target.partial?t(' · 部分数据',' · Partial'):''}</div></div>`:'')+
        groups.map(g=>heading(g)+`<div class="wall">${badges.filter(m=>m.group===g).map(m=>`<button data-action="explore" data-pane="medals" data-medal="${m.id}" class="${m.earned?'':'dim'}" aria-pressed="${medal===m.id}">${m.icon}<span>${esc(m.name)}</span></button>`).join('')}</div>`).join('')+
        go('official','GitHub 官方徽章','GitHub achievements'))
    }
    case 'official': {
      const level={default:t('基础','Base'),bronze:t('铜','Bronze'),silver:t('银','Silver'),gold:t('金','Gold')}
      const read=official?.available?heading(t('当前公开展示','Currently visible')+' · '+official.badges.length)+list(official.badges.map(v=>[v.name,level[v.level]||'—'])):
        (official||r.failed?.badges?note(t('暂时无法核实，可能已隐藏或页面不可用。','Could not verify. Achievements may be hidden or unavailable.')):'')+
        (r.live&&!r.pending?.includes('badges')?go('badges','读取我的公开徽章','Read visible achievements'):wait('badges'))
      return show('GitHub 官方徽章','GitHub achievements',note(t('仅在点击后匿名读取本人 GitHub 公开成就页面，不向页面发送登录令牌。徽章反映当前公开状态，无法确定获得年份。','On request we read your public GitHub achievements page without a login token. Badges reflect current visibility, not the year earned.'))+read+
        (r.sample?'':`<p><a href="https://github.com/${encodeURIComponent(r.user.login)}?tab=achievements" target="_blank" rel="noreferrer">${t('前往 GitHub 查看','View on GitHub')} ↗</a></p>`))
    }
    case 'insight': {
      const available=['available','downloadable','downloading'].includes(r.aiStatus)
      return show('给你的年度来信','A letter for you',
        `<div class="letter"><b>${esc(r.user.login)} · ${year}</b><p>${esc(reading(r,lang))}</p></div>`+
        note(t('由本地分类模型根据活动节奏选择文案，统计数据仅在此设备处理。','A local classifier selects text based on your activity. This analysis runs on this device.'))+
        (r.letters?.[lang]?heading(t('设备上的生成式 AI','On-device generative AI'))+paragraph(esc(r.letters[lang]))+note(t('生成内容仅供参考。','Generated text may contain mistakes.')):'')+
        (r.aiError?note(t('生成中断，请稍后重试。','Generation stopped. Try again later.')):'')+
        (available?note(t('可让浏览器内置模型另写一段。只传入数字摘要，不含用户名、仓库名或代码。','Your browser’s local model can write another note from numbers alone, without usernames, repository names or code.'))+
          (r.composing?note(t('正在准备本地模型并写信…','Preparing the local model and writing…')):r.aiStatus==='available'?go('ai','再写一段','Write another note'):go('ai','下载浏览器模型并写信','Download browser model and write')):
          r.aiStatus?note(t('此浏览器或语言暂不支持额外的设备端生成。','Further generation is unavailable in this browser or language.')):''))
    }
    default:return show('年报','Recap','')
  }
}
