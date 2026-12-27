import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { createVercelHandler } from '../cloud-handler.mjs'
import { buildReport } from '../server/report.mjs'

const origin = 'https://year-example.vercel.app'
const host = new URL(origin).host
const configured = {
  BASE_URL:origin, GITHUB_APP_SLUG:'year-example', GITHUB_APP_CLIENT_ID:'test-client',
  GITHUB_APP_CLIENT_SECRET:'instance-test-secret', SESSION_SECRET:'x'.repeat(40)
}
async function instance(t,env,extra={}) {
  const handler = createVercelHandler(env,extra)
  const server = createServer(handler)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();handler.close()})
  return (path,cookie='',method='GET',headers={})=>new Promise((resolve,reject)=>{
    request({
      hostname:'127.0.0.1',port:server.address().port,path,method,
      headers:{Host:host,Cookie:cookie,...headers}
    },res=>{
      let text=''
      res.setEncoding('utf8')
      res.on('data',s=>{text+=s})
      res.on('end',()=>resolve({
        text,status:res.statusCode,headers:res.headers,
        cookie:res.headers['set-cookie']?.at(-1).split(';')[0]
      }))
    }).on('error',reject).end()
  })
}

test('Vercel guest mode has no setup, server-side username lookup or secret endpoints',async t=>{
  const visit = await instance(t,{...configured,SESSION_SECRET:''})
  const session=await visit('/year?__endpoint=api/session')
  assert.equal(session.status,200)
  assert.match(session.headers['cache-control'],/no-store/)
  assert.deepEqual(JSON.parse(session.text),{
    configured:false,authenticated:false,publicLookup:false,browserLookup:true,
    fullAvailable:false,fullSession:false,installUrl:null,shareUrl:origin+'/'
  })
  for (const path of ['/.env','/api/public-report','/api/local-setup','/server/auth.mjs','/auth/github','/api/private-repos']) {
    assert.ok((await visit(path)).status>=400)
  }
})

test('Vercel session defaults are per request and expose only language and a valid time zone',async t=>{
  for (const env of [configured,{}]) {
    const visit=await instance(t,env)
    const defaults=async(country,timeZone)=>{
      const response=await visit('/year?__endpoint=api/session','','GET',{
        'x-vercel-ip-country':country,'x-vercel-ip-timezone':timeZone,
        'x-vercel-ip-city':'ExampleCity','x-forwarded-for':'192.0.2.1'
      })
      assert.equal(response.status,200)
      assert.match(response.headers['cache-control'],/no-store/)
      assert.doesNotMatch(response.text,/ExampleCity|192\.0\.2\.1/)
      return JSON.parse(response.text).region
    }
    assert.deepEqual(await defaults('CN','Asia/Urumqi'),{lang:'zh',timeZone:'Asia/Shanghai'})
    assert.deepEqual(await defaults('US','America/New_York'),{lang:'en',timeZone:'America/New_York'})
    assert.deepEqual(await defaults('GB','Invalid/Zone'),{lang:'en'})
    assert.deepEqual(await defaults('JP',''),{lang:'en'})
    for (const invalid of ['','cn','USA','XX','ZZ']) {
      assert.equal(await defaults(invalid,'Asia/Shanghai'),undefined)
    }
  }
})

test('auth, callback, report and logout work across separate Vercel functions',async t=>{
  const first=await instance(t,configured)
  const next=await instance(t,configured,{fetchImpl:async()=>Response.json({access_token:'example-token',scope:''})})
  const third=await instance(t,configured,{reportBuilder:async({year,token,onProgress})=>{
    assert.equal(token,'example-token')
    onProgress({stage:'profile'})
    return {year,totalCommits:14}
  }})
  const start=await first('/year?__endpoint=auth/github&year=2025&lang=en')
  assert.equal(start.status,303)
  const params=new URL(start.headers.location).searchParams
  assert.equal(params.get('redirect_uri'),origin+'/auth/callback')
  const result=await next('/auth/callback?code=mock&state='+params.get('state'),start.cookie)
  assert.equal(result.headers.location,'/?year=2025&connected=1&lang=en')
  assert.doesNotMatch(result.cookie,/example-token/)
  const session=JSON.parse((await third('/api/session',result.cookie)).text)
  assert.equal(session.sealedSession,true)
  assert.equal(session.authenticated,true)
  assert.equal(session.fullAvailable,true)
  assert.equal(session.browserLookup,undefined)
  const stream=await third('/api/report?year=2025',result.cookie,'GET',{Accept:'application/x-ndjson'})
  assert.equal(JSON.parse(stream.text.trim().split('\n').at(-1)).data.year,2025)
  assert.equal((await first('/api/session',result.cookie,'GET',{Host:'other.vercel.app'})).status,403)
  const logout=await next('/api/logout',result.cookie,'POST',{Origin:origin})
  assert.equal(logout.status,200)
  assert.match(logout.headers['set-cookie'][0],/Max-Age=0/)
})

test('browser activity requests omit credentials and bypass the year server',async t=>{
  globalThis.window={}
  t.after(()=>{delete globalThis.window})
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    calls.push({url,init})
    if (url.includes('/users/')) return Response.json({login:'luna'})
    return Response.json({total_count:0,items:[]})
  })
  const options={year:2025,timeZone:'Asia/Shanghai'}
  await buildReport({...options,publicLogin:'luna'})
  assert.equal(calls.length,2)
  for (const {url,init} of calls) {
    assert.equal(new URL(url).origin,'https://api.github.com')
    assert.equal(init.credentials,'omit')
    assert.equal(init.referrerPolicy,'no-referrer')
    assert.deepEqual(Object.keys(init.headers),['Accept'])
  }
  await assert.rejects(buildReport({...options,token:'denied'}),/public data only/)
})
