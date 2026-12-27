import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { checkFile, validateConfiguration, files } from '../release.mjs'

const example = {
  BASE_URL:'https://year.example.com', GITHUB_APP_SLUG:'git-year',
  GITHUB_APP_CLIENT_ID:'client-id', GITHUB_APP_CLIENT_SECRET:'simulated-secret'
}

test('all relative documentation links resolve inside the published source archive',()=>{
  const manifest=new Set(files)
  assert.equal(manifest.size,files.length)
  for(const name of files.filter(n=>n.endsWith('.md'))) {
    const md=readFileSync(new URL('../'+name,import.meta.url),'utf8')
    for(const [,target] of md.matchAll(/\]\(([^()\s]+)\)/g)) {
      const path=target.split(/[?#]/)[0]
      if(!path||/^https?:\/\//.test(path))continue
      const local=posix.join(posix.dirname(name),decodeURIComponent(path))
      assert.ok(manifest.has(local)||local.endsWith('/')&&files.some(file=>file.startsWith(local)), name+' → '+target)
    }
  }
})

test('source packages include notices and exclude local secrets, settings and build output',()=>{
  for (const file of ['LICENSE','THIRD_PARTY_NOTICES.md','SECURITY.md','.env.example']) assert.ok(files.includes(file))
  for (const file of files.filter(name=>name!=='.env.example')) {
    assert.doesNotMatch(file,/(^|\/)(\.env(?:\..*)?|\.work|\.git|\.vercel|node_modules|dist)(\/|$)|\.(pem|key|pfx|har|log)$/i)
  }
})

test('public releases require an HTTPS site root and a complete GitHub App',()=>{
  assert.deepEqual(validateConfiguration(example),[])
  for (const base of ['http://year.example.com','https://example.com','https://localhost','https://10.0.0.1',
    'https://year.example.com/path','https://year.example.com#x','https://year.example.com/?name=test','bad']) {
    assert.match(validateConfiguration({...example,BASE_URL:base}).join(' '),/BASE_URL/)
  }
  assert.equal(validateConfiguration({}).length,4)
  assert.match(validateConfiguration({...example,GITHUB_CLIENT_ID:'partial'}).join(' '),/GITHUB_CLIENT_SECRET/)
  assert.match(validateConfiguration({...example,GITHUB_APP_SLUG:'slug/path'}).join(' '),/GITHUB_APP_SLUG/)
})

test('release scan stops on configured secrets without printing them',()=>{
  const path = fileURLToPath(import.meta.url)
  assert.doesNotThrow(()=>checkFile(path,{}))
  for (const key of ['GITHUB_APP_CLIENT_SECRET','GITHUB_CLIENT_SECRET']) {
    assert.throws(()=>checkFile(path,{[key]:example.GITHUB_APP_CLIENT_SECRET}),
      error=>error.message.includes('密钥') && !error.message.includes(example.GITHUB_APP_CLIENT_SECRET))
  }
})
