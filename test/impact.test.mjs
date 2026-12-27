import test from 'node:test'
import assert from 'node:assert/strict'
import { buildImpact, buildLines } from '../server/impact.mjs'

const credential = 'fake-token-for-testing'
const viewer = { id:'me-id',login:'alice',followers:{totalCount:42},following:{totalCount:8} }
const base = { token:credential, year:2024, timeZone:'Asia/Shanghai' }
const inYear = '2023-12-31T16:30:00Z'
const before = '2023-12-31T15:30:00Z'
const after = '2024-12-31T16:30:00Z'
const person = login=>({__typename:'User',login})
const page = (nodes=[],endCursor=null)=>({nodes,pageInfo:{hasNextPage:!!endCursor,endCursor}})
const comments = nodes=>({nodes,pageInfo:{hasPreviousPage:false}})
const stars = (dates=[],cursor=null)=>({...page([],cursor),edges:dates.map(starredAt=>({starredAt}))})
const repo = (id,extra={}) => ({
  id,isPrivate:false,visibility:'PUBLIC',nameWithOwner:'alice/'+id,isFork:false,createdAt:inYear,
  owner:person('alice'),stargazerCount:0,forkCount:2,primaryLanguage:{name:'JavaScript'},
  firstStar:stars(),recent:stars(),releases:page(),...extra
})
const outside = repo('other',{owner:{__typename:'Organization',login:'org'},nameWithOwner:'org/tool',stargazerCount:5200})
const hidden = repo('confidential',{isPrivate:true,visibility:'PRIVATE',stargazerCount:999999})
const publicItem = (node_id,sha,extra={})=>({
  sha, repository:{node_id,private:false,full_name:'alice/'+node_id,...extra},
  commit:{author:{date:inYear}},author:{login:'alice'}
})
const search = items => ({items,total_count:items.length,incomplete_results:false})
const action = (login,date=inYear) => ({author:person(login),createdAt:date,submittedAt:date})
const pr = (id,extra={}) => ({
  id, ...action('alice'),repository:outside,mergedAt:inYear,mergedBy:person('bob'),
  comments:comments([]),reviews:comments([]),...extra
})

function fixture(routes = {}) {
  const calls = []
  const fetchImpl = async (raw,init)=>{
    const url = new URL(raw)
    const {query,variables} = init.body ? JSON.parse(init.body) : {}
    const name = query ? query.match(/query (\w+)/)[1] : url.pathname
    const call = {name,query,variables,url,init}
    calls.push(call)
    let response
    if (routes[name]) response = await routes[name](call)
    else if (name==='ImpactViewer') response={viewer}
    else if (name==='Owned') response={viewer:{repositories:page()}}
    else if (name.startsWith('Discuss')) response={search:page()}
    else if (name==='/search/commits') response=search([])
    else if (name==='/users/alice/starred') response=[]
    else throw new Error('unexpected request '+name)
    if (response instanceof Response) return response
    return Response.json(query?{data:response}:response)
  }
  return {calls,run:()=>buildImpact({...base,fetchImpl}),lines:()=>buildLines({...base,fetchImpl}),fetchImpl}
}

test('private-safe snapshots, paginated stars and releases, timestamps and current milestones',async ()=>{
  const featured=repo('top',{stargazerCount:1002,createdAt:before,firstStar:stars([before]),
    recent:stars([after,inYear],'more'),releases:page([{id:'r1',isDraft:false,publishedAt:inYear}],'next')})
  const rising=repo('new',{stargazerCount:11,firstStar:stars([inYear]),recent:stars([inYear]),
    releases:page([{id:'draft',isDraft:true,publishedAt:inYear}])})
  const {calls,run}=fixture({
    Owned:({variables})=>({viewer:{repositories:variables.after?page([rising]):page([featured],'next')}}),
    MoreStars:()=>({node:{...featured,recent:stars([inYear,before],'older')}}),
    MoreReleases:()=>({node:{...featured,releases:page([{id:'r2',isDraft:false,publishedAt:inYear}])}}),
    '/users/alice/starred':()=>[inYear,before,after].map((starred_at,i)=>({
      starred_at,repo:{full_name:'tools/r'+i,private:false,visibility:'public',language:'Go',forks_count:1,stargazers_count:28}
    })),
  })
  const out=await run()
  assert.equal(out.partial,false)
  assert.equal(out.login,viewer.login)
  assert.deepEqual(out.user,{login:'alice',followers:42,following:8})
  assert.equal(out.owned.count,2)
  assert.equal(out.owned.newCount,1)
  assert.equal(out.owned.starredCount,2)
  assert.equal(out.owned.firstStarCount,1)
  assert.equal(out.owned.stars,1013)
  assert.equal(out.owned.forks,4)
  assert.equal(out.owned.starsThisYear,13)
  assert.equal(out.owned.releases,2)
  assert.deepEqual(out.owned.milestones,{10:2,100:1,1000:1})
  assert.equal(out.owned.featured.name,'alice/top')
  assert.equal(out.owned.rising.name,'alice/new')
  assert.equal(out.starred.count,1)
  assert.equal(out.starred.top[0].name,'tools/r0')
  const saved=calls.find(c=>c.name==='/users/alice/starred')
  assert.equal(saved.init.headers.Authorization,undefined)
  assert.equal(saved.init.headers.Accept,'application/vnd.github.star+json')
  assert.equal(calls.filter(c=>c.name==='MoreStars').length,1)
  assert.equal(calls.filter(c=>c.name==='Owned').length,2)
  assert.match(calls.find(c=>c.name==='Owned').query,/visibility:PUBLIC,isFork:false/)
  for(const call of calls) {
    assert.equal(call.url.origin,'https://api.github.com')
    assert.equal(call.init.redirect,'error')
    if (call.query) {
      assert.match(call.query,/^query /)
      assert.equal(call.init.headers.Authorization,'Bearer '+credential)
    }
  }
})

