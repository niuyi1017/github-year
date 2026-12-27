import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleReport } from '../public/demo.mjs'
import { chapters, ranking } from '../public/story.mjs'
import { languagePreference, regionDefaults, rememberLanguage } from '../public/locale.mjs'
import { dateAt } from '../public/stats.mjs'

test('region controls both the default language and the report year across New Year',()=>{
  const china=regionDefaults({lang:'zh',timeZone:'Asia/Urumqi'},'America/New_York')
  const abroad=regionDefaults({lang:'en',timeZone:'America/Los_Angeles'},'Asia/Shanghai')
  assert.deepEqual(china,{lang:'zh',timeZone:'Asia/Shanghai'})
  assert.deepEqual(abroad,{lang:'en',timeZone:'America/Los_Angeles'})
  const instant=new Date('2026-12-31T16:30:00Z')
  assert.equal(dateAt(china.timeZone,instant),'2027-01-01')
  assert.equal(dateAt(abroad.timeZone,instant),'2026-12-31')
})

test('device fallback distinguishes mainland zones from other regions and defaults to English',()=>{
  assert.deepEqual(regionDefaults(null,'Asia/Urumqi'),{lang:'zh',timeZone:'Asia/Shanghai'})
  for (const timeZone of ['Asia/Tokyo','Asia/Hong_Kong','Asia/Taipei','Europe/London','UTC']) {
    assert.deepEqual(regionDefaults(null,timeZone),{lang:'en',timeZone})
  }
  assert.deepEqual(regionDefaults({lang:'en',timeZone:'Unknown/Zone'},'Asia/Shanghai'),{lang:'en',timeZone:'Asia/Shanghai'})
  assert.deepEqual(regionDefaults(null,''),{lang:'en',timeZone:'UTC'})
})

test('explicit links take priority over saved language and blocked storage permits regional defaults',t=>{
  const saved=new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)
  }})
  assert.equal(languagePreference(null),undefined)
  rememberLanguage('zh')
  assert.equal(languagePreference('invalid'),'zh')
  assert.equal(languagePreference('en'),'en')
  Object.defineProperty(globalThis,'localStorage',{get(){throw new Error('No storage')}})
  assert.equal(languagePreference('zh'),'zh')
  assert.equal(languagePreference(null),undefined)
})

for (const mode of ['public','full']) test(mode + ' report localizes all chapters, charts, badges and rankings', () => {
  const report = exampleReport(2024,'Asia/Shanghai',mode)
  assert.deepEqual(chapters(report,true), chapters(report,true,'zh'))
  const en = chapters(report,true,'en')
  assert.equal(en.length,7)
  assert.doesNotMatch(JSON.stringify(en), /\p{Script=Han}/u)
  assert.match(en[0][2], /Jan 1 · \d+ commits/)
  assert.match(en[1][2], /aria-label="Monday · \d+ commits"/)
  assert.match(en[2][2], /aria-label="Oct · \d+ commits"/)
  assert.match(en[3][2], /aria-label="03:00 · \d+ commits?"/)
  assert.match(en[4][2], /See all \d+ projects/)
  assert.match(en[5][2], /See all \d+ languages/)
  assert.match(en[6][2], /Save poster/)
  assert.match(en[6][2], /My turn/)
  assert.match(chapters(report,false,'en')[6][2], /Replay/)
  const list = ranking(report.repos,false,true,'en')
  assert.equal((list.match(/>Private</g)||[]).length,report.privateRepoCount)
  assert.equal(en[3][2].includes('>Private<'),report.latest.private)
})

test('English handles one commit, unknown primary language, unsafe names and midnight', () => {
  const report = exampleReport(2024,'UTC')
  Object.assign(report, {
    totalCommits:1, repoCount:1, activeDays:1, calendar:{'2024-01-01':1},
    streak:{days:1,start:'2024-01-01',end:'2024-01-01'}, busiest:{date:'2024-01-01',count:1},
    languages:[{name:'其他',count:1}], repos:[{name:'<unsafe>',count:1}],
    latest:{date:'2024-01-01',time:'23:40',repo:'<unsafe>'}, hours:[...Array(23).fill(0),1],
    months:[1,...Array(11).fill(0)],
  })
  const html = chapters(report,false,'en').map(page=>page[2]).join('')
  assert.match(html,/Other/)
  assert.match(html,/23:00–00:00/)
  assert.match(html,/&lt;unsafe&gt;/)
  assert.doesNotMatch(html,/<unsafe>|\p{Script=Han}|1 commits|1 days/u)
})
