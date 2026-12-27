import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleReport } from '../public/demo.mjs'
import { chapters, ranking } from '../public/story.mjs'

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
