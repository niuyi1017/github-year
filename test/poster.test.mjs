import test from 'node:test'
import assert from 'node:assert/strict'
import { shareableReport, shareRoot } from '../public/poster.mjs'
import { exampleReport } from '../public/demo.mjs'

const fullReport = () => exampleReport(2024, 'Asia/Shanghai', 'full')

test('the English poster redacts private project names before drawing', () => {
  const full = fullReport()
  const safe = shareableReport(full, 'en')
  assert.equal(safe.project, 'Mystery project')
  assert.match(safe.note, /hidden/)
  assert.ok(!JSON.stringify(safe).includes(full.latest.repo))
})

test('every poster excludes private names, collaborators and unsanitized extra data',()=>{
  const data=fullReport()
  data.history={login:data.user.login,years:[
    {year:2023,commits:17,days:8,streak:3,peak:7,prs:2,language:'confidential-name'},
    {year:2024,commits:83,days:23,streak:8,peak:18,prs:10},
    {year:2025,commits:1000,days:243}
  ],projects:[{name:'confidential-name'}]}
  data.impact={owned:{top:[{name:'confidential-name'}]},collaboration:{people:20,top:[{login:'secret-collaborator'}]}}
  for(const variant of ['annual','career','awards']){
    for(const lang of ['en','zh']){
      const out=shareableReport(data,lang,variant)
      assert.equal(out.variant,variant)
      const json=JSON.stringify(out)
      for(const repo of data.repos.filter(r=>r.private)) assert.ok(!json.includes(repo.name))
      assert.doesNotMatch(json,/confidential-name|secret-collaborator/)
      if(variant==='career'){
        assert.equal(out.full,false)
        assert.equal(out.commits,100)
        assert.equal(out.days,31)
        assert.equal(out.streak,8)
        assert.equal(out.peak,18)
        assert.equal(out.prs,12)
      }
      if(variant==='awards'){
        assert.ok(out.featured.length<=10 && out.featured.every(b=>b.earned))
        assert.equal(out.total,50)
      }
    }
  }
})

test('missing career metrics stay unknown and unavailable history falls back to this year',()=>{
  const data={year:2024,user:{login:'dev'},mode:'public',totalCommits:0,activeDays:0,repoCount:0}
  const annual=shareableReport(data)
  assert.equal(annual.project,'—')
  assert.equal(annual.note,'')
  assert.deepEqual(annual.calendar,{})
  const career=shareableReport(data,'zh','career')
  assert.equal(career.fallback,true)
  assert.equal(career.commits,0)
  assert.equal(career.streak,null)
  assert.equal(shareableReport(data,'en','awards').earned,0)
  data.impact={collaboration:{reviewed:3,prs:2,top:[{login:'secret'}]}}
  assert.deepEqual(shareableReport(data).contributions,[{id:'review',count:3},{id:'pr',count:2}])
  data.history={years:[{year:2023,commits:null},{year:2024,commits:21,days:12}]}
  const partial=shareableReport(data,'zh','career')
  assert.equal(partial.partial,true)
  assert.equal(partial.fallback,false)
  assert.equal(partial.commits,null)
  assert.equal(partial.days,null)
})

test('share code keeps only a public HTTPS origin', () => {
  assert.equal(shareRoot('https://Year.github.io/users/Luna?token=secret&demo=full#receipt'),'https://year.github.io/')
  assert.equal(shareRoot('https://github.com:8443/a'), 'https://github.com:8443/')
  assert.equal(shareRoot('https://8.8.8.8/a'), 'https://8.8.8.8/')
  assert.equal(shareRoot('https://[2606:4700:4700::1111]/a'), 'https://[2606:4700:4700::1111]/')
})

test('no code for missing, insecure, malformed, credentialed, or non-public origins', () => {
  for (const input of [
    '', null, undefined, 'not-a-link', 'file:///demo.html', 'http://example.com/', '//example.com',
    'https://user:pass@github.com/', 'https://bad_name.com', 'https://localhost./', 'https://app.localhost',
    'https://machine/', 'https://foo.local', 'https://host.test/', 'https://foo.internal/',
    'https://127.0.0.1:4178/', 'https://0x7f000001', 'https://127.1', 'https://2130706433/',
    'https://10.2.3.4', 'https://192.168.10.100/', 'https://172.31.7.2/', 'https://169.254.169.254',
    'https://0.0.0.0/', 'https://100.99.1.1/', 'https://[::1]/', 'https://[fd00::1]',
    'https://[fe80::20]', 'https://[::ffff:192.168.0.1]/', 'https://[2001:db8::1]/',
  ]) assert.equal(shareRoot(input), '', String(input))
})

test('the poster hides every private name, including the top and latest projects', () => {
  const full = fullReport()
  const original = structuredClone(full)
  full.warnings = ['luna/afterglow']
  const output = shareableReport(full)
  assert.equal(output.project, '神秘项目')
  assert.equal(output.full, true)
  assert.equal(output.hasPrivate, true)
  assert.match(output.note, /已隐藏/)
  assert.equal(output.totalCommits, full.totalCommits)
  assert.deepEqual(output.latest, { date: full.latest.date, time: full.latest.time })
  for (const { name } of full.repos.filter(repo => repo.private)) {
    assert.ok(!JSON.stringify(output).includes(name))
  }
  assert.deepEqual(full.repos, original.repos)
  assert.deepEqual(full.latest, original.latest)
})

test('explicitly public top projects stay visible in either mode', () => {
  const base = exampleReport(2024, 'Asia/Shanghai')
  assert.equal(shareableReport(base).project, base.repos[0].name)
  const full = fullReport()
  const publicRepo = full.repos.find(repo => !repo.private)
  publicRepo.count = full.repos[0].count + 1
  full.repos.sort((a, b) => b.count - a.count)
  const output = shareableReport(full)
  assert.equal(output.project, publicRepo.name)
  assert.ok(!JSON.stringify(output).includes(full.latest.repo))
})

test('missing and contradictory privacy metadata never expose private names', () => {
  for (const change of [
    r => delete r.repos[0].private,
    r => { r.repos[0].private = 'false' },
    r => { r.repos[0].private = false },
    r => { r.repos[0].private = false; r.privateRepoCount-- },
    r => { r.mode = 'public' },
    r => { delete r.mode; delete r.privateRepoCount; delete r.latest.private; r.repos.forEach(repo => delete repo.private) },
  ]) {
    const full = fullReport()
    change(full)
    const output = shareableReport(full)
    assert.equal(output.project, '神秘项目')
    assert.ok(!JSON.stringify(output).includes('afterglow'))
  }
})
