const DAY=86400000
export const dateAt=(timeZone,date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone}).format(date)
export const finite=Number.isFinite
export const nfmt=n=>finite(n)?n.toLocaleString('en-US'):'—'
export const ago=(d,end)=>Math.round((Date.parse(end)-Date.parse(d))/DAY)
export const delta=(n,b)=>finite(n)&&finite(b)?n-b:null
export const signed=n=>finite(n)?(n>0?'+':'')+nfmt(n):'—'
export const metricKeys=['commits','days','projects','prs','merged','issues','reviews','created','streak','peak','external']
export function flatImpact(i) {
  if (!i) return null
  return {...i,stars:i.owned?.stars??null,yearStars:i.owned?.starsThisYear??null,
    forks:i.owned?.forks??null,followers:i.user?.followers??null,following:i.user?.following??null,releases:i.owned?.releases??null}
}

// Daily activity is in the reader's time zone. Week boundaries are Monday–Sunday.
export function rhythm(r) {
  const dates=Object.keys(r.calendar).sort()
  const weeks=new Map(),firsts=[]
  let weekend=0,maxGap=0,gapEnd=null,most=null,nights=0
  dates.forEach((date,i)=>{
    const day=new Date(date).getUTCDay(),count=r.calendar[date]
    if(day===0||day===6) weekend+=count
    const monday=new Date(Date.parse(date)-((day+6)%7)*DAY).toISOString().slice(0,10)
    weeks.set(monday,(weeks.get(monday)||0)+count)
    const stats=r.dayStats?.[date]
    if(stats?.night>0) nights++
    if(stats?.first) firsts.push(stats.first)
    if(stats&&(!most||stats.projects>most.projects)) most={date,projects:stats.projects}
    const gap=i?ago(dates[i-1],date)-1:0
    if(gap>maxGap){maxGap=gap;gapEnd=date}
  })
  const week=[...weeks].sort((a,b)=>b[1]-a[1])[0]
  let run=0,months=0
  for(const n of r.months){run=n?run+1:0; months=Math.max(months,run)}
  const peakHour=r.hours.indexOf(Math.max(...r.hours))
  const milestone=r.busiest&&r.dayStats?.[r.busiest.date]
  return {weekend,workdays:r.totalCommits-weekend,nights,peakHour,maxGap,gapEnd,most,months,week,milestone,
    median:firsts.sort()[Math.floor(firsts.length/2)],first:dates[0],last:dates.at(-1),late:r.hours.slice(0,4).reduce((a,b)=>a+b,0)}
}

export function career(h) {
  const years=(h?.years||[]).slice().sort((a,b)=>a.year-b.year)
  const current=years.at(-1),past=years.slice(0,-1)
  const best={},total={},records=[]
  const full=!!(h?.joined&&years.length&&years[0].year<=+h.joined.slice(0,4) && years.length===current.year-years[0].year+1)
  for(const key of metricKeys) {
    const known=years.filter(y=>finite(y[key]))
    const complete=full&&known.length===years.length
    const values=known.map(y=>y[key])
    best[key]=past.length&&complete?Math.max(...past.map(y=>y[key])):null
    total[key]=!complete?null:['streak','peak'].includes(key)?Math.max(...values):values.reduce((a,b)=>a+b,0)
    if(complete&&finite(best[key])&&current[key]>best[key]) records.push(key)
  }
  total.projects=h?.projectsCount??null
  total.external=h?.externalCount??null
  const groups=new Map()
  for(const row of years) for(const {name,count} of row.languages||[]) {
    if(!name||name==='其他'||!finite(count)) continue
    const item=groups.get(name)||{name,count:0,first:row.year,years:0}
    item.years++
    item.count+=count
    groups.set(name,item)
  }
  const languages=[...groups.values()].sort((a,b)=>b.years-a.years||b.count-a.count)
  const newLanguages=languages.filter(l=>l.first===current?.year)
  const growth=(current?.languages||[]).map(l=>{
    const prev=h?.previous?.languages?.find(p=>p.name===l.name)
    return {...l,gain:prev?l.count-prev.count:null}
  }).filter(l=>l.gain>0&&l.name!=='其他').sort((a,b)=>b.gain-a.gain)
  return {years,current,best,total,records,languages,newLanguages,growth}
}

// Only explicit, monotonically timestamped follower counts. No names or tokens.
export function snapshots(r,op='read',store=globalThis.localStorage) {
  if(!r.user.id || r.sample) return []
  const key='github-year-followers-v1-'+r.user.id
  if(op==='clear'){store.removeItem(key);return []}
  const parsed=JSON.parse(store.getItem(key)||'[]')
  const data=Array.isArray(parsed)?parsed.filter(x=>Number.isSafeInteger(x?.count)&&x.count>=0&&Number.isFinite(Date.parse(x?.at))).slice(-400):[]
  const count=r.user.followers,at=r.observedAt
  if(op==='add'&&Number.isSafeInteger(count)&&count>=0&&Number.isFinite(Date.parse(at))&&
      (!data.length||Date.parse(at)>Date.parse(data.at(-1).at))){
    data.push({at,count})
    store.setItem(key,JSON.stringify(data.slice(-400)))
  }
  return data.slice(-400)
}
