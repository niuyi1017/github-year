// All artwork is local. The DOM and the PNG exporter share the same pixel paths.
const ink = '#101238'
const light = '#fff7d5'
const gold = '#ffdb70'
const coral = '#ff928b'
const mint = '#78e8c5'
const lilac = '#caabff'
const sky = '#7bd9ff'
const rose = '#ff98d4'
const tint = [gold,coral,mint,lilac,sky,rose]

function illustration(size, layers) {
  const paths = layers.map(([fill,d])=>`<path fill="${fill}" d="${d}"/>`).join('')
  const icon = `<svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${paths}</svg>`
  return {icon,layers,size}
}

export function paintIcon(ctx, {size,layers}, left, top, scale) {
  ctx.save()
  ctx.translate(left,top)
  ctx.scale(scale,scale)
  for (const [fill,d] of layers) {
    ctx.fillStyle=fill
    ctx.fill(new Path2D(d))
  }
  ctx.restore()
}

// Twelve-pixel emblems, inset in a bevelled 20 × 20 medal.
const marks = {
  spark:'M9 4h2v3h2v2h3v2h-3v2h-2v3H9v-3H7v-2H4V9h3V7h2z',
  heart:'M5 5h4v2h2V5h4v1h1v5h-2v2h-2v2h-1v1H9v-1H8v-2H6v-2H4V6h1z',
  gem:'M6 5h8v2h2v3h-2v2h-2v2h-1v2H9v-2H8v-2H6v-2H4V7h2z',
  bolt:'M10 4h4v2h-2v2h3v2h-2v2h-2v2H9v2H6v-2h2v-3H5V9h2V7h2V5h1z',
  launch:'M9 6h2V5h2V4h3v4h-1v2h-2v2h-1v2h-2v2H8v-4H4v-2h2V8h3zM4 13h3v2H6v1H4zM12 7v2h2V7z',
  peak:'M9 4h2v2h1v2h1v2h1v2h1v2h1v1H4v-1h1v-2h1v-2h1V8h1V6h1zM9 8v2H8v2h2v-1h2v-1h-1V8z',
  crown:'M4 6h2v2h2V6h1V4h2v2h1v2h2V6h2v6H4zM5 13h10v2H5z',
  fire:'M9 4h2v2h2v3h1V8h1v2h1v3h-2v2H6v-2H4v-3h1V8h1v2h1V7h2zM9 11v3h2v-2h-1v-1z',
  star:'M9 4h2v2h1v2h4v2h-2v2h-1v1h1v3h-2v-1h-1v-1H9v1H8v1H6v-3h1v-1H6v-2H4V8h4V6h1z',
  dawn:'M9 4h2v2H9zM4 6h2v2H4zM14 6h2v2h-2zM4 11h2V9h2V8h4v1h2v2h2v2H4zM7 14h6v2H7z',
  moon:'M8 4h4v2H9v2H8v3h2v1h4v-2h2v3h-2v2H7v-1H5v-2H4V8h1V6h3zM13 5h2v2h-2z',
  cup:'M5 8h10v1h1v4h-4v1H6v-1H5zM13 10v2h2v-2zM6 4h2v3H6zM10 4h2v3h-2zM4 15h10v1H4z',
  clock:'M7 4h6v1h2v2h1v6h-1v2h-2v1H7v-1H5v-2H4V7h1V5h2zM7 6v1H6v6h1v1h6v-1h1V7h-1V6zM9 7h2v3h2v2H9z',
  flag:'M5 4h2v1h8v5H7v6H5z',
  cycle:'M7 4h6v2h1V5h2v5h-5V8h2V7H7v1H5V6h2zM4 10h5v2H7v1h6v-1h2v2h-2v2H7v-2H6v1H4z',
  bloom:'M8 4h4v3h2v1h2v4h-3v2h-1v2H8v-3H6v-1H4V8h3V6h1zM9 9v2h2V9z',
  book:'M4 5h4v1h1v9H8v-1H4zM16 5h-4v1h-1v9h1v-1h4z',
  folder:'M4 5h5v2h7v2H4zM4 10h12v4h-1v1H5v-1H4z',
  leaf:'M4 6h3v1h1v1h1v3H6v-1H5V9H4zM10 8h1V6h2V5h3v4h-1v1h-1v1h-3v5H9v-5h1z',
  code:'M7 6h2v2H7v1H6v2h1v1h2v2H7v-1H6v-1H4V8h2V7h1zM13 6h-2v2h2v1h1v2h-1v1h-2v2h2v-1h1v-1h2V8h-2V7h-1z',
  bars:'M4 10h3v5H4zM8 7h3v8H8zM12 4h3v11h-3z',
  map:'M4 5h3v9H4zM8 6h4v9H8zM13 5h3v9h-3z',
  branch:'M4 4h4v4H7v2h3v-2h2V5h4v4h-3v2h-1v1H7v1h1v3H4v-3h1V8H4z',
  check:'M4 9h2v1h1v1h2V9h2V7h2V5h3v3h-2v2h-2v2h-2v2H9v1H7v-1H6v-1H4z',
  chat:'M4 5h12v8H9v1H8v1H6v-2H4zM6 8v2h2V8zM9 8v2h2V8zM12 8v2h2V8z',
  team:'M5 5h4v4H5zM11 5h4v4h-4zM4 11h1v-1h4v5H4zM11 10h4v1h1v4h-5z',
  lens:'M6 4h6v2h1v6h1v1h2v3h-3v-2h-2v-1H6v-1H4V6h2zM7 6v1H6v3h1v1h3v-1h1V7h-1V6z',
  gift:'M4 8h5v3H4zM11 8h5v3h-5zM5 12h4v4H5zM11 12h4v4h-4zM5 4h3v1h1v1h2V5h1V4h3v3H5z',
  globe:'M7 4h6v1h2v2h1v6h-1v2h-2v1H7v-1H5v-2H4V7h1V5h2zM7 6v3H6v2h1v3h2v-3h2V9H9V6zM12 6v3h2V7h-1V6zM12 11v3h1v-1h1v-2z',
  tower:'M8 4h4v2H8zM6 7h8v2H6zM8 10h4v2h1v2h2v2H5v-2h2v-2h1zM4 4h2v2H4zM14 4h2v2h-2z',
  ribbon:'M7 4h6v2h1v4h-2v2H8v-2H6V6h1zM9 6v3h2V6zM6 11h1v2h2v3H7v-1H5v-2h1zM14 11h-1v2h-2v3h2v-1h2v-2h-1z',
  planet:'M7 5h6v1h1v2h-2v1H9v1H6v1H4V8h1V6h2zM4 13h3v-1h3v-1h3v-1h3v2h-1v2h-2v1H7v-1H4z',
}