test('counts public interactions, reviews and external organizations, excluding self and bots',async ()=>{
  const {calls,run}=fixture({
    Discussprs:()=>({search:page([
      pr('p1',{comments:comments([action('alice'),action('bob'),action('carol',before)]),
        reviews:comments([action('bob'),{author:{__typename:'Bot',login:'robot'},submittedAt:inYear}])}),
      pr('p2',{mergedAt:null}),pr('p3',{createdAt:before,mergedAt:null,reviews:comments([action('bob')])})
    ])}),
    Discussreviews:()=>({search:page([pr('p4',{author:person('dan'),reviews:comments([
      action('alice'),action('alice',after),action('carol')
    ])})])}),
    Discussissues:()=>({search:page([pr('i1',{comments:comments([action('eve')])})])}),
    '/search/commits':()=>search([publicItem('extra','hash'),publicItem('own','hash2')]),
    PublicProjects:()=>({nodes:[repo('extra',{nameWithOwner:'org/another',owner:outside.owner}),repo('own')]})
  })
  const out=await run()
  assert.equal(out.partial,false)
  assert.deepEqual(out.collaboration,{
    prs:2,merged:1,issues:1,receivedReviews:2,reviewed:1,reviewedPRs:1,people:3,
    reviewedAuthors:1,newPeople:3,returningPeople:0,
    top:[{login:'bob',count:4},{login:'dan',count:1},{login:'eve',count:1}]
  })
  assert.equal(out.external.count,2)
  assert.equal(out.external.mostStarred.name,'org/tool')
  assert.deepEqual(out.external.organizations,[{login:'org',count:2}])
  for (const call of calls.filter(c=>c.name.startsWith('Discuss'))) assert.match(call.variables.query,/is:public/)
})

test('compares visible partners with last year and distinguishes public from recognized open source projects',async ()=>{
  const project=repo('older',{createdAt:before,stargazerCount:20,firstStar:stars([inYear]),recent:stars([inYear])})
  const licensed=repo('library',{nameWithOwner:'org/library',owner:outside.owner,licenseInfo:{spdxId:'MIT'}})
  const {calls,run}=fixture({
    Owned:()=>({viewer:{repositories:page([project])}}),
    Discussincoming:()=>({search:page([
      pr('a',{repository:project,...action('bob')}),pr('b',{repository:project,...action('bob',before)}),
      pr('c',{repository:project,...action('bob')}),pr('d',{repository:outside,...action('other')}),
      pr('e',{repository:repo('fork',{isFork:true}),...action('other')})
    ])}),
    Discussreviews:()=>({search:page([
      pr('reviewed',{author:person('dan'),reviews:comments([action('alice'),action('alice')])}),
      pr('previous',{author:person('dan'),reviews:comments([action('alice',before)])}),
      pr('new',{repository:licensed,author:person('lee'),reviews:comments([action('alice')])})
    ])})
  })
  const out=await run()
  assert.equal(out.partial,false)
  assert.equal(out.owned.contributedCount,1)
  assert.equal(out.owned.rising,null)
  assert.equal(out.collaboration.newPeople,1)
  assert.equal(out.collaboration.returningPeople,2)
  assert.equal(out.collaboration.reviewedAuthors,2)
  assert.equal(out.collaboration.people,3)
  assert.equal(out.external.count,2)
  assert.equal(out.external.openSourceCount,1)
  assert.equal(out.external.mostStarred.name,'org/tool')
  assert.equal(out.external.mostStarredOpenSource.name,'org/library')
  assert.equal(out.external.openSourceTop[0].license,'MIT')
  assert.match(calls.find(c=>c.name==='Discussreviews').variables.query,/updated:>=2022-12-30/)
})

