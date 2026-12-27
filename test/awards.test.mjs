import test from 'node:test'
import assert from 'node:assert/strict'
import {awards,identity} from '../public/awards.mjs'

const base = {year:2024,user:{login:'dev'},totalCommits:0,activeDays:0}
const index = report=>Object.fromEntries(awards(report).map(item=>[item.id,item]))

test('50 unique pixel awards retain stable IDs and thresholds in both languages',()=>{
  const zh=awards(base)
  const en=awards(base,'en')
  assert.equal(zh.length,50)
  for(const key of ['id','name','icon']) assert.equal(new Set(zh.map(item=>item[key])).size,50)
  assert.equal(new Set(en.map(item=>item.name)).size,50)
  for(const [i,badge] of zh.entries()){
    assert.match(badge.icon,/^<svg aria-hidden="true".*shape-rendering="crispEdges".*<path .*<\/svg>$/)
    assert.doesNotMatch(badge.icon,/script|href|foreignObject/i)
    assert.match(badge.color,/^#[a-f0-9]{6}$/)
    assert.equal(badge.earned,false)
    assert.ok(badge.progress===null || Number.isFinite(badge.progress))
    assert.ok(badge.goal>0)
    for(const key of ['id','goal','progress','icon','earned']) assert.equal(badge[key],en[i][key])
    assert.doesNotMatch(en[i].name+en[i].description+en[i].group,/\p{Script=Han}/u)
  }
})

test('annual rules distinguish unavailable data, known zero and reached thresholds',()=>{
  const report={...base,totalCommits:100,streak:{days:7},busiest:{count:50},partial:true,
    repos:[{count:100}],months:Array(12).fill(1),hours:Array(24).fill(1),
    languages:['TypeScript','Rust','其他','Rust'].map(name=>({name,count:1})),
    history:{years:[{year:2024,merged:1}]},
    impact:{stars:null,followers:0,owned:{releases:2},collaboration:{merged:3,reviewed:10}}}
  // A PR opened this year may have been merged in a later year.
  assert.equal(index({...report,history:undefined}).merged.progress,null)
  assert.equal(index({...report,history:{years:[{year:2024,merged:0}]}}).merged.earned,false)
  const map=index(report)
  for(const id of ['first','hundred','supernova','seven-days','deep','seasons','twelve-months','moonlight','hours','release','merged','ten-reviews']) assert.equal(map[id].earned,true,id)
  assert.equal(map.hundred.partial,true)
  assert.equal(map['five-hundred'].earned,false)
  assert.equal(map['three-languages'].progress,2)
  assert.equal(map.star.progress,null)
  assert.equal(map.followers.progress,0)
  assert.equal(map['two-years'].progress,null)
  assert.equal(map['career-thousand'].progress,null)
})

test('career awards count public rows only through the requested year, preserving gaps',()=>{
  const history={login:'DEV',years:[
    {year:2025,commits:8000,prs:100},
    {year:2024,commits:700,days:205,streak:20,prs:23},
    {year:2023,commits:300,days:160,streak:60,prs:null,partial:true}
  ]}
  const report={...base,totalCommits:2000,history}
  const map=index(report)
  assert.equal(map['career-thousand'].progress,1000)
  assert.equal(map['career-days'].progress,365)
  assert.equal(map['career-streak'].progress,60)
  assert.equal(map['career-prs'].progress,null)
  assert.equal(map['two-years'].earned,true)
  assert.equal(map['two-years'].partial,true)
  assert.equal(map['two-thousand'].earned,true)
  assert.equal(map['career-ten-thousand'].earned,false)
  history.login='other'
  assert.equal(index(report)['two-years'].progress,null)
})

test('a year with no commits can still earn review, PR and discussion badges',()=>{
  const report={...base,impact:{collaboration:{prs:2,issues:3,people:3,reviewed:12}}}
  const map=index(report)
  for(const id of ['pr','team','review','issue']) assert.ok(map[id].earned)
  assert.equal(map.first.earned,false)
  assert.equal(identity(report).id,'review')
})

test('each annual identity uses distinct pixel equipment and translated text',()=>{
  const examples=[
    {},{totalCommits:1},{impact:{collaboration:{reviewed:5}}},{impact:{collaboration:{people:12}}},
    {impact:{collaboration:{prs:2}}},{impact:{releases:1}},
    {totalCommits:25,hours:[25,...Array(23).fill(0)]},{totalCommits:25,hours:[...Array(5).fill(0),25,...Array(18).fill(0)]},
    {totalCommits:25,streak:{days:20}},{totalCommits:25,repos:[{count:19}]},
    {totalCommits:25,languages:['C','Go','Swift','Python','Rust'].map(name=>({name,count:5}))},{totalCommits:25}
  ]
  const icons=new Set()
  for(const sample of examples){
    const report={...base,...sample}
    const zh=identity(report), en=identity(report,'en')
    icons.add(zh.icon)
    assert.equal(zh.icon,en.icon)
    assert.match(zh.title,/\p{Script=Han}/u)
    assert.doesNotMatch(en.title+en.description,/\p{Script=Han}|null|NaN|undefined/u)
  }
  assert.equal(icons.size,12)
})
