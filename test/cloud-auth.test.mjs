import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createAuth } from '../server/auth.mjs'

const config = {
  origin:'https://year.example.com', appClientId:'test-app', appSlug:'year',
  appClientSecret:'test-only-secret', sessionSecret:randomBytes(32).toString('base64url')
}
const request = (cookie='') => ({headers:{cookie}})
function response() {
  const headers = []
  return {
    headers,
    appendHeader(name, value) {
      assert.equal(name,'Set-Cookie')
      assert.doesNotMatch(value,/test-only-/)
      assert.match(value,/^__Host-ghyear_(login|session)=[\w-]*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/)
      headers.push(value)
    },
    cookie() { return headers.at(-1)?.split(';')[0] }
  }
}

function instance(t, options={}) {
  const trades = []
  const auth = createAuth({
    ...config,
    fetchImpl:async (url, init)=>{
      trades.push(init.body)
      const token = 'test-only-' + init.body.get('code')
      return Response.json({access_token:token,scope:''})
    },
    ...options
  })
  t.after(()=>auth.close())
  function start(code='alice',full=false) {
    const res = response()
    const params = new URL(auth.begin(request(),res,2024,full,'en')).searchParams
    assert.match(res.headers[0],/Max-Age=600;/)
    const state = params.get('state')
    assert.ok(!res.cookie().includes(state))
    return { cookie:res.cookie(), params, callback:new URLSearchParams({state,code}) }
  }
  async function finish({cookie,callback}) {
    const res = response()
    const location = await auth.finish(request(cookie),res,callback)
    return { location, cookie:res.cookie(), headers:res.headers }
  }
  return { ...auth, start, finish, trades }
}

test('independent instances can begin, finish and read an encrypted GitHub App session',async t=>{
  const start = instance(t).start('alice',true)
  const second = instance(t)
  const completed = await second.finish(start)
  assert.equal(completed.location,'/?year=2024&connected=1&mode=full&lang=en')
  assert.match(completed.headers[0],/login=;.*Max-Age=0;/)
  assert.match(completed.headers[1],/session=.+Max-Age=1800;/)
  const verifier = second.trades[0].get('code_verifier')
  assert.equal(createHash('sha256').update(verifier).digest('base64url'),start.params.get('code_challenge'))
  assert.ok(!start.cookie.includes(verifier))
  assert.equal((await second.finish(start)).location,'/?error=state')
  assert.equal(second.trades.length,1)
  const session = instance(t).session(request(completed.cookie))
  assert.equal(session.token,'test-only-alice')
  assert.equal(session.full,true)
})

test('a mismatched state cannot move another browser into a session or escalate consent',async t=>{
  const first = instance(t)
  const alice = first.start('alice')
  const bob = first.start('bob',true)
  const second = instance(t)
  assert.equal((await second.finish({...alice,cookie:bob.cookie})).location,'/?error=state')
  assert.equal(second.trades.length,0)
  alice.callback.set('mode','full')
  const a = await second.finish(alice)
  const b = await second.finish(bob)
  const third = instance(t)
  assert.equal(third.session(request(a.cookie)).full,false)
  assert.equal(third.session(request(b.cookie)).token,'test-only-bob')
  assert.equal(third.session(request(a.cookie)).token,'test-only-alice')
})

test('changed ciphertext, purpose, credentials, origin and key rotation invalidate cookies',async t=>{
  const first = instance(t)
  const start = first.start()
  const finished = await first.finish(start)
  const change = cookie => cookie.replace(/=./,s=>s==='=x'?'=y':'=x')
  const second = instance(t)
  assert.equal((await second.finish({...start,cookie:change(start.cookie)})).location,'/?error=state')
  assert.equal(second.session(request(start.cookie.replace('_login=', '_session='))),undefined)
  assert.equal(second.session(request(change(finished.cookie))),undefined)
  assert.equal(second.session(request(finished.cookie+'=')),undefined)
  for (const options of [
    {origin:'https://other.example.com'}, {appClientId:'another-id'}, {appSlug:'another-app'},
    {sessionSecret:randomBytes(32).toString('base64url')}, {sessionSecret:undefined}
  ]) {
    const other = instance(t, options)
    assert.equal((await other.finish(start)).location,'/?error=state')
    assert.equal(other.session(request(finished.cookie)),undefined)
    assert.equal(other.trades.length,0)
  }
})

test('browser-provided cookie lifetimes cannot extend PKCE or token expiry',async t=>{
  const start = Date.now()
  let clock = start
  t.mock.method(Date,'now',()=>clock)
  const first = instance(t)
  const pending = first.start()
  const short = await instance(t,{
    fetchImpl:async()=>Response.json({access_token:'test-only-one',scope:'',expires_in:1})
  }).finish(first.start())
  const normal = await first.finish(first.start())
  assert.match(short.headers[1],/Max-Age=1;/)
  clock += 1000
  assert.equal(instance(t).session(request(short.cookie)),undefined)
  clock = start+600_000
  assert.equal((await instance(t).finish(pending)).location,'/?error=state')
  assert.ok(instance(t).session(request(normal.cookie)))
  clock = start+1_800_000
  assert.equal(instance(t).session(request(normal.cookie)),undefined)
})

test('logout clears browser cookies and cancels the warm instance job even after streaming starts',async t=>{
  const first = instance(t)
  const {cookie} = await first.finish(first.start())
  const second = instance(t)
  const req = request(cookie)
  const job = new AbortController()
  second.session(req).job = job
  assert.equal(second.session(req).job,job)
  second.logout(req,{headersSent:true})
  assert.equal(job.signal.aborted,true)
  assert.equal(second.session(req),undefined)
  // A follow-up POST can expire both cookies even if handled by another instance.
  const res = response()
  instance(t).logout(req,res)
  assert.equal(res.headers.length,2)
  for (const value of res.headers) assert.match(value,/=;.*Max-Age=0;/)
  assert.equal(instance(t).session(request()),undefined)
})

test('cloud mode rejects missing entropy, non-HTTPS origins and oversized cookies',async t=>{
  for (const changes of [{sessionSecret:''},{sessionSecret:'too-short'},{origin:'http://127.0.0.1'}]) {
    assert.throws(()=>createAuth({...config,...changes}),/SESSION_SECRET/)
  }
  const auth = instance(t,{
    fetchImpl:async()=>Response.json({access_token:'z'.repeat(4000),scope:''})
  })
  const result = await auth.finish(auth.start())
  assert.equal(result.location,'/?error=oauth')
  assert.equal(result.headers.length,1)
  assert.match(result.headers[0],/login=;.*Max-Age=0;/)
})