function medal(symbol,color,rank) {
  const pins = Array.from({length:rank},(_,i)=>`M${11-2*rank+4*i} 17h2v2h-2z`).join('')
  return illustration(20,[
    [ink,'M5 0h10v1h2v2h2v2h1v10h-1v2h-2v2h-2v1H5v-1H3v-2H1v-2H0V5h1V3h2V1h2z'],
    [color,'M5 1h10v1h2v2h1v1h1v10h-1v1h-1v2h-2v1H5v-1H3v-2H2v-1H1V5h1V4h1V2h2z'],
    [light,'M5 1h8v1H5v1H3V2h2zM2 4h1v2H2v3H1V5h1z'],
    ['#1b144475','M1 12h2v2h2v2h10v-2h2v-2h2v3h-1v1h-1v2h-2v1H5v-1H3v-2H2v-1H1z'],
    ['#251f5e','M6 3h8v1h2v2h1v8h-1v2h-2v1H6v-1H4v-2H3V6h1V4h2z'],
    [color,marks[symbol]],
    [light,pins]
  ])
}

const groups = {
  commit:['提交里程碑','Commit milestones'], rhythm:['时间与节奏','Rhythm'],
  project:['项目与语言','Projects'], community:['协作与贡献','Community'],
  impact:['作品影响力','Reach'], history:['开发者生涯','Career']
}

