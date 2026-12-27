export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`
const monthsEn = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const weekEn = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')
const day = (date,en) => en ? `${monthsEn[+date.slice(5,7)-1]} ${+date.slice(8)}` : `${+date.slice(5,7)} 月 ${+date.slice(8)} 日`
const dow = date => new Date(date).getUTCDay()
const fmt = n => n.toLocaleString('en-US')
const commits = n => `${fmt(n)} ${n===1?'commit':'commits'}`
const languageName = (name,en) => en && name==='其他' ? 'Other' : name
const week = [...'日一二三四五六']
const colors = ['#ffdb7b','#ffa4ae','#b89aff','#7fd9ff','#9de8d2','#999bdc']
const important = x => `<strong>${x}</strong>`
const maxAt = values => values.indexOf(Math.max(...values))
const percent = (a,b) => (a/b*100).toFixed(1).replace(/\.0$/,'') + '%'

function heatmap(report,en) {
  const {year,calendar} = report
  const start = Date.UTC(year,0,1)
  const offset = dow(start)
  const days = (Date.UTC(year+1,0,1) - start) / 86400000
  const sorted = Object.values(calendar).sort((a,b)=>a-b)
  const scale = sorted[Math.floor(sorted.length*.95)] || 1
  let cells = ''
  const detail = (date,n) => `${day(date,en)} · ${en?commits(n):n+' 次提交'}`
  const through = new Intl.DateTimeFormat('sv-SE',{timeZone:report.timeZone}).format(new Date())
  for (let i=-offset; i<days; i++) {
    if (i<0) { cells+='<i></i>'; continue }
    const date = new Date(start + i*86400000).toISOString().slice(0,10)
    if (date>through) { cells+='<i class="v0 future"></i>'; continue }
    const count = calendar[date] || 0
    const level = Math.min(4,Math.ceil(4*count/scale))
    cells += `<i class="cell v${level}" data-detail="${detail(date,count)}"></i>`
  }
  const first = year+'-01-01'
  return `<figure><div class="heat" tabindex="0" role="slider" aria-label="${en?'Daily commits. Use arrow keys to pick a date.':'每日提交次数，方向键可选日期'}" aria-valuemin="1" aria-valuemax="${Math.min(days,1+(Date.parse(through)-start)/86400000)}" aria-valuenow="1" aria-valuetext="${detail(first,calendar[first]||0)}">${cells}</div>
    <figcaption><span class="detail">${en?'Pick a day':'点选方格，查看当天提交'}</span><span class="legend">${en?'Less':'少'} ${[0,1,2,3,4].map(i=>`<i class="v${i}"></i>`).join('')} ${en?'More':'多'}</span></figcaption></figure>`
}

function bars(values, label, unit, title, en) {
  const peak = maxAt(values)
  const count = values.length
  return `<figure><div class="bars" style="--n:${count}">${values.map((v,i)=>{
    const text = en ? (count===7?weekEn[(i+1)%7]:label(i)+unit) + ' · ' + commits(v)
      : (count===7?'星期':'') + label(i) + unit + ' · ' + v + ' 次提交'
    return `<button data-detail="${text}" aria-label="${text}" class="bar ${i===peak?'peak':''}">
      <i style="--v:${v/values[peak]};--i:${i}"></i>
      <span>${count===24 && i%4 && i!==23 ? '' : label(i)}</span></button>`
  }).join('')}</div><figcaption><span class="detail">${title}</span></figcaption></figure>`
}

export function ranking(list, language=false, full=false, lang='zh') {
  const en = lang==='en'
  const expand = en ? `See all ${list.length} ${language?'languages':'projects'}`
    : `查看全部 ${list.length} ${language?'种分类':'个项目'}`
  return `<ol class="ranks ${full?'full':''}">${(full?list:list.slice(0,3)).map(({name,count,private:isPrivate},i)=>{
    const title = esc(language ? languageName(name,en) : name)
    return `<li style="--color:${colors[Math.min(i,5)]};--width:${count/list[0].count*100}%">
      <em>${String(i+1).padStart(2,'0')}</em>
      <span class="repo" title="${title}">${title}</span>${!language && isPrivate?`<small class="private-tag">${en?'Private':'私有'}</small>`:''}<b>${en?commits(count):fmt(count)+' 次'}</b>
    </li>`}).join('')}</ol>${!full && list.length>3 ? `<button class="link" data-action="list" data-kind="${language?'language':'project'}">${expand} ${icon('arrow')}</button>` : ''}`
}

function identity(report,en) {
  const {hours,streak,repos,totalCommits,repoCount} = report
  const night = hours.slice(22).concat(hours.slice(0,4)).reduce((s,v)=>s+v,0)
  const dawn = hours.slice(4,10).reduce((s,v)=>s+v,0)
  if (totalCommits<5) return en ? ['First Spark','One small square lit up your year.'] : ['初次点亮','这里有你写下的第一笔。下一次提交，会带你去哪里？']
  if (night >= totalCommits*.32) return en ? ['Night Owl',`You made ${commits(night)} between 10 pm and 4 am.`] : ['夜航员',`有 ${night} 次提交落在夜里。城市睡着了，你的光标还在闪。`]
  if (dawn >= totalCommits*.32) return en ? ['Early Bird',`You made ${commits(dawn)} between 4 am and 10 am.`] : ['晨光捕手',`清晨 4 点到 10 点，你已经写下 ${dawn} 次提交。`]
  if (streak.days >= 14) return en ? ['Pixel Artist',`For ${streak.days} days straight, you lit up one square at a time.`] : ['像素筑梦师',`连续 ${streak.days} 天，你把想法一点点拼成了作品。`]
  if (repos[0].count >= totalCommits*.6) return en ? ['World Builder',`One project drew ${percent(repos[0].count,totalCommits)} of your commits.`] : ['星球建筑师',`有 ${percent(repos[0].count,totalCommits)} 的提交，落在同一个项目里。`]
  return en ? ['Explorer',`You left your mark on ${fmt(repoCount)} projects.`] : ['代码旅行家',`从一个仓库到下一个，你在 ${repoCount} 个项目里留下了足迹。`]
}

export function chapters(r, demo, lang='zh') {
  const en = lang==='en'
  const {totalCommits:total,activeDays,calendar,months,hours,streak,busiest,latest,repos,languages,repoCount,user,year} = r
  const dates = Object.keys(calendar).sort()
  const weekdays = Array(7).fill(0)
  for (const date of dates) weekdays[(dow(date)+6)%7] += calendar[date]
  const bestDay = '一二三四五六日'[maxAt(weekdays)]
  const bestMonth = maxAt(months)
  const peakHour = maxAt(hours)
  const period = Number(latest.time.slice(0,2))
  const [title, description] = identity(r,en)
  const headline = (value,unit='') => `<h2 class="big">${value}${unit?`<small>${unit}</small>`:''}</h2>`
  const hourLabel = i=>String(i%24).padStart(2,'0')
  const busiestDay = day(busiest.date,en)
  const dominant = languages[0]
  const sprint = dates.filter(date => date>=streak.start && date<=streak.end)
    .reduce((sum,date)=>sum+calendar[date],0)
  const busyRatio = (busiest.count*activeDays/total).toFixed(1)
  const localDate = d => day(d,en)
  const weekday = i => en ? weekEn[(i+1)%7].slice(0,3) : '一二三四五六日'[i]
  const topLanguage = esc(languageName(dominant.name,en))
  const topProject = repos[0].count
  const latestProject = `<strong class="inline-name" ${latest.private?'style="max-width:calc(100% - 6em)"':''} title="${esc(latest.repo)}">${esc(latest.repo)}</strong>`
  const range = `${hourLabel(peakHour)}:00–${hourLabel(peakHour+1)}:00`
  const copy = en ? {
    calendar: activeDays>1 ? `From ${localDate(dates[0])} to ${localDate(dates.at(-1))},<br>you lit up ${important(activeDays+' days')} on the calendar.` : `On ${localDate(dates[0])}, you lit up the calendar.`,
    streak: streak.days>1 ? `From ${localDate(streak.start)} to ${localDate(streak.end)},<br>you made ${important(commits(sprint))} without missing a day.` : `Your first commit of the year was on ${localDate(streak.start)}.`,
    weekday: `Top day · ${weekEn[(maxAt(weekdays)+1)%7]} · ${commits(Math.max(...weekdays))}`,
    peak: `Remember ${weekEn[dow(busiest.date)]}, ${busiestDay}?`,
    busiest: busiest.count<total ? `${important(percent(busiest.count,total))} of your commits in just one day.${busyRatio>1?'<br>That’s '+important(busyRatio+'×')+' your average on active days.':''}` : 'Every commit this year landed on that day.',
    month: `Top month · ${monthsEn[bestMonth]} · ${commits(months[bestMonth])}`,
    late: `${localDate(latest.date)}. ${period<4?'The city was asleep.':period>=22?'The lights were going out.':'You hit Enter.'}`,
    repo: `Your latest commit went to<br>${latestProject}${latest.private?' <small class="private-tag">Private</small>':''}`,
    projects: `${r.privateRepoCount?important(r.privateRepoCount+' private')+' · ':''}Top project · ${important(commits(topProject))}`,
    language: dominant.name==='其他'?'The largest group had no primary language.':'By primary repo language, your top pick was',
    share: `${important(commits(dominant.count))} · ${important(percent(dominant.count,total))} of the total`,
  } : {
    calendar: activeDays>1 ? `从 ${localDate(dates[0])} 到 ${localDate(dates.at(-1))}，<br>你点亮了 ${important(activeDays+' 天')} 的提交日历。` : `${localDate(dates[0])}，你点亮了这一年的提交日历。`,
    streak: streak.days>1 ? `从 ${localDate(streak.start)} 到 ${localDate(streak.end)}，<br>你一天没落下，累计提交了 ${important(fmt(sprint)+' 次')}。` : `${localDate(streak.start)}，你留下了这一年的首次提交。`,
    weekday: '一周里，星期'+bestDay+'的提交最多，共 '+fmt(weekdays[maxAt(weekdays)])+' 次',
    peak: `还记得 ${busiestDay}，星期${week[dow(busiest.date)]}吗？`,
    busiest: `${busyRatio>1?'这一天的提交数是活跃日平均值的 '+important(busyRatio+' 倍')+'。':'这一天，你留下了全年的单日最高记录。'}<br>${busiest.count<total?'这一天占了全年提交的 '+important(percent(busiest.count,total))+'。':'这一年的提交，都留在了这一天。'}`,
    month: `${bestMonth+1} 月最活跃，共 ${fmt(months[bestMonth])} 次提交`,
    late: `${localDate(latest.date)}，${period<4?'城市已经睡了。':period>=22?'窗外的灯，一盏盏熄了。':'你在这一刻按下了回车。'}`,
    repo: `你在${latest.private?'私有项目':''} ${latestProject}<br>留下了这一年最晚的一次提交。`,
    projects: r.privateRepoCount ? `含 ${important(r.privateRepoCount+' 个')}私有项目，榜首提交 ${important(fmt(topProject)+' 次')}。` : `排名第一的仓库收到了 ${important(fmt(topProject)+' 次')}提交。`,
    language: dominant.name==='其他'?'未标明主语言的仓库归入':'按仓库主语言统计，提交最多的是',
    share: `共 ${important(fmt(dominant.count)+' 次')}，占本次统计的 ${important(percent(dominant.count,total))}。`,
  }
  const unit = (n,s) => s + (n===1?'':'s')
  return [
    [en?'Your footprint':'年度足迹','dusk',`
      <p class="hello">${en?'Hello,&nbsp;':'你好，'}<span>@${esc(user.login)}</span></p>
      ${headline(fmt(total),en?unit(total,'commit'):'次提交')}
      <p>${copy.calendar}</p>${heatmap(r,en)}`],
    [en?'Longest streak':'最长连续记录','dusk',`
      <p>${en?(streak.days>1?'You kept showing up, day after day.':'Every streak starts with one day.'):streak.days>1?'有一段日子，你每天都在这里。':'每次亮起，都是一次新的开始。'}</p>
      ${headline(streak.days,en?unit(streak.days,'day'):'天')}
      <p>${copy.streak}</p>
      ${bars(weekdays,weekday,'',copy.weekday,en)}`],
    [en?'Busiest day':'最忙的一天','dusk',`
      <p>${copy.peak}</p>
      ${headline(fmt(busiest.count),en?unit(busiest.count,'commit'):'次提交')}
      <p>${copy.busiest}</p>
      ${bars(months,i=>en?monthsEn[i]:i+1,en?'':' 月',copy.month,en)}`],
    [en?'Latest commit':'最晚的一次提交','night',`
      <p>${copy.late}</p>
      ${headline(latest.time)}
      <p>${copy.repo}</p>
      ${bars(hours,hourLabel,en?':00':' 时',en?'Peak hour · '+range:'你最常在 '+range+' 之间提交',en)}`],
    [en?'Top projects':'常驻项目','night',`
      <p>${en?'This year, you contributed to':'这一年，你把想法写进了'}</p>
      ${headline(repoCount,en?unit(repoCount,'project'):'个项目')}
      <p>${copy.projects}</p>
      ${ranking(repos,false,false,lang)}`],
    [en?'Top languages':'代码的颜色','night',`
      <p>${copy.language}</p>
      <h2 class="big lang" title="${topLanguage}">${topLanguage}</h2>
      <p>${copy.share}</p>
      ${ranking(languages,true,false,lang)}`],
    [en?'Yearly badge':'年度称号','dawn',`
      <p class="hello"><span>@${esc(user.login)}</span>${en?', your '+year+' title':'，'+year+' 年的你是'}</p>
      <h2 class="big badge-title">${title}</h2>
      <p>${description}<br>${en?'Here’s to another year of building what you love.':'下一年，愿你继续写自己喜欢的故事。'}</p>
      <div class="start"><button class="primary" data-action="save">${icon('save')}${en?'Save poster':'保存年报海报'}</button>
      <button class="ghost" data-action="${demo?'mine':'again'}">${en?(demo?'My turn':'Replay'):demo?'生成我的':'再看一次'}</button></div>`],
  ]
}
