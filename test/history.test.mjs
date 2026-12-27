import test from 'node:test'
import assert from 'node:assert/strict'
import {buildHistory} from '../server/history.mjs'

const login='User'
const options={token:'mock-history-token',year:2024,timeZone:'UTC'}
const repo=(name='User/repo',language='Go')=>({
  nameWithOwner:name,id:'ID-'+name,isPrivate:false,visibility:'PUBLIC',primaryLanguage:language?{name:language}:null
})
const event = (date,extra={}) => ({occurredAt:date+'T12:00:00Z',isRestricted:false,...extra})
const page = (nodes=[],hasNextPage=false)=>({pageInfo:{hasNextPage},nodes})
const empty = ()=>({commits:[],created:page(),issues:[],prs:[],reviews:[]})
const commits=(repository,dates,more=false)=>({
  repository,contributions:page(Object.entries(dates).map(([d,n])=>event(d,{commitCount:n})),more)
})
const events=(repository,date,n)=>({repository,contributions:{totalCount:n,nodes:[event(date)]}})
const search = (nodes=[]) => ({issueCount:nodes.length,...page(nodes)})
const merged = (repository,date) => ({author:{login},mergedAt:date+'T01:00:00Z',repository})
function fixture(handler,createdAt='2023-01-01T00:00:00Z') {
  const calls=[]
  const fetchImpl=async(url,init)=>{
    const body=JSON.parse(init.body)
    calls.push({url,...init,...body})
    if (body.query.includes('HistoryViewer')) return Response.json({data:{viewer:{login,createdAt}}})
    const {query,variables:v}=body
    const data={viewer:{login}}
    const errors=[]
    for (let i=0; v['from'+i] || v['q'+i]; i++) {
      const result=await handler(v['from'+i],v['to'+i],v['q'+i],i,query,init.signal)??{}
      if (result instanceof Response) return result
      data.viewer['p'+i]={...empty(),...result.contributions}
      data['m'+i]=result.merged??search()
      if (result.error) errors.push(result.error)
    }
    return Response.json({data,errors})
  }
  return {calls,fetchImpl}
}

test('career combines verified public contribution days, authorship and merge dates only',async()=>{
  const hidden=repo('SecretOrg/do-not-return','secret-language')
  Object.assign(hidden,{visibility:'PRIVATE',isPrivate:true})
  const internal={...hidden,visibility:'INTERNAL',isPrivate:false}
  const team=repo('team/tool','Rust')
  const {calls,fetchImpl}=fixture(from=>{
    if(from.startsWith('2023')) return {contributions:{commits:[commits(repo(),{'2023-12-31':997})]}}
    return {contributions:{
      commits:[commits(repo(),{'2024-01-01':2,'2024-07-01':1}),
        commits(team,{'2024-01-01':1,'2024-01-02':9001}),commits(hidden,{'2024-01-03':20000}),commits(internal,{'2024-02-02':100})],
      created:page([event('2024-02-01',{repository:repo()}),event('2024-01-01',{repository:hidden})]),
      issues:[events(team,'2024-05-10',4),events(hidden,'2024-03-12',500)],
      prs:[events(repo(),'2024-04-17',2),events(internal,'2024-01-20',909)],
      reviews:[events(team,'2024-01-02',7),events(hidden,'2024-01-01',111)],
      totalCommitContributions:999999,restrictedContributionsCount:30000
    },merged:search([merged(team,'2024-02-09'),merged(hidden,'2024-01-01')])}
  })
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(h.partial,false)
  assert.equal(h.years.length,2)
  assert.deepEqual(h.previous,h.years[0])
  assert.deepEqual(h.years[1],{
    year:2024,from:'2024-01-01',to:'2024-12-31',commits:9005,days:3,streak:2,peak:9001,peakDate:'2024-01-02',
    projects:2,external:1,created:1,issues:4,prs:2,reviews:7,merged:1,language:'Rust',
    languages:[{name:'Rust',count:9002},{name:'Go',count:3}],partial:false
  })
  assert.equal(h.totals.streak,3)
  assert.equal(h.projectsCount,2)
  assert.equal(h.externalCount,1)
  assert.deepEqual(h.projects[0],{name:'User/repo',first:2023,last:2024,years:2,count:1000})
  assert.deepEqual(Object.fromEntries(h.milestones.map(m=>[m.kind,m.date])),{
    joined:'2023-01-01',firstCommit:'2023-12-31',firstExternal:'2024-01-01',
    commits1000:'2024-01-01',commits10000:'2024-01-02',firstProject:'2024-02-01',
    firstPR:'2024-04-17',firstIssue:'2024-05-10',firstMerge:'2024-02-09',firstReview:'2024-01-02'
  })
  assert.doesNotMatch(JSON.stringify(h),/do-not-return|secret-language|mock-history|ID-|SecretOrg/)
  assert.equal(calls.length,3)
  for (const call of calls) {
    assert.equal(call.url,'https://api.github.com/graphql')
    assert.equal(call.redirect,'error')
    assert.equal(call.headers.Authorization,'Bearer '+options.token)
    assert.doesNotMatch(call.query,/totalCommitContributions|contributionCalendar|restrictedContributionsCount/)
    if (call.variables) assert.match(call.variables.q0,/is:public is:pr is:merged author:User merged:\d{4}-01-01T00:00:00Z\.\.\d{4}-12-31T23:59:59Z/)
  }
})

