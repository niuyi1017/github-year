import test from 'node:test'
import assert from 'node:assert/strict'
import {book,pane} from '../public/book.mjs'
import {exampleReport} from '../public/demo.mjs'
import {ago,career,dateAt,delta,flatImpact,nfmt,rhythm,signed,snapshots} from '../public/stats.mjs'
import {compose,modelInput,modelStatus,reading} from '../public/insights.mjs'

const demo=(mode='public')=>exampleReport(2024,'Asia/Shanghai',mode)
const empty=()=>({
  year:2024,timeZone:'UTC',mode:'public',user:{login:'dev'},totalCommits:0,
  activeDays:0,months:Array(12).fill(0),hours:Array(24).fill(0),calendar:{},dayStats:{},
  streak:{days:0,start:null,end:null},busiest:null,latest:null,repoCount:0,
  privateRepoCount:0,repos:[],languages:[],warnings:[],partial:false
})

for (const mode of ['public','full']) test(`${mode} story has 16 bilingual chapters and interactive destinations`,()=>{
  const r=demo(mode), original=structuredClone(r)
  const zh=book(r,true)
  const en=book(r,true,'en')
  for(const pages of [zh,en]){
    assert.equal(pages.length,16)
    assert.equal(new Set(pages.map(([title])=>title)).size,16)
    assert.doesNotMatch(JSON.stringify(pages),/undefined|\bnull\b|NaN|Infinity/)
    for(const [title,sky,body] of pages) {
      assert.ok(title.length && body.length)
      assert.ok(['dawn','dusk','night'].includes(sky))
    }
  }
  assert.match(zh[0][0],/初次相遇/)
  assert.match(zh[15][2],/保存年报海报/)
  assert.doesNotMatch(JSON.stringify(en),/\p{Script=Han}/u)
  assert.match(en[0][2],/@luna/)
  assert.match(en[1][2],/data-pane="compare"/)
  assert.match(en[4][2],new RegExp(r.latest.time))
  assert.equal(en[5][2].includes('luna/afterglow'),mode==='full')
  assert.match(en[6][2],/3,276/)
  assert.match(en[7][2],/orbit-labs\/comet/)
  assert.match(en[8][2],/@mira/)
  assert.match(en[9][2],/reviews/)
  assert.match(en[12][2],/50 badges/)
  assert.match(en[12][2],/data-pane="official"/)
  assert.match(en[15][2],/data-pane="insight"/)
  assert.match(en[15][2],/Save poster/)
  assert.match(en[15][2],/My turn/)
  assert.match(book(r,false,'en')[15][2],/Replay/)
  assert.deepEqual(r,original)
})

test('the sample keeps private totals out of career history, public impact and code-line counts',()=>{
  const pub=demo(),full=demo('full')
  assert.ok(pub.sample && full.sample)
  assert.ok(full.totalCommits>pub.totalCommits)
  for(const key of ['history','impact','lines','official']){
    assert.deepEqual(full[key],pub[key])
    for(const repo of full.repos.filter(r=>r.private)) assert.ok(!JSON.stringify(full[key]).includes(repo.name))
  }
  assert.equal(full.history.years.at(-1).commits,pub.totalCommits)
  assert.equal(full.lines.commits,pub.totalCommits)
  assert.equal(full.history.previous.year,2023)
  assert.ok(full.history.milestones.every(m=>m.date<=full.history.asOf))
  const summary=career(full.history)
  for(const key of ['commits','days','projects','prs']) {
    const page=book({...full,trendKey:key},true,'en')[13][2]
    assert.ok(page.includes('>'+nfmt(summary.total[key])+'<small>'))
    assert.ok(page.includes(`aria-pressed="true" data-action="trend" data-key="${key}"`))
  }
})

test('an empty year and pending extras keep the story readable without invented commits',()=>{
  const r=empty()
  const pages=book(r,false,'en')
  assert.equal(pages.length,16)
  assert.match(pages[4][2],/No visible commits/)
  assert.match(pages[6][2],/Available when signed in/)
  assert.doesNotMatch(JSON.stringify(pages),/undefined|NaN|Infinity|\bnull\b|\p{Script=Han}/u)
  r.live=true
  r.pending=['history']
  const loading=book(r,false,'en')
  assert.match(loading[6][2],/Try again/)
  assert.match(loading[13][2],/Checking public records/)
  r.history={joined:'2024-01-01',years:[{year:2024,commits:0,issues:6,prs:7,reviews:9,merged:null}],partial:true}
  const contributed=book(r,false,'en')
  assert.match(contributed[9][2],/9<small>reviews/)
  assert.match(contributed[9][2],/Partial/)
  assert.match(contributed[9][2],/—/)
  assert.match(contributed[14][2],/starting point/)
  assert.equal(modelInput(r).publicReviews,9)
  assert.match(reading(r,'en'),/reviews/)
})

