import test from 'node:test'
import assert from 'node:assert/strict'
import { reportResponse } from '../public/progress.mjs'

function stream(chunks) {
  return new Response(new ReadableStream({
    start(ctrl) {
      for (const chunk of chunks) ctrl.enqueue(chunk)
      ctrl.close()
    }
  }),{headers:{'Content-Type':'application/x-ndjson; charset=utf-8'}})
}

test('progress and final report survive arbitrary chunk and UTF-8 boundaries',async()=>{
  const progress = {type:'progress',stage:'public',pages:3}
  const report = {type:'report',status:200,data:{title:'代码年报'}}
  const bytes = new TextEncoder().encode([progress,report].map(obj=>JSON.stringify(obj)+'\n').join(''))
  const received = []
  const response = stream(Array.from(bytes,n=>Uint8Array.of(n)))
  assert.deepEqual(await reportResponse(response,evt=>received.push(evt)),report)
  assert.deepEqual(received,[progress])
})

test('JSON fallback, errors after progress and interrupted streams are distinct',async()=>{
  const fallback = Response.json({error:'busy'},{status:409})
  assert.deepEqual(await reportResponse(fallback),{status:409,data:{error:'busy'}})
  const error = {type:'error',status:401,data:{error:'unauthorized'}}
  const chunk = s=>new TextEncoder().encode(JSON.stringify(s)+'\n')
  const progress = chunk({type:'progress',stage:'profile'})
  assert.deepEqual(await reportResponse(stream([progress,chunk(error)]),()=>{}),error)
  await assert.rejects(reportResponse(stream([progress]),()=>{}),/Incomplete response/)
})
