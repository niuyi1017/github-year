import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleReport } from '../public/demo.mjs'
import { chapters, ranking } from '../public/story.mjs'

const zone = 'Asia/Shanghai'
const sum = values => values.reduce((a, b) => a + b, 0)

for (const mode of ['public', 'full']) test(`${mode} demo rankings, calendar, month and hour totals agree`, () => {
  for (const year of [2008, 2023, 2024]) {
    const r = exampleReport(year, zone, mode)
    assert.deepEqual(r, exampleReport(year, zone, mode))
    assert.equal(r.mode, mode)
    assert.equal(r.privateRepoCount, r.repos.filter(repo => repo.private).length)
    assert.equal(r.latest.private, r.repos.find(repo => repo.name === r.latest.repo).private)
    assert.equal(r.activeDays, Object.keys(r.calendar).length)
    assert.equal(r.hours.length, 24)
    assert.equal(sum(r.hours), r.totalCommits)
    assert.equal(sum(r.months), r.totalCommits)
    const months = Array(12).fill(0)
    for (const [date, count] of Object.entries(r.calendar)) {
      assert.ok(count > 0)
      assert.equal(new Date(date).getUTCFullYear(), year)
      months[new Date(date).getUTCMonth()] += count
    }
    assert.deepEqual(r.months, months)
    assert.equal(r.repos.length, r.repoCount)
    for (const list of [r.repos, r.languages]) {
      assert.equal(sum(list.map(row => row.count)), r.totalCommits)
      assert.ok(list.every((row, i) => row.count > 0 && (!i || list[i - 1].count >= row.count)))
    }
    for (const { name, count } of r.languages) {
      assert.equal(sum(r.repos.filter(repo => repo.language === name).map(repo => repo.count)), count)
    }
  }
})

test('full demo adds private commits without changing public projects or dates', () => {
  const base = exampleReport(2024, zone)
  const full = exampleReport(2024, zone, 'full')
  assert.equal(base.mode, 'public')
  assert.equal(base.privateRepoCount, 0)
  assert.deepEqual(full.repos.filter(repo => repo.private === false), base.repos)
  assert.equal(full.privateRepoCount, 4)
  assert.equal(full.totalCommits - base.totalCommits, sum(full.repos.filter(repo => repo.private).map(repo => repo.count)))
  for (const [date, count] of Object.entries(base.calendar)) assert.ok(count <= full.calendar[date])
  assert.equal(full.repos[0].name, 'luna/afterglow')
  assert.equal(full.repos[0].private, true)
  assert.equal(full.latest.private, true)
  assert.equal(full.latest.time, '03:48')
  assert.equal(full.busiest.count, Math.max(...Object.values(full.calendar)))
})

test('the personal view marks private projects and keeps their names readable', () => {
  const full = exampleReport(2024, zone, 'full')
  const pages = chapters(full, true).map(([, , html]) => html)
  assert.match(pages[3], /私有项目.*luna\/afterglow/)
  assert.match(pages[4], /luna\/afterglow.*私有/)
  assert.doesNotMatch(pages.join(''), /全部公开提交/)
  const list = ranking(full.repos, false, true)
  assert.equal(list.match(/>私有</g).length, full.privateRepoCount)
  assert.doesNotMatch(ranking(exampleReport(2024, zone).repos), /私有/)
})

test('demo highlights share the same underlying dates and projects', () => {
  const r = exampleReport(2024, zone)
  assert.equal(r.busiest.count, Math.max(...Object.values(r.calendar)))
  assert.equal(r.calendar[r.busiest.date], 46)
  assert.equal(r.latest.time, '03:27')
  assert.equal(r.hours[3], 1)
  assert.ok(r.calendar[r.latest.date])
  assert.equal(r.latest.repo, r.repos[0].name)
  assert.deepEqual(r.streak, { days: 21, start: '2024-10-01', end: '2024-10-21' })
  for (let d = Date.parse(r.streak.start); d <= Date.parse(r.streak.end); d += 86400000) {
    assert.ok(r.calendar[new Date(d).toISOString().slice(0, 10)])
  }
})

test('demo stops at the current local date', () => {
  for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Honolulu']) {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date())
    const r = exampleReport(Number(today.slice(0, 4)), timeZone)
    assert.ok(r.totalCommits > 0)
    assert.ok(Object.keys(r.calendar).every(date => date <= today))
  }
})