test('private, internal and hidden records cannot contribute names or totals',async ()=>{
  const {run}=fixture({
    Owned:()=>({viewer:{repositories:page([repo('ok'),hidden,repo('internal',{visibility:'INTERNAL'}),
      repo('fork',{isFork:true}),outside])}}),
    Discussprs:()=>({search:page([pr('secret',{repository:hidden})])}),
    '/users/alice/starred':()=>[{repo:{private:true,full_name:'alice/confidential'},starred_at:inYear}],
    '/search/commits':()=>search([publicItem('confidential','sha',{private:true})])
  })
  const out=await run()
  assert.equal(out.partial,true)
  assert.equal(out.owned.count,1)
  assert.equal(out.owned.stars,0)
  assert.equal(out.owned.newCount,1)
  assert.equal(out.collaboration.prs,0)
  assert.equal(out.external.count,0)
  assert.equal(out.starred.count,0)
  assert.doesNotMatch(JSON.stringify(out),/confidential|999999|internal|secret|fake-token/)
})

const change=(oid,additions,deletions,authoredDate=inYear) => ({
  oid,authoredDate,additions,deletions,author:{user:{id:viewer.id}}
})
const history=(id,nodes,cursor,extra={})=>repo(id,{
  defaultBranchRef:{target:{history:page(nodes,cursor)}},...extra
})

test('lines use author-filtered history only and deduplicate across public default branches',async ()=>{
  const {calls,lines}=fixture({
    '/search/commits':()=>search([publicItem('own','a'),publicItem('other','b')]),
    PublicLines:({variables})=>({nodes:variables.after?[history('own',[change('c',4,2)])]:[
      history('other',[change('a',7,1),change('b',1,0)],null,{nameWithOwner:'org/other'}),
      history('own',[change('a',7,1),change('outside',100,10,after)],'next')
    ]})
  })
  const out=await lines()
  assert.equal(out.partial,false)
  assert.equal(out.login,'alice')
  assert.equal(out.commits,3)
  assert.equal(out.projects,2)
  assert.equal(out.additions,12)
  assert.equal(out.deletions,3)
  assert.deepEqual(out.top[0],{name:'alice/own',additions:11,deletions:3,commits:2})
  const rows=calls.filter(c=>c.name==='PublicLines')
  assert.equal(rows.length,2)
  assert.equal(rows[0].variables.author,viewer.id)
  assert.match(rows[0].query,/history\(first:100, author:\{id:\$author\}/)
  assert.deepEqual(rows[1].variables.ids,['own'])
  assert.equal(rows[1].variables.after,'next')
  for(const call of calls) {
    assert.ok(['/search/commits','/graphql'].includes(call.url.pathname))
    assert.doesNotMatch(call.query||'',/diff|patch|files|message|blob|object\(/i)
  }
})

test('line statistics skip transferred repositories and unknown authors',async ()=>{
  const {lines}=fixture({
    '/search/commits':()=>search([publicItem('hidden','a'),publicItem('ok','b')]),
    PublicLines:()=>({nodes:[
      history('hidden',[change('a',999999,77)],null,hidden),
      history('ok',[change('b',6,5),{...change('other',888888,8),author:null}])
    ]})
  })
  const out=await lines()
  assert.equal(out.partial,true)
  assert.equal(out.commits,1)
  assert.equal(out.projects,1)
  assert.equal(out.additions,6)
  assert.doesNotMatch(JSON.stringify(out),/999999|888888|confidential/)
})

test('page budgets, anonymous throttling and upstream messages produce safe partial results',async ()=>{
  const {calls,run}=fixture({
    Owned:()=>({viewer:{repositories:page([repo('ok')],'next')}}),
    '/users/alice/starred':()=>new Response('private error',{status:429}),
    '/search/commits':()=>({...search([publicItem('ignore','sha',{private:true})]),total_count:9900}),
  })
  const out=await run()
  assert.equal(out.partial,true)
  assert.equal(out.starred.count,null)
  assert.equal(out.owned.count,1)
  assert.equal(calls.filter(c=>c.name==='Owned').length,6)
  assert.equal(calls.filter(c=>c.name==='/search/commits').length,8)
  assert.doesNotMatch(JSON.stringify(out),/private error|fake-token/)
})

test('requires a valid token, stops on revoked authorization and honors aborts',async ()=>{
  const {run,fetchImpl}=fixture({Owned:()=>new Response('private error',{status:401})})
  await assert.rejects(run(),{status:401})
  await assert.rejects(buildImpact({...base,token:'',fetchImpl}),{status:401})
  await assert.rejects(buildLines({...base,fetchImpl,signal:AbortSignal.abort()}),{name:'AbortError'})
})

test('totals that could not be retrieved are distinct from a verified empty year', async ()=>{
  const blocked=()=>new Response('hidden upstream text',{status:429})
  const {run,lines}=fixture({Owned:blocked,'/search/commits':blocked,Discussprs:blocked})
  const impact=await run()
  assert.equal(impact.partial,true)
  assert.equal(impact.owned.stars,null)
  assert.equal(impact.collaboration.prs,null)
  assert.equal(impact.external.count,null)
  const incomplete=await lines()
  assert.equal(incomplete.partial,true)
  assert.equal(incomplete.additions,null)
  const empty=await fixture().lines()
  assert.equal(empty.partial,false)
  assert.equal(empty.additions,0)
})