test('names are HTML-escaped and the avatar is restricted to the GitHub avatar host',()=>{
  const r=demo()
  r.user.login='<unsafe>'
  r.user.avatarUrl='https://avatars.githubusercontent.com.example.org/a.png'
  r.impact.owned.top[0].name='<private-tag>'
  r.impact.collaboration.top[0].login='"><unsafe>'
  const pages=book(r,false,'en')
  assert.doesNotMatch(JSON.stringify(pages),/<unsafe>|<private-tag>|githubusercontent\.com\.example/)
  assert.match(pages[0][2],/&lt;unsafe&gt;/)
  assert.match(pages[6][2],/&lt;private-tag&gt;/)
  assert.match(pages[8][2],/&quot;&gt;&lt;unsafe&gt;/)
  r.user.avatarUrl='https://avatars.githubusercontent.com/u/1'
  assert.match(book(r,false,'en')[0][2],/referrerpolicy="no-referrer"/)
})

test('rhythm uses local calendar days, Monday weeks and distinct late nights',()=>{
  const r=empty()
  r.calendar={'2024-01-15':2,'2024-01-08':4,'2024-01-07':3,'2024-01-06':5}
  r.totalCommits=14
  r.months[0]=14
  r.hours[0]=3
  r.hours[3]=1
  r.hours[4]=10
  r.busiest={date:'2024-01-06',count:5}
  r.dayStats={
    '2024-01-06':{first:'00:15',projects:1,night:3},
    '2024-01-07':{first:'03:22',projects:3,night:1},
    '2024-01-08':{first:'04:30',projects:2,night:0}
  }
  const s=rhythm(r)
  assert.equal(s.weekend,8)
  assert.equal(s.workdays,6)
  assert.deepEqual(s.week,['2024-01-01',8])
  assert.equal(s.late,4)
  assert.equal(s.nights,2)
  assert.equal(s.peakHour,4)
  assert.equal(s.median,'03:22')
  assert.deepEqual(s.most,{date:'2024-01-07',projects:3})
  assert.equal(s.maxGap,6)
  assert.equal(s.gapEnd,'2024-01-15')
  assert.equal(s.first,'2024-01-06')
  assert.equal(s.last,'2024-01-15')
  assert.deepEqual(s.milestone,r.dayStats[r.busiest.date])
  const boundary=new Date('2024-12-31T16:05:00Z')
  assert.equal(dateAt('Asia/Shanghai',boundary),'2025-01-01')
  assert.equal(dateAt('UTC',boundary),'2024-12-31')
  assert.equal(ago('2024-02-28','2024-03-01'),2)
})

test('career distinguishes maxima, totals, unique repositories and like-for-like growth',()=>{
  const history={
    joined:'2022-12-30',projectsCount:6,externalCount:2,
    previous:{year:2023,languages:[{name:'Go',count:5},{name:'Zig',count:6}]},
    years:[
      {year:2024,commits:30,days:10,projects:5,peak:12,streak:4,languages:[{name:'Go',count:9},{name:'Rust',count:19},{name:'Zig',count:2}]},
      {year:2022,commits:2,days:2,projects:1,peak:1,streak:2,languages:[{name:'其他',count:2}]},
      {year:2023,commits:21,days:10,projects:4,peak:7,streak:5,languages:[{name:'Go',count:15},{name:'Zig',count:6}]}
    ]
  }
  const result=career(history)
  assert.deepEqual(history.years.map(y=>y.year),[2024,2022,2023])
  assert.equal(result.current.year,2024)
  assert.equal(result.best.commits,21)
  assert.equal(result.total.commits,53)
  assert.equal(result.total.streak,5)
  assert.equal(result.total.peak,12)
  assert.equal(result.total.projects,6)
  assert.equal(result.total.external,2)
  assert.deepEqual(result.records.sort(),['commits','peak','projects'])
  assert.deepEqual(result.languages.map(l=>l.name),['Go','Zig','Rust'])
  assert.deepEqual(result.newLanguages.map(l=>l.name),['Rust'])
  assert.deepEqual(result.growth,[{name:'Go',count:9,gain:4}])
})

test('missing career and impact data remain unknown, including gaps and missing metrics',()=>{
  assert.equal(career(null).total.commits,null)
  const gap=career({joined:'2022-11-02',years:[{year:2022,days:5},{year:2024,days:10}]})
  assert.equal(gap.total.days,null)
  assert.deepEqual(gap.records,[])
  const result=career({joined:'2023-01-01',years:[{year:2023,days:0,prs:null},{year:2024,days:1,prs:5}]})
  assert.equal(result.total.prs,null)
  assert.equal(result.best.prs,null)
  assert.deepEqual(result.records,['days'])
  assert.equal(flatImpact(null),null)
  const flat=flatImpact({user:{followers:0},owned:{stars:8,starsThisYear:2,releases:1}})
  assert.equal(flat.followers,0)
  assert.equal(flat.following,null)
  assert.equal(flat.stars,8)
  assert.equal(flat.yearStars,2)
  assert.equal(flat.releases,1)
  assert.equal(flat.forks,null)
  assert.equal(signed(delta(8,0)),'+8')
  assert.equal(signed(delta(8,null)),'—')
})

