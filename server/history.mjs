// GitHub groups commits by contribution day. Raw default-branch commits in
// report.mjs are a separate series. Never use the viewer-wide calendar/totals
// here: they can include restricted activity even when no repositories were selected.
const dayMs = 86_400_000
const dateOf = ms => new Date(ms).toISOString().slice(0,10)
const move = (date,days) => dateOf(Date.parse(date) + days*dayMs)
const fields = ['commits','created','issues','prs','reviews','merged']
const truncated = Symbol('truncated')
const missing = () => Object.fromEntries(fields.map(k=>[k,null]))
const count = n => Number.isSafeInteger(n) && n>=0
const first = dates => dates.filter(Boolean).sort()[0] ?? null
const upstream = (status=502) => Object.assign(new Error('暂时无法读取 GitHub 公开贡献记录。'),{status})
const LIMIT = 100
const eventGroup = `(maxRepositories:${LIMIT}) {
  repository { visibility isPrivate }
  contributions(first:1,orderBy:{direction:ASC}) {
    totalCount nodes { occurredAt isRestricted }
  }
}`
const selections = {
  commits:`commitContributionsByRepository(maxRepositories:${LIMIT}) {
    repository { id nameWithOwner visibility isPrivate primaryLanguage { name } }
    contributions(first:100) {
      pageInfo { hasNextPage } nodes { occurredAt commitCount isRestricted }
    }
  }`,
  created:`repositoryContributions(first:100) {
    pageInfo { hasNextPage }
    nodes { occurredAt isRestricted repository { visibility isPrivate } }
  }`,
  issues:'issueContributionsByRepository'+eventGroup,
  prs:'pullRequestContributionsByRepository'+eventGroup,
  reviews:'pullRequestReviewContributionsByRepository'+eventGroup
}

// Find the first instant on a local date, including zones with midnight DST transitions.
function calendar(timeZone) {
  const format = new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
  const local = value => format.format(value)
  const cache = new Map()
  function midnight(date) {
    if (!cache.has(date)) {
      let low = Date.parse(date)-dayMs
      let high = low+2*dayMs
      while (high-low>1) {
        const mid = Math.floor((low+high)/2)
        if (local(mid)<date) low=mid
        else high=mid
      }
      cache.set(date,high)
    }
    return cache.get(date)
  }
  return {local,midnight}
}

function periods(joined,year,today) {
  const asOf = today < year+'-12-31' ? today : year+'-12-31'
  const years = []
  for (let y=+joined.slice(0,4); y<=year; y++) {
    years.push({year:y,from:y+'-01-01'<joined?joined:y+'-01-01',to:y===year?asOf:y+'-12-31'})
  }
  let previous = years.at(-2) ?? null
  if (previous && !asOf.endsWith('-12-31')) {
    const lastMonth = asOf.slice(5)==='02-29'?'02-28':asOf.slice(5)
    const to = (year-1)+'-'+lastMonth
    previous = to<previous.from ? null : {...previous,to}
  }
  return {asOf,years,previous}
}

// Repeat only overflowing fields in four disjoint windows of <=92 days.
// Using aliases keeps a long commit streak to one extra round trip per year.
function queryFor(ranges, keys, {login,midnight,now}) {
  const vars = {}
  const defs = []
  const viewer = []
  const searches = []
  const requested = keys.filter(k=>k!=='merged').map(k=>k+':'+selections[k]).join('\n')
  const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/,'Z')
  for (const [i,{from,to}] of ranges.entries()) {
    const start = iso(midnight(from))
    const end = iso(Math.min(midnight(move(to,1))-1,now))
    if (requested) {
      defs.push(`$from${i}:DateTime!,$to${i}:DateTime!`)
      vars['from'+i]=start
      vars['to'+i]=end
      viewer.push(`p${i}:contributionsCollection(from:$from${i},to:$to${i}) { ${requested} }`)
    }
    if (keys.includes('merged')) {
      defs.push(`$q${i}:String!`)
      vars['q'+i]=`is:public is:pr is:merged author:${login} merged:${start}..${end}`
      searches.push(`m${i}:search(type:ISSUE,first:100,query:$q${i}) {
        issueCount pageInfo { hasNextPage }
        nodes { ... on PullRequest { author { login } mergedAt repository { visibility isPrivate } } }
      }`)
    }
  }
  const query=`query PublicHistory(${defs.join(',')}) {
    viewer { login ${viewer.join('\n')} } ${searches.join('\n')}
  }`
  return {query,variables:vars}
}