test('same calendar date last year clips leap day and respects local year boundaries',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2024-02-29T05:15:29.413Z'))
  const {calls,fetchImpl}=fixture(from=>{
    if(from.startsWith('2023-12')) {
      const c=commits(repo(),{'2024-01-01':4})
      c.contributions.nodes[0].occurredAt='2023-12-31T16:02:10Z'
      return {contributions:{commits:[c]}}
    }
  },'2022-12-31T16:03:00Z')
  const h=await buildHistory({...options,timeZone:'Asia/Shanghai',fetchImpl})
  assert.equal(h.joined,'2023-01-01')
  assert.equal(h.asOf,'2024-02-29')
  assert.equal(h.previous.to,'2023-02-28')
  assert.equal(h.years[0].to,'2023-12-31')
  assert.equal(h.years[1].peakDate,'2024-01-01')
  assert.equal(calls.length,4)
  assert.equal(calls[1].variables.from0,'2023-12-31T16:00:00Z')
  assert.equal(calls[1].variables.to0,'2024-02-29T05:15:29Z')
  assert.equal(calls[2].variables.to0,'2023-02-28T15:59:59Z')
})

test('new accounts have no prior year and a verified empty year has no invented dates',async()=>{
  const {fetchImpl}=fixture(()=>{},'2024-08-11T00:00:00Z')
  const h=await buildHistory({...options,fetchImpl})
  assert.deepEqual(h.previous,null)
  assert.equal(h.years[0].from,'2024-08-11')
  assert.equal(h.years[0].commits,0)
  assert.equal(h.years[0].merged,0)
  assert.equal(h.years[0].peakDate,null)
  assert.equal(h.years[0].partial,false)
  assert.deepEqual(h.milestones,[{kind:'joined',date:h.joined}])
})

test('years before joining have no public data, including career totals',async()=>{
  const {calls,fetchImpl}=fixture(()=>{},'2024-08-11T00:00:00Z')
  const h=await buildHistory({...options,year:2023,fetchImpl})
  assert.equal(calls.length,1)
  assert.deepEqual(h.years,[])
  assert.equal(h.previous,null)
  assert.equal(h.totals.commits,null)
  assert.equal(h.totals.prs,null)
  assert.equal(h.partial,true)
})

test('a failed merged search cannot erase the rest of the annual breakdown',async()=>{
  const {calls,fetchImpl}=fixture((from,to,q)=>{
    if (q) return Response.json({data:null,errors:[{path:['m0'],message:'not-for-report'}]})
    return {contributions:{commits:[commits(repo(),{'2024-05-02':6})]}}
  },'2024-01-01T00:00:00Z')
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(calls.length,3)
  assert.equal(h.years[0].merged,null)
  assert.equal(h.years[0].commits,6)
  assert.equal(h.years[0].partial,true)
  assert.doesNotMatch(JSON.stringify(h),/not-for-report/)
})