// Stable IDs keep translations, filters and poster choices in sync.
const catalog = {
  commit:[
    ['first','spark','commits',1,'点亮一格','First Spark','完成本年首次提交','Make your first commit this year'],
    ['ten','heart','commits',10,'十次心跳','Ten Beats','本年提交 10 次','Make 10 commits this year'],
    ['hundred','gem','commits',100,'百次打磨','Polished Gem','本年提交 100 次','Make 100 commits this year'],
    ['five-hundred','bolt','commits',500,'电光石火','Lightning','本年提交 500 次','Make 500 commits this year'],
    ['thousand','launch','commits',1000,'千次升空','Liftoff','本年提交 1,000 次','Make 1,000 commits this year'],
    ['two-thousand','crown','commits',2000,'双千王冠','Overdrive','本年提交 2,000 次','Make 2,000 commits this year'],
    ['burst','fire','peak',5,'火花四溅','Flare','一天内提交 5 次','Make 5 commits in one day'],
    ['peak','peak','peak',20,'当日登顶','On Top','一天内提交 20 次','Make 20 commits in one day'],
    ['supernova','star','peak',50,'超新星','Supernova','一天内提交 50 次','Make 50 commits in one day']
  ],
  rhythm:[
    ['sunrise','dawn','morning',1,'日出之前','Daybreak','清晨 4 点到 8 点前提交过代码','Commit between 4 am and 8 am'],
    ['moonlight','moon','night',1,'月光来信','Moonlight','零点到凌晨 4 点前提交过代码','Commit between midnight and 4 am'],
    ['weekend','cup','weekends',5,'周末咖啡','Weekend Brew','在 5 个周末日留下提交','Commit on 5 Saturdays or Sundays'],
    ['hours','clock','hours',12,'环游时钟','Clock Tour','在 12 个不同的整点时段有提交','Commit in 12 different hours of the day'],
    ['three-days','flag','streak',3,'连续启程','On a Roll','连续 3 天有提交','Commit on 3 consecutive days'],
    ['seven-days','cycle','streak',7,'七日循环','Full Week','连续 7 天有提交','Commit on 7 consecutive days'],
    ['thirty-days','bloom','streak',30,'三十日花开','In Bloom','连续 30 天有提交','Commit on 30 consecutive days'],
    ['hundred-days','book','days',100,'百日手记','Field Notes','本年有 100 个提交日','Commit on 100 days this year'],
    ['two-hundred-days','tower','days',200,'守望灯塔','Beacon','本年有 200 个提交日','Commit on 200 days this year'],
    ['seasons','leaf','quarters',4,'四季有光','Four Seasons','本年每个季度都有提交','Commit in all four quarters'],
    ['twelve-months','planet','months',12,'月月相见','In Orbit','本年每个月都有提交','Commit in all 12 months']
  ],
  project:[
    ['project','folder','projects',1,'打开目录','Open Folder','本年向 1 个项目提交过代码','Commit to a project this year'],
    ['five-projects','map','projects',5,'旅途地图','Road Map','本年向 5 个项目提交过代码','Commit to 5 projects this year'],
    ['twenty-projects','globe','projects',20,'漫游世界','Wayfarer','本年向 20 个项目提交过代码','Commit to 20 projects this year'],
    ['deep','gem','depth',100,'精雕细琢','Craftsperson','本年在同一个项目提交 100 次','Make 100 commits to one project this year'],
    ['three-languages','code','languages',3,'多语玩家','Polyglot','参与项目覆盖 3 种仓库主语言','Contribute across 3 primary languages'],
    ['six-languages','bars','languages',6,'六色画板','Full Palette','参与项目覆盖 6 种仓库主语言','Contribute across 6 primary languages'],
    ['created','leaf','created',1,'播下种子','First Seed','本年创建 1 个公开仓库','Create a public repository this year']
  ],
  community:[
    ['pr','branch','prs',1,'提出改变','Proposal','本年发起 1 个公开 PR','Open a public PR this year'],
    ['ten-prs','launch','prs',10,'十封提案','Ten Patches','本年发起 10 个公开 PR','Open 10 public PRs this year'],
    ['merged','check','merged',1,'顺利合流','Merged','本年有 1 个公开 PR 合并','Have a public PR merged this year'],
    ['issue','chat','issues',1,'开启讨论','Speak Up','本年发起 1 个公开议题','Open a public issue this year'],
    ['review','lens','reviews',1,'第二双眼','Second Look','本年参与 1 次公开代码评审','Review code in public this year'],
    ['ten-reviews','book','reviews',10,'细节侦探','Inspector','本年参与 10 次公开代码评审','Make 10 public reviews this year'],
    ['team','team','people',3,'三人同行','Together','本年与 3 位开发者协作','Work with 3 developers this year'],
    ['external','globe','external',1,'走出家门','Outreach','本年参与 1 个外部公开项目','Contribute to an external public project this year']
  ],
  impact:[
    ['star','star','stars',1,'第一束光','Starlight','自有公开项目当前合计获得 1 星','Your public projects have 1 star in total'],
    ['star-cluster','spark','stars',100,'星团相聚','Star Cluster','自有公开项目当前合计获得 100 星','Your public projects have 100 stars in total'],
    ['meteor','bolt','yearStars',10,'流星雨','Meteor Shower','本年自有公开项目收到 10 星','Receive 10 stars this year on your public projects'],
    ['fork','branch','forks',1,'新的分支','Forked','自有公开项目当前合计有 1 个 Fork','Your public projects have 1 fork in total'],
    ['release','gift','releases',1,'版本礼盒','Gift Box','本年发布 1 个公开版本','Publish a public release this year'],
    ['followers','tower','followers',10,'同频信号','On Air','当前拥有 10 位关注者','Reach 10 followers'],
    ['favorites','heart','starred',10,'收藏星图','Star Map','本年标星 10 个公开项目','Star 10 public projects this year']
  ],
  history:[
    ['two-years','flag','years',2,'故地重游','Return Trip','有公开提交的年份达到 2 个','Record public commits in 2 years'],
    ['five-years','ribbon','years',5,'五年旅程','Five Years','有公开提交的年份达到 5 个','Record public commits in 5 years'],
    ['ten-years','crown','years',10,'十年一剑','Decade','有公开提交的年份达到 10 个','Record public commits in 10 years'],
    ['career-thousand','peak','careerCommits',1000,'千页故事','1K Pages','历年累计 1,000 次公开提交','Reach 1,000 public commits across years'],
    ['career-ten-thousand','planet','careerCommits',10000,'万次远航','Deep Space','历年累计 10,000 次公开提交','Reach 10,000 public commits across years'],
    ['career-days','cycle','careerDays',365,'积日成年','Year of Days','历年累计 365 个公开提交日','Reach 365 public commit days across years'],
    ['career-streak','fire','careerStreak',60,'长明之火','Eternal Flame','任一年内连续 60 天有公开提交','Record a 60-day public commit streak in one year'],
    ['career-prs','branch','careerPRs',100,'百川汇流','Confluence','历年累计发起 100 个公开 PR','Open 100 public PRs across years']
  ]
}