function visibility(repo) {
  if (repo?.isPrivate===true || ['PRIVATE','INTERNAL'].includes(repo?.visibility)) return false
  if (repo?.visibility==='PUBLIC' && repo.isPrivate===false) return true
  return null
}

function parse(key,value,{from,to},{local,login}) {
  function date(raw) {
    const time = typeof raw==='string' ? Date.parse(raw) : NaN
    if (!Number.isFinite(time)) return null
    const d=local(time)
    return d>=from && d<=to ? d : null
  }
  if (key==='merged' || key==='created') {
    if (!Array.isArray(value?.nodes) || typeof value.pageInfo?.hasNextPage!=='boolean') return null
    if (value.pageInfo.hasNextPage) return truncated
    if (key==='merged' && value.nodes.length!==value.issueCount) return null
    const dates=[]
    for (const item of value.nodes) {
      const publicRepo=visibility(item?.repository)
      if (publicRepo===false || item?.isRestricted===true) continue
      if (!publicRepo || (key==='created' && item.isRestricted!==false)) return null
      if (key==='merged' && item.author?.login?.toLowerCase()!==login.toLowerCase()) return null
      const d=date(key==='merged' ? item.mergedAt : item.occurredAt)
      if (!d) return null
      dates.push(d)
    }
    return {count:dates.length,first:first(dates)}
  }

  if (!Array.isArray(value)) return null
  // maxRepositories has no pageInfo. A list exactly at the ceiling might be clipped.
  if (value.length>=LIMIT) return truncated
  const rows=[]
  const dates=[]
  let total=0
  for (const group of value) {
    const repo=group?.repository
    const visible=visibility(repo)
    if (visible===false) continue
    const conn=group?.contributions
    if (!visible || !Array.isArray(conn?.nodes)) return null
    if (key!=='commits') {
      // Only totals for an explicitly public repository are safe here.
      if (!count(conn.totalCount)) return null
      if (!conn.totalCount && !conn.nodes.length) continue
      const entry=conn.nodes[0]
      const d=date(entry?.occurredAt)
      if (!conn.totalCount || !d || entry.isRestricted!==false) return null
      total+=conn.totalCount
      dates.push(d)
      continue
    }
    if (conn.pageInfo?.hasNextPage) return truncated
    if (conn.pageInfo?.hasNextPage!==false || !repo.id || !conn.nodes.length ||
        typeof repo.nameWithOwner!=='string' || !/^[\w-]+\/[\w.-]+$/.test(repo.nameWithOwner)) return null
    const external=repo.nameWithOwner.split('/')[0].toLowerCase()!==login.toLowerCase()
    const language=repo.primaryLanguage===null ? '其他' : repo.primaryLanguage?.name
    for (const entry of conn.nodes) {
      const d=date(entry?.occurredAt)
      if (!d || entry.isRestricted!==false || !count(entry.commitCount) || entry.commitCount===0) return null
      rows.push({id:repo.id,name:repo.nameWithOwner,external,language,date:d,count:entry.commitCount})
    }
  }
  return key==='commits' ? rows : {count:total,first:first(dates)}
}

function affected(errors,key,i) {
  const path=key==='merged'?['m'+i]:['viewer','p'+i,key]
  return errors.some(e=>!Array.isArray(e?.path) || path.every((part,j)=>j>=e.path.length || part===e.path[j]))
}

function parseResponse(response,ranges,keys,ctx) {
  const {data,errors=[]}=response
  if (data?.viewer?.login!==ctx.login || !Array.isArray(errors)) return ranges.map(missing)
  return ranges.map((range,i)=>{
    const piece=missing()
    for (const key of keys) {
      // A null/error field is not an empty list. Drop only the affected metric.
      if (affected(errors,key,i)) continue
      const element=key==='merged'?data['m'+i]:data.viewer['p'+i]?.[key]
      piece[key]=parse(key,element,range,ctx)
    }
    return piece
  })
}

