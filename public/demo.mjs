// Synthetic activity. The same commits feed every chart and highlight.
const projects = [
  ['aurora', 'TypeScript'], ['moonkit', 'Rust'], ['stargazer', 'Python'],
  ['lofi', 'Vue'], ['pixel-cat', 'JavaScript'], ['orbit', 'Go'],
  ['startrail', 'TypeScript'], ['moonbeam', 'Python'], ['daybreak', 'TypeScript'],
  ['cassette', 'Swift'], ['lantern', 'Rust'], ['chime', 'JavaScript'],
  ['cloudwalk', 'Go'], ['nocturne', 'Vue'], ['aura', 'Python'], ['solstice', 'Swift'],
]
const privateProjects = [
  ['afterglow', 'TypeScript'], ['lighthouse', 'Python'], ['harbor', 'Rust'], ['sundial', 'Go'],
]

function generator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function simulate(year, timeZone, mode) {
  const user = { login: 'luna', name: 'Luna', avatarUrl: '' }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date())
  // Independent streams keep every public commit unchanged in the full report.
  const random = generator(year)
  const extra = generator(year + 10000)
  const makeRepos = (list, isPrivate) => list.map(([name, language]) => ({
    name: user.login + '/' + name, language, private: isPrivate, count: 0,
  }))
  const repos = makeRepos(projects, false)
  const hidden = makeRepos(privateProjects, true)
  const months = Array(12).fill(0)
  const hours = Array(24).fill(0)
  const calendar = {}
  const dayStats = {}, activeByRepo = new Map()
  let totalCommits = 0, run = 0, start = null
  let streak = { days: 0, start: null, end: null }
  let busiest = null, latest = null, latestMinute = -1

  for (let day = Date.UTC(year, 0, 1); day < Date.UTC(year + 1, 0, 1); day += 86400000) {
    const date = new Date(day).toISOString().slice(0, 10)
    if (date > today) break
    const md = date.slice(5)
    const sprint = md >= '10-01' && md <= '10-21'
    const rest = md === '09-30' || md === '10-22'
    const publicDay = !rest && (sprint || md === '01-01' || md === '06-21' || random() <= 0.59)
    const privateDay = mode === 'full' && !rest && (sprint || md === '01-01' || md === '09-23' || extra() < 0.54)
    if (!publicDay && !privateDay) {
      run = 0
      continue
    }
    if (!run) start = date
    if (++run > streak.days) streak = { days: run, start, end: date }
    const publicCount = !publicDay ? 0 : md === '10-16' ? 46 : 3 + Math.floor(random() * 8)
    const count = publicCount + (privateDay ? 1 + Math.floor(extra() * 8) : 0)
    calendar[date] = count
    months[Number(md.slice(0, 2)) - 1] += count
    totalCommits += count
    if (!busiest || count > busiest.count) busiest = { date, count }

    const stats = dayStats[date] = {first:'24:00',last:'00:00',projects:new Set(),night:0}
    for (let i = 0; i < count; i++) {
      const isPrivate = i >= publicCount
      const pick = isPrivate ? extra : random
      const pool = isPrivate ? hidden : repos
      const night = isPrivate ? md === '09-23' && i === publicCount : md === '06-21' && i === 0
      const repo = pool[night ? 0 : Math.floor(pick() ** (isPrivate ? 5 : 2.7) * pool.length)]
      repo.count++
      // Minutes since midnight on a 04:00–27:59 clock. Keep the true calendar date.
      const minute = night ? 27 * 60 + (isPrivate ? 48 : 27)
        : Math.floor(((pick() < 0.66 ? 15 : 7) + 6 * (pick() + pick())) * 60)
      hours[Math.floor(minute / 60) % 24]++
      const time=new Date(minute*60000).toISOString().slice(11,16)
      if(time<stats.first) stats.first=time
      if(time>stats.last) stats.last=time
      if(time<'04:00') stats.night++
      stats.projects.add(repo.name)
      if(!activeByRepo.has(repo.name)) activeByRepo.set(repo.name,new Set())
      activeByRepo.get(repo.name).add(date)
      if (minute > latestMinute) {
        latestMinute = minute
        latest = { date, time: new Date(minute * 60000).toISOString().slice(11, 16), repo: repo.name, private: repo.private }
      }
    }
  }

  for (const stats of Object.values(dayStats)) stats.projects=stats.projects.size
  const activity=[...activeByRepo].map(([name,dates])=>{
    const all=[...dates]
    let gap=0,resumed=null
    all.slice(1).forEach((d,i)=>{
      const interval=(Date.parse(d)-Date.parse(all[i]))/86400000-1
      if(interval>gap){gap=interval;resumed=d}
    })
    return {name,first:all[0],last:all.at(-1),days:all.length,gap,resumed}
  })
  const descending = (a, b) => b.count - a.count
  const active = repos.concat(hidden).filter(repo => repo.count).sort(descending)
  const totals = new Map()
  for (const { language, count } of active) totals.set(language, (totals.get(language) || 0) + count)
  const languages = Array.from(totals, ([name, count]) => ({ name, count })).sort(descending)
  return {
    dayStats,activity,year, timeZone, mode, user, totalCommits, activeDays: Object.keys(calendar).length,
    privateRepoCount: active.filter(repo => repo.private).length,
    streak, busiest, latest, repoCount: active.length, repos: active, languages,
    months, hours, calendar, partial: false, warnings: [],
  }
}