const available = n => Number.isSafeInteger(n) && n>=0
const number = (...values) => values.find(available) ?? null
const sum = list => list.reduce((a,b)=>a+b,0)
const count = list => list.filter(n=>n>0).length

// History is public and independent of this year's optional private selection.
// An account switch or a report for a past year must never mix in other rows.
export function publicYears(report) {
  const history = report.history
  if (!Array.isArray(history?.years) || (history.login && history.login.toLowerCase() !== report.user?.login?.toLowerCase())) return []
  const rows = new Map()
  for (const row of history.years) {
    if (Number.isInteger(row?.year) && row.year>=2008 && row.year<=report.year) rows.set(row.year,row)
  }
  return [...rows.values()].sort((a,b)=>a.year-b.year)
}

function facts(report) {
  const years = publicYears(report)
  const thisYear = years.find(row=>row.year===report.year)
  const impact = report.impact && (!report.impact.year || report.impact.year===report.year) &&
    (!report.impact.login || report.impact.login.toLowerCase()===report.user?.login?.toLowerCase()) ? report.impact : {}
  const team = impact.collaboration || {}
  const owned = impact.owned || {}
  const hours = report.hours?.length===24 && report.hours.every(available) ? report.hours : null
  const months = report.months?.length===12 && report.months.every(available) ? report.months : null
  const dates = report.calendar && Object.keys(report.calendar).filter(d=>report.calendar[d]>0)
  const languages = report.languages?.filter(l=>l.count>0 && l.name && !['其他','Other'].includes(l.name))
  const gaps = years.some((row,i)=>row.year!==years[0].year+i)
  const totals = (key,combine=sum) => {
    const known = years.map(row=>row[key]).filter(available)
    return !gaps && known.length && known.length===years.length ? combine(known) : null
  }
  const commits = number(report.totalCommits,thisYear?.commits)
  return {
    commits, days:number(report.activeDays,dates?.length,thisYear?.days),
    peak:number(report.busiest?.count,commits===0?0:null,thisYear?.peak),
    streak:number(report.streak?.days,thisYear?.streak),
    projects:number(report.repoCount,thisYear?.projects),
    depth:number(report.repos?.[0]?.count,commits===0?0:null),
    languages:languages ? new Set(languages.map(l=>l.name)).size : null,
    weekends:dates ? dates.filter(d=>[0,6].includes(new Date(d).getUTCDay())).length : null,
    hours:hours && count(hours), morning:hours && sum(hours.slice(4,8)), night:hours && sum(hours.slice(0,4)),
    dawn:hours && sum(hours.slice(4,10)), late:hours && sum([...hours.slice(22),...hours.slice(0,4)]),
    months:months && count(months),
    quarters:months && [0,3,6,9].filter(i=>months.slice(i,i+3).some(n=>n>0)).length,
    created:number(owned.newCount,thisYear?.created), issues:number(team.issues,thisYear?.issues),
    prs:number(team.prs,thisYear?.prs), merged:number(thisYear?.merged),
    reviews:number(team.reviewed,thisYear?.reviews), people:number(team.people),
    external:number(impact.external?.count,thisYear?.external),
    stars:number(impact.stars,owned.stars), forks:number(impact.forks,owned.forks),
    yearStars:number(impact.yearStars,owned.starsThisYear), releases:number(impact.releases,owned.releases),
    followers:number(impact.followers,impact.user?.followers,report.user?.followers), starred:number(impact.starred?.count),
    years:totals('commits',count), careerCommits:totals('commits'), careerDays:totals('days'),
    careerStreak:totals('streak',v=>Math.max(...v)), careerPRs:totals('prs'),
    historyPartial:Boolean(gaps || report.history?.partial || years.some(row=>row.partial)),
  }
}