function daily(rows) {
  if (!rows) return {commits:null,days:null,streak:null,peak:null,peakDate:null,projects:null,external:null,language:null,languages:null}
  const projects=new Set(), external=new Set(), totals=new Map(), dates=new Map()
  let commits=0, complete=true
  for (const row of rows) {
    projects.add(row.id)
    if (row.external) external.add(row.id)
    commits+=row.count
    dates.set(row.date,(dates.get(row.date)??0)+row.count)
    if (typeof row.language!=='string' || !row.language) complete=false
    else totals.set(row.language,(totals.get(row.language)??0)+row.count)
  }
  let peak=0, peakDate=null, last=null, streak=0, length=0
  for (const date of [...dates.keys()].sort()) {
    if (dates.get(date)>peak) {
      peak=dates.get(date)
      peakDate=date
    }
    length=last && move(last,1)===date ? length+1 : 1
    last=date
    streak=Math.max(streak,length)
  }
  const languages=complete ? [...totals].map(([name,count])=>({name,count}))
    .sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name,'en')) : null
  return {commits,days:dates.size,streak,peak,peakDate,projects:projects.size,external:external.size,
    language:languages?.[0]?.name??null,languages}
}

function summary(range,raw) {
  const detail=daily(raw.commits)
  const row={...range,...detail,partial:!detail.languages}
  for (const key of fields.slice(1)) {
    row[key]=raw[key]?.count??null
    if (row[key]===null) row.partial=true
  }
  return row
}

function career(ranges,records,joined) {
  const milestones=ranges.length?[{kind:'joined',date:joined}]:[]
  const progress=new Map()
  const all=[]
  let running=0
  // A missing earlier year makes any later "first" or threshold unreliable.
  for (const range of ranges) {
    const rows=records.get(range).commits
    if (!rows) break
    for (const row of rows.sort((a,b)=>a.date.localeCompare(b.date))) {
      const item=progress.get(row.id)??{first:range.year,last:null,years:0,count:0}
      item.name=row.name
      if (item.last!==range.year) item.years++
      item.last=range.year
      item.count+=row.count
      progress.set(row.id,item)
      for (const n of [1000,10000]) {
        if (running<n && running+row.count>=n) milestones.push({kind:'commits'+n,date:row.date})
      }
      running+=row.count
      all.push(row)
    }
  }
  if (all.length) milestones.push({kind:'firstCommit',date:all[0].date})
  const external=all.find(row=>row.external)
  if (external) milestones.push({kind:'firstExternal',date:external.date})
  const totals=daily(!ranges.length || ranges.some(r=>!records.get(r).commits)?null:all)
  const names={created:'firstProject',issues:'firstIssue',prs:'firstPR',reviews:'firstReview',merged:'firstMerge'}
  for (const [key,kind] of Object.entries(names)) {
    totals[key]=ranges.length ? 0 : null
    let met=false
    for (const period of ranges) {
      const cell=records.get(period)[key]
      if (!cell) { totals[key]=null; break }
      totals[key]+=cell.count
      if (!met && cell.first) {
        met=true
        milestones.push({kind,date:cell.first})
      }
    }
  }
  const projects=totals.projects===null?[]:[...progress.values()].sort((a,b)=>
    b.years-a.years || b.count-a.count || a.name.localeCompare(b.name,'en'))
  return {totals,projects,projectsCount:totals.projects,externalCount:totals.external,
    milestones:milestones.sort((a,b)=>a.date.localeCompare(b.date))}
}