test('follower snapshots are opt-in, time-ordered, account-specific and erasable',()=>{
  const data=new Map()
  const store={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}
  const r={user:{id:1,followers:0,login:'sensitive-login'},observedAt:'2024-01-01T00:00:00Z',repos:[{name:'sensitive-name'}]}
  assert.deepEqual(snapshots(r,'read',store),[])
  assert.deepEqual(snapshots({...r,sample:true},'add',store),[])
  assert.equal(data.size,0)
  assert.deepEqual(snapshots(r,'add',store),[{at:r.observedAt,count:0}])
  r.user.followers=4
  assert.equal(snapshots(r,'add',store).length,1)
  assert.equal(snapshots({...r,observedAt:'2023-12-01T12:00:00Z'},'add',store).length,1)
  r.observedAt='2024-02-01T00:00:00Z'
  assert.equal(snapshots(r,'add',store).length,2)
  assert.deepEqual(snapshots({...r,user:{id:2}},'read',store),[])
  assert.doesNotMatch(JSON.stringify([...data]),/sensitive/)
  assert.deepEqual(snapshots(r,'clear',store),[])
  assert.equal(data.size,0)
})

test('on-device reflections are deterministic, grounded in activity and work offline',t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw new Error('Unexpected network request')})
  const r={...empty(),totalCommits:100,activeDays:100,repoCount:8,busiest:{count:1},repos:[{count:30,name:'secret-project'}]}
  r.hours[23]=100
  assert.match(reading(r,'en'),/100 commits between 10 pm and 4 am/)
  assert.equal(reading(r),reading(r,'zh'))
  r.hours[23]=0
  r.hours[5]=100
  assert.match(reading(r,'en'),/100 commits between 4 and 10 am/)
  assert.doesNotMatch(reading(r),/secret-project/)
  assert.equal(fetch.mock.callCount(),0)
})

test('local model receives an allowlist of aggregate values and never names or tokens',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw new Error('Unexpected network request')})
  const r=demo('full')
  r.token='sensitive-value'
  const input=modelInput(r)
  assert.deepEqual(Object.keys(input).sort(),['commits','days','languages','night','peak','projects','publicReviews','streak','year'])
  assert.equal(input.commits,r.totalCommits)
  assert.equal(input.publicReviews,r.history.years.at(-1).reviews)
  assert.ok(Object.values(input).every(Number.isFinite))
  assert.equal(modelInput(empty()).publicReviews,null)
  const {signal}=new AbortController()
  let disposed=false
  const model={
    async availability(options){assert.deepEqual(options.expectedOutputs[0].languages,['zh']);return 'available'},
    async create(options){
      assert.equal(options.signal,signal)
      return {
        async prompt(prompt,args){
          assert.equal(args.signal,signal)
          assert.doesNotMatch(prompt,/sensitive-value|luna|afterglow|mira|orbit-labs|TypeScript/i)
          assert.ok(prompt.endsWith(JSON.stringify(input)))
          return '  记下今天的进展。  '
        },
        destroy(){disposed=true}
      }
    }
  }
  assert.equal(await modelStatus('zh',model),'available')
  assert.equal(await compose(r,'zh',signal,model),'记下今天的进展。')
  assert.equal(disposed,true)
  assert.equal(fetch.mock.callCount(),0)
})

test('unavailable models and failed or empty responses release local sessions',async()=>{
  assert.equal(await modelStatus('en',null),'unavailable')
  assert.equal(await modelStatus('en',{availability:async()=>{throw new Error('not available')}}),'unavailable')
  for(const prompt of [async()=>'',async()=>'x'.repeat(1001),async()=>{throw new Error('aborted')}]){
    let disposed=0
    const model={create:async()=>({prompt,destroy(){disposed++}})}
    await assert.rejects(compose(empty(),'en',new AbortController().signal,model))
    assert.equal(disposed,1)
  }
})

test('details handle pending data and anonymous views, escape repository and generated text, and translate correctly',()=>{
  for(const r of [empty(),demo('full')]) {
    r.letters={en:'<script>alert(1)</script>'}
    if(r.repos.length) r.repos[0].name='<img onerror="unsafe">'
    for(const id of ['moments','compare','records','habits','day','projects','stars','open','people','work','languages','reach','medals','official','insight']){
      const [title,html]=pane(r,id,'en','first')
      assert.ok(title&&html,id)
      assert.doesNotMatch(title+html,/undefined|NaN|<script|<img onerror|\p{Script=Han}/u,id)
    }
  }
})
test('annual net changes use only actual saved observations in the report year and time zone',()=>{
  const r={...empty(),timeZone:'Asia/Shanghai',live:true,user:{id:10,followers:14},observedAt:'2024-04-03T12:00:00Z',
    samples:[{at:'2023-10-01T00:00:00Z',count:2},{at:'2023-12-31T16:00:00Z',count:10},{at:'2024-01-10T00:00:00Z',count:15},{at:'2025-01-02T00:00:00Z',count:14}]}
  const html=pane(r,'reach','en')[1]
  assert.match(html,/2024-01-01 → 2024-01-10<\/dt><dd>\+5/)
  assert.match(html,/First to latest<\/dt><dd>\+12/)
  assert.match(html,/Since previous<\/dt><dd>-1/)
})