const badges = Object.entries(catalog).flatMap(([category,items],i)=>items.map((item,j)=>{
  const [id,symbol,metric,goal,zh,en,description,english] = item
  const color = tint[(i+j)%tint.length]
  const art = medal(symbol,color,1+Math.floor(j/3))
  return {id,category,metric,goal,symbol,color,zh,en,description,english,...art}
}))

export function awards(report,lang='zh') {
  const values = facts(report)
  const en = lang==='en'
  return badges.map(({zh,en:name,description,english,...item})=>{
    const {category,metric,goal} = item
    const progress = values[metric]
    const partial = category==='history' ? values.historyPartial :
      category==='community' || category==='impact' ? Boolean(report.impact?.partial || values.historyPartial) : Boolean(report.partial)
    return {...item,name:en?name:zh,description:en?english:description,group:groups[category][en?1:0],
      earned:progress!==null && progress>=goal,progress,partial}
  })
}

// A black kitten in a scarf. Each role has a different hat or tool.
const gear = {
  sprout:'M15 7h2v5h-2zM12 3h3v2h1v3h-3V7h-2V5h-1V3zM17 4h2V2h4v3h-2v2h-4z',
  night:'M11 6h10v1h3v2h2v3h2v9h-4v-9h-1V9H9v3H8v9H4v-9h2V9h2V7h3z',
  sun:'M14 1h4v2h-4zM7 3h3v2H7zM22 3h3v2h-3zM12 6h2V4h4v2h2v3h-8zM8 10h16v2H8z',
  builder:'M14 3h4v4h2V5h2v1h2v2h1v3h2v2H5v-2h2V8h1V6h2V5h2v2h2z',
  crown:'M10 2h2v2h2V3h1V1h2v2h1v1h2V2h2v7H10zM10 10h12v1H10z',
  artist:'M10 5h2V4h4V2h2v2h4v1h3v2h2v3H8V7h2zM11 10h11v2H11z',
  review:'M6 13h8v2h4v-2h8v7h-8v-3h-4v3H6zM8 15v3h4v-3zM20 15v3h4v-3z',
  captain:'M11 3h10v1h3v4h-2v2H10V8H8V4h3zM12 11h14v2H12z',
  social:'M16 7h1V4h-1V2h-1V1h-3v1h-1v2h1v1h2v3h-2v2h-1v2h10v-2h-1V8h-4zM18 2h3v1h1v2h-1v1h-2V5h-1z',
  mapper:'M12 5h8v1h2v3h2v1h4v2H4v-2h4V9h2V6h2zM11 3h2v2h-2z',
  courier:'M12 5h8v1h3v2h1v2h5v2H8V8h1V6h3zM26 16h3v3h-3zM24 20h3v1h-3z',
  starter:'M11 4h3v1h1v1h2V5h1V4h3v1h1v3h-2v2h-2v1h-4v-1h-2V8h-2V5h1z',
}