export function exampleReport(year,timeZone,mode='public') {
  const r=simulate(year,timeZone,mode)
  const visible=mode==='full'?simulate(year,timeZone,'public'):r
  const start=Math.max(2008,year-7), joined=start+'-01-01'
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone}).format(new Date())
  const asOf=today.slice(0,4)===String(year)?today:year+'-12-31'
  Object.assign(r.user,{joined,followers:686,following:123,public_repos:52})
  const years=Array.from({length:year-start+1},(_,i)=>{
    const y=start+i
    const language=['Java','Java','JavaScript','Vue','Rust','Python','TypeScript','TypeScript'][i]
    const last=y===year
    const commits=last?visible.totalCommits:[86,221,313,475,630,871,934][i]
    return {year:y,from:y+'-01-01',to:last?asOf:y+'-12-31',commits,days:last?visible.activeDays:34+i*27,
      streak:last?visible.streak.days:5+i*2,peak:last?visible.busiest.count:14+i*4,projects:last?visible.repoCount:3+i*2,
      created:3+i,issues:9+4*i,prs:7+i*7,reviews:6+12*i,merged:3+6*i,external:0,partial:false,
      language:last?visible.languages[0].name:language,languages:last?visible.languages:[{name:language,count:commits}]}
  })
  const previous=years.length>1?{...years.at(-2)}:null
  if(previous && asOf.slice(5)!=='12-31'){
    const frac=((Date.parse(asOf)-Date.UTC(year,0,1))/86400000+1)/365
    for (const key of ['commits','days','created','prs','issues','reviews','merged']) previous[key]=Math.round(previous[key]*frac)
    previous.to=(year-1)+asOf.slice(4)
  }
  const milestones=[{kind:'joined',date:joined},{kind:'firstCommit',date:joined},{kind:'firstProject',date:joined},
    {kind:'firstPR',date:start+'-05-20'},{kind:'firstMerge',date:start+'-05-27'}].filter(e=>e.date<=asOf)
  let acc=0
  for(const row of years) {
    if(acc<1000 && acc+row.commits>=1000) milestones.push({kind:'commits1000',date:row.to})
    acc+=row.commits
  }
  r.history={login:'luna',joined,years,year,timeZone,asOf,previous,milestones,partial:false,
    projectsCount:visible.repoCount+(year-start)*3,externalCount:0,
    projects:visible.repos.map(({name,count},i)=>({name,count:i?count:count+420,first:i?year:start,last:year,years:i?1:years.length}))}
  const top=[['luna/aurora',1843,126,368,8],['luna/moonkit',745,89,172,5],['luna/pixel-cat',360,45,360,2]]
    .map(([name,stars,forks,starsThisYear,releases])=>({name,stars,forks,starsThisYear,releases,language:'TypeScript'}))
  const other=[{name:'orbit-labs/comet',stars:30284,license:'MIT'},{name:'starcity/prism',stars:13685,license:'Apache-2.0'},{name:'rooftop/lofi',stars:4318,license:'ISC'}]
  const collabs=['mira','nova','cedar','pixel','kai','rio'].map((login,i)=>({login,count:25-4*i}))
  const row=years.at(-1)
  r.impact={login:'luna',year,user:{login:'luna',followers:686,following:123},partial:false,
    owned:{count:42,newCount:row.created,stars:3276,starsThisYear:987,forks:324,releases:23,starredCount:25,firstStarCount:7,
      featured:top[0],rising:top[2],top,contributedCount:6,milestones:{10:10,100:3,1000:1}},
    starred:{count:86,top:other},external:{count:9,top:other,openSourceCount:7,openSourceTop:other,mostStarredOpenSource:other[0],organizationCount:3,organizations:other.map(({name},i)=>({login:name.split('/')[0],count:4-i})),mostStarred:other[0]},
    collaboration:{people:26,newPeople:17,returningPeople:9,reviewedAuthors:12,top:collabs,prs:row.prs,merged:Math.max(1,row.merged-1),reviewed:row.reviews,receivedReviews:32}}
  r.lines={login:'luna',additions:23106,deletions:9628,commits:visible.totalCommits,projects:visible.repoCount,partial:false,
    top:visible.repos.slice(0,3).map(({name,count},i)=>({name,additions:8145-i*2020,deletions:3510-i*710,commits:count}))}
  r.official={available:true,badges:[{name:'Pull Shark',level:'silver'},{name:'Starstruck',level:'gold'},{name:'Pair Extraordinaire',level:'default'}]}
  r.sample=true
  return r
}