test('an overflowing daily connection gets four contiguous windows without duplicating original rows',async()=>{
  const {calls,fetchImpl}=fixture((from,to,q,i,query)=>{
    if (query.includes('p1:')) {
      return {contributions:{commits:[commits(repo(),{[from.slice(0,10)]:i+1})]}}
    }
    return {contributions:{commits:[commits(repo(),{'2024-01-01':999},true)],prs:[events(repo(),'2024-03-12',5)]}}
  },'2024-01-01T00:00:00Z')
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(h.partial,false)
  assert.equal(h.years[0].commits,10)
  assert.equal(h.years[0].days,4)
  assert.equal(h.years[0].prs,5)
  assert.equal(calls.length,3)
  assert.doesNotMatch(calls[2].query,/pullRequestContributionsByRepository|search\(/)
  const v=calls[2].variables
  assert.equal(v.from0,'2024-01-01T00:00:00Z')
  assert.equal(v.to3,'2024-12-31T23:59:59Z')
  for(let i=1;i<4;i++) assert.equal(Date.parse(v['from'+i])-Date.parse(v['to'+(i-1)]),1000)
})

test('incomplete years invalidate career totals and later firsts for the affected fields only',async()=>{
  const {fetchImpl}=fixture(from=>{
    if (from.startsWith('2023')) return {contributions:{
      commits:Array(100).fill(commits(repo(),{'2023-01-01':1})),
      prs:[events({...repo(),visibility:null},'2023-02-01',4)],
      issues:[events(repo(),'2023-01-10',5)]
    },error:{path:['viewer','p0','issues'],message:'private-message'}}
    return {contributions:{commits:[commits(repo(),{'2024-01-01':10100})],prs:[events(repo(),'2024-01-02',2)]}}
  })
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(h.partial,true)
  assert.equal(h.previous.commits,null)
  assert.equal(h.previous.days,null)
  assert.equal(h.previous.prs,null)
  assert.equal(h.previous.issues,null)
  assert.equal(h.previous.reviews,0)
  assert.equal(h.projectsCount,null)
  assert.deepEqual(h.projects,[])
  assert.equal(h.years[1].commits,10100)
  assert.equal(h.years[1].partial,false)
  assert.deepEqual(h.milestones,[{kind:'joined',date:h.joined}])
  assert.doesNotMatch(JSON.stringify(h),/private-message/)
})

test('missing visibility, unrelated merged PRs and null nodes never become zero',async()=>{
  const {fetchImpl}=fixture(()=>({
    contributions:{commits:[{repository:null}],reviews:[null],created:page([null])},
    merged:search([{...merged(repo(),'2024-01-02'),author:{login:'another-user'}}])
  }),'2024-01-01T00:00:00Z')
  const row=(await buildHistory({...options,fetchImpl})).years[0]
  for (const key of ['commits','created','merged','reviews']) assert.equal(row[key],null)
  assert.equal(row.partial,true)
})

test('quota exhaustion stops new requests and an invalid session fails closed',async()=>{
  const {calls,fetchImpl}=fixture(()=>new Response('hidden',{status:429}),'2008-01-01T00:00:00Z')
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(calls.length,3)
  assert.equal(h.years.length,17)
  assert.ok(h.years.every(row=>row.commits===null && row.partial))
  assert.match(h.warnings.join(' '),/限制/)
  const revoked=fixture(()=>new Response('sensitive',{status:401}))
  await assert.rejects(buildHistory({...options,fetchImpl:revoked.fetchImpl}),{status:401})
  await assert.rejects(buildHistory({...options,token:'',fetchImpl}),{status:401})
})

test('requests use at most two simultaneous slots and respect caller cancellation',async()=>{
  let active=0, high=0
  const {fetchImpl}=fixture(async()=>{
    active++
    high=Math.max(high,active)
    await new Promise(resolve=>setImmediate(resolve))
    active--
  },'2017-01-01T00:00:00Z')
  const h=await buildHistory({...options,fetchImpl})
  assert.equal(high,2)
  assert.equal(h.partial,false)
  const controller=new AbortController()
  const cancel=fixture(async()=>{
    controller.abort()
  })
  await assert.rejects(buildHistory({...options,signal:controller.signal,fetchImpl:cancel.fetchImpl}),{name:'AbortError'})
})