function cat(role,color) {
  return illustration(32,[
    ['#393769','M5 5h4v1h2v2h2v1h6V8h2V6h2V5h4v8h1v8h-2v2h-2v2h-2v5H10v-5H8v-2H6v-2H4v-8h1z'],
    ['#090a28','M6 6h2v1h2v2h2v1h8V9h2V7h2V6h2v8h1v6h-2v2h-2v2h-2v5H11v-5H9v-2H7v-2H5v-6h1z'],
    [coral,'M7 8h1v1h1v1h1v1h-1v1H7zM25 8h-1v1h-1v1h-1v1h1v1h2zM15 19h2v1h-2z'],
    [gold,'M9 15h3v4H9zM20 15h3v4h-3z'],
    [light,'M9 15h1v1H9zM20 15h1v1h-1zM14 21h2v1h-2zM17 21h2v1h-2z'],
    ['#bd6077','M8 20h3v1H8zM21 20h3v1h-3z'],
    [color,'M9 24h14v3H9zM21 26h4v1h2v2h-6zM12 28h8v2h-8z'],
    [light,'M10 24h5v1h-5zM17 25h2v2h-2z'],
    [color,gear[role]],
    [light,'M2 9h1v3H2zM1 10h3v1H1zM29 22h1v3h-1zM28 23h3v1h-3z']
  ])
}

export function identity(report,lang='zh') {
  const v=facts(report)
  const en=lang==='en'
  const title=(id,color,zh,english,description,translation)=>({
    id,color,title:en?english:zh,description:en?translation:description,...cat(id,color)
  })
  if (v.reviews>=5 && v.commits!==null && v.reviews>v.commits/2)
    return title('review',sky,'细节侦探','Code Detective',`你参与了 ${v.reviews} 次公开评审。有人读过的代码，多了一份安心。`,`You gave public code a second look in ${v.reviews} reviews.`)
  if (v.people>=10)
    return title('social',rose,'搭桥人','Bridge Builder',`你和 ${v.people} 位开发者一起，把代码写到了下一页。`,`You worked alongside ${v.people} developers this year.`)
  if (v.merged>=10 || (!v.commits && v.prs>0))
    return title('courier',mint,'补丁信使','Patch Courier',
      v.merged>=10?`有 ${v.merged} 个公开 PR 顺利合并。`:`你提交了 ${v.prs} 个公开 PR，让想法有了新的去处。`,
      v.merged>=10?`You had ${v.merged} public PRs merged.`:`You opened ${v.prs} public ${v.prs===1?'PR':'PRs'} this year.`)
  if (v.releases>=5 || (!v.commits && v.releases>0))
    return title('captain',gold,'版本领航员','Release Captain',`这一年，你送出了 ${v.releases} 个公开版本。`,`You shipped ${v.releases} public ${v.releases===1?'release':'releases'} this year.`)
  if (!v.commits) {
    if (v.issues>0 || v.reviews>0)
      return title('review',mint,'开源观察员','Open Source Scout','在公开讨论里，你为项目留下了自己的看法。','You added your perspective to public discussions.')
    return title('sprout',mint,'等待发芽','A Quiet Seed','这一页还留着空白，等你写下新的故事。','There’s room on this page for your next idea.')
  }
  if (v.commits<5)
    return title('starter',rose,'初次点亮','First Spark','一格小小的光，记下了你来过的日子。','One little square lit up your year.')
  if (v.late>=v.commits*.32)
    return title('night',coral,'夜航员','Night Owl',`有 ${v.late} 次提交落在夜里。城市睡着了，你的光标还在闪。`,`You made ${v.late} commits between 10 pm and 4 am.`)
  if (v.dawn>=v.commits*.32)
    return title('sun',gold,'晨光捕手','Early Bird',`清晨 4 点到 10 点，你已经写下 ${v.dawn} 次提交。`,`You made ${v.dawn} commits between 4 am and 10 am.`)
  if (v.streak>=14)
    return title('crown',gold,'像素筑梦师','Pixel Artist',`连续 ${v.streak} 天，你把想法一点点拼成了作品。`,`For ${v.streak} days straight, you lit up one square at a time.`)
  if (v.depth>=v.commits*.6)
    return title('builder',coral,'星球建筑师','World Builder',`有 ${Math.round(100*v.depth/v.commits)}% 的提交，落在同一个项目里。`,`One project drew ${Math.round(100*v.depth/v.commits)}% of your commits.`)
  if (v.languages>=5)
    return title('artist',lilac,'代码调色师','Color Mixer',`你参与的项目里，有 ${v.languages} 种不同的主语言。`,`Your projects spanned ${v.languages} primary languages.`)
  return title('mapper',sky,'代码旅行家','Explorer','从一个项目出发，循着好奇心，继续探索。','Every project starts another trail to explore.')
}
