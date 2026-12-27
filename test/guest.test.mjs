import test from 'node:test'
import assert from 'node:assert/strict'
import {guestReport} from '../public/guest.mjs'
import {errorText} from '../public/locale.mjs'

const options = {login:'year-user',year:2024,timeZone:'Asia/Shanghai'}
const source = () => import('../server/report.mjs')

test('guest lookup only requests public GitHub REST data and reports live progress',async t=>{
  const calls = [], stages = []
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    calls.push({url:new URL(url),init})
    if (calls.length===1) return Response.json({login:options.login})
    if (calls.length===2) return Response.json({total_count:1,items:[{
      commit:{author:{date:'2024-04-01T19:30:00Z'}},sha:'001',
      repository:{id:1,full_name:'year-user/project',private:false}
    }]})
    return Response.json({private:false,language:'JavaScript'})
  })
  const {data} = await guestReport({...options,onProgress:e=>stages.push(e.stage)},source)
  assert.equal(data.totalCommits,1)
  assert.equal(data.mode,'public')
  assert.deepEqual(data.languages,[{name:'JavaScript',count:1}])
  assert.equal(data.latest.time,'03:30')
  assert.deepEqual(calls.map(c=>c.url.pathname),['/users/year-user','/search/commits','/repos/year-user/project'])
  assert.match(calls[1].url.searchParams.get('q'),/author:year-user is:public/)
  for (const {url,init} of calls) {
    assert.equal(url.origin,'https://api.github.com')
    assert.equal(new Headers(init.headers).has('authorization'),false)
    assert.equal(init.body,undefined)
  }
  assert.deepEqual([...new Set(stages)],['profile','public','languages','summary'])
})

test('guest lookup rejects non-public inputs and cancellation before dispatch',async()=>{
  let loaded=0
  const load=()=>{loaded++;return source()}
  for (const info of [{token:'token'},{privateRepos:[]},{login:'a/b'},{login:'a--b'}, {login:'a'.repeat(40)}]) {
    assert.deepEqual(await guestReport({...options,...info},load),{error:'login'})
  }
  await assert.rejects(guestReport({...options,signal:AbortSignal.abort()},load),{name:'AbortError'})
  assert.equal(loaded,0)
})

test('browser errors are safe to display in Chinese and English',async()=>{
  for (const [cause,code] of [
    [{status:404},'user_not_found'],[{status:403},'rate_limit'],[{status:429},'rate_limit'],
    [{name:'TimeoutError'},'timeout'],[{incomplete:true},'incomplete'],[{},'guest_network']
  ]) {
    const load = async()=>({buildReport(){throw Object.assign(new Error('untrusted body'),cause)}})
    assert.deepEqual(await guestReport(options,load),{error:code})
    assert.match(errorText(code,'zh'),/[\u4e00-\u9fff]/)
    assert.doesNotMatch(errorText(code,'en'),/[\u4e00-\u9fff]/)
  }
})