export async function buildHistory({token,year,timeZone,signal,fetchImpl=fetch}) {
  if (typeof token!=='string' || !token.trim()) throw upstream(401)
  const now=Date.now()
  const {local,midnight}=calendar(timeZone)
  const today=local(now)
  if (!Number.isInteger(year) || year<2008 || year>+today.slice(0,4)) throw new RangeError('无效的报告年份')
  const stop=new AbortController()
  const deadline=AbortSignal.timeout(40_000)
  const combined=AbortSignal.any([stop.signal,deadline,...(signal?[signal]:[])])
  const warnings=new Set()
  let remaining=44
  let limited=false
  async function request(payload) {
    signal?.throwIfAborted()
    if (deadline.aborted || stop.signal.aborted || remaining<=0 || limited) {
      warnings.add(limited?'GitHub 暂时限制了公开历史查询。':'公开历史查询已达到时间或请求上限。')
      return null
    }
    remaining--
    const current=AbortSignal.any([combined,AbortSignal.timeout(12_000)])
    try {
      const reply=await fetchImpl('https://api.github.com/graphql',{
        method:'POST',redirect:'error',signal:current,body:JSON.stringify(payload),
        headers:{Authorization:'Bearer '+token,'User-Agent':'github-year','Content-Type':'application/json',Accept:'application/vnd.github+json'}
      })
      current.throwIfAborted()
      if (reply.headers.get('x-ratelimit-remaining')==='0') limited=true
      if (!reply.ok) {
        if (reply.status===401) stop.abort(upstream(401))
        if (reply.status===429 || reply.status===403 || reply.headers.has('retry-after')) limited=true
        await reply.body?.cancel()
        throw upstream()
      }
      const result=await reply.json()
      current.throwIfAborted()
      if (result?.errors?.some(e=>e?.type==='RATE_LIMITED')) limited=true
      if (result?.errors?.length) warnings.add('部分公开历史字段未能从 GitHub 取得。')
      return result
    } catch {
      signal?.throwIfAborted()
      stop.signal.throwIfAborted()
      warnings.add(limited?'GitHub 暂时限制了公开历史查询。':'部分公开历史请求失败或超时。')
      return null
    }
  }
  const profile=await request({query:'query HistoryViewer { viewer { login createdAt } }'})
  const {login,createdAt}=profile?.data?.viewer??{}
  if (typeof login!=='string' || !/^[\w-]{1,100}$/.test(login) ||
      typeof createdAt!=='string' || !(Date.parse(createdAt)<=now) || Date.parse(createdAt)<Date.UTC(2006,0,1)) {
    throw upstream(limited?429:502)
  }
  const joined=local(Date.parse(createdAt))
  const ctx={login,local,midnight,now}
  const {asOf,years,previous}=periods(joined,year,today)
  if (!years.length) warnings.add('所选年份早于 GitHub 账号注册时间。')
  const records=new Map()
  async function readPeriod(range) {
    let keys=fields
    let response=await request(queryFor([range],keys,ctx))
    // A failure inside a non-null GraphQL field can null the whole response.
    // In that case retry just the unaffected fields once within the same budget.
    if (response?.data===null && Array.isArray(response.errors)) {
      keys=fields.filter(k=>!affected(response.errors,k,0))
      if (keys.length && keys.length<fields.length) response=await request(queryFor([range],keys,ctx))
    }
    const [base]=parseResponse(response??{},[range],keys,ctx)
    const overflow=fields.filter(k=>base[k]===truncated)
    if (overflow.length) {
      const days=1+(Date.parse(range.to)-Date.parse(range.from))/dayMs
      const parts=[]
      const step=Math.ceil(days/4)
      for (let i=0;i<days;i+=step) {
        parts.push({from:move(range.from,i),to:move(range.from,Math.min(days,i+step)-1)})
      }
      const retry=parts.length>1 ? await request(queryFor(parts,overflow,ctx)) : null
      const pieces=parseResponse(retry??{},parts,overflow,ctx)
      for (const k of overflow) {
        const cells=pieces.map(piece=>piece[k])
        if (cells.includes(truncated) || cells.includes(null)) {
          base[k]=null
          warnings.add('部分公开历史超出可核验的分页范围，相关指标暂缺。')
        } else if (k==='commits') base[k]=cells.flat()
        else base[k]={count:cells.reduce((sum,c)=>sum+c.count,0),first:first(cells.map(c=>c.first))}
      }
    }
    records.set(range,base)
  }
  // Keep the requested year and like-for-like comparison first if quota runs low.
  const queue=[...new Set([years.at(-1),previous,...years].filter(Boolean))]
  async function worker() {
    while (queue.length) await readPeriod(queue.shift())
  }
  await Promise.all([worker(),worker()])
  signal?.throwIfAborted()
  const rows=years.map(r=>summary(r,records.get(r)))
  const comparison=previous?summary(previous,records.get(previous)):null
  if (rows.some(r=>r.partial) || comparison?.partial) warnings.add('缺失的公开历史指标未按零计算。')
  return {login,joined,year,timeZone,asOf,years:rows,previous:comparison,...career(years,records,joined),
    partial:warnings.size>0,warnings:[...warnings]}
}
