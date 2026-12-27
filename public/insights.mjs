// The on-device classifier uses hand-labelled example rhythms, not other users'
// histories. Predict from the closest three examples, then ground the text in
// measured values. No external AI request or API key is required.
const examples = [
  // late, morning, weekend, top-project share, active-day density, breadth
  [[.72,.04,.24,.58,.62,.45],[.61,.08,.36,.26,.25,.8],[.5,.02,.22,.88,.3,.2]],
  [[.04,.74,.25,.6,.52,.4],[.05,.56,.33,.26,.25,.7],[.07,.49,.2,.88,.3,.2]],
  [[.2,.1,.78,.6,.22,.25],[.2,.19,.61,.23,.3,.74],[.02,.36,.84,.94,.21,.12]],
  [[.11,.12,.2,.91,.5,.16],[.18,.16,.32,.86,.23,.32],[.08,.19,.23,.82,.82,.26]],
  [[.18,.12,.26,.36,.95,.77],[.16,.17,.3,.7,.91,.45],[.03,.05,.17,.19,.76,.94]],
  [[.1,.14,.3,.16,.34,.9],[.15,.1,.09,.31,.44,.8],[.2,.27,.36,.27,.25,.6]],
  [[.12,.11,.22,.58,.13,.21],[.11,.19,.21,.7,.43,.4],[.2,.08,.34,.32,.14,.28]]
]
const sum=a=>a.reduce((x,y)=>x+y,0)
export function reading(r,lang='zh') {
  const en=lang==='en', total=r.totalCommits
  if(!total) return en?'Your public contributions also include discussions and reviews. Start with those moments.':'这一年，先去看看自己参与过的讨论与评审吧。'
  const late=sum(r.hours.slice(22))+sum(r.hours.slice(0,4))
  const am=sum(r.hours.slice(4,10))
  const weekends=sum(Object.entries(r.calendar).map(([d,n])=>[0,6].includes(new Date(d).getUTCDay())?n:0))
  const sample=[late/total,am/total,weekends/total,r.repos[0].count/total,r.activeDays/365,Math.min(1,r.repoCount/12)]
  const nearest=examples.flatMap((group,k)=>group.map(row=>{
    const distance=sum(row.map((x,i)=>(x-sample[i])**2*(i<3?1.6:1)))
    return {k,distance}
  })).sort((a,b)=>a.distance-b.distance).slice(0,3)
  const scores=examples.map((_,k)=>sum(nearest.filter(n=>n.k===k).map(n=>1/(.02+n.distance))))
  const category=scores.indexOf(Math.max(...scores))
  const p=Math.round(100*sample[3])
  const observations=en?[
    `You made ${late} commits between 10 pm and 4 am. A short note before you close the laptop could make tomorrow’s first step easier.`,
    `You made ${am} commits between 4 and 10 am. Keep a small, interesting task ready for the next quiet morning.`,
    `You made ${weekends} weekend commits. Pick a small milestone for the next free afternoon and let the rest wait.`,
    `One project accounts for ${p}% of your commits. Look at its first and last versions side by side. What did you learn to leave out?`,
    `Across ${r.activeDays} active days, your work took shape a little at a time. Save a short monthly changelog so those steps stay visible.`,
    `Your commits span ${r.repoCount} projects. You might find a shortcut from one project that deserves to become a shared tool.`,
    `Your busiest day held ${r.busiest.count} commits. Think back to what gave you momentum that day and write down one habit to repeat.`
  ]:[
    `有 ${late} 次提交落在夜里十点到凌晨四点之间。合上电脑前，给明天的自己留一句「下一步做什么」，也许就能安心早点休息。`,
    `清晨四点到十点，你留下了 ${am} 次提交。试着在前一天留一道有趣的小题，给下一个清晨一个轻松的开场。`,
    `周六和周日留下了 ${weekends} 次提交。下一个空闲的下午，可以挑一件很想做的小事，给它定一个刚好能完成的目标。`,
    `有 ${p}% 的提交写进了同一个项目。找个时间把它的首尾两个版本放在一起看看，哪些复杂的东西被你变简单了？`,
    `一年里有 ${r.activeDays} 天留下了代码。把每个月最想记住的改动写成一句更新日志，年末就能读到一段完整的故事。`,
    `你的足迹落在 ${r.repoCount} 个项目里。翻翻不同仓库中反复出现的做法，也许下一个值得分享的工具就藏在里面。`,
    `最忙的那天，你留下了 ${r.busiest.count} 次提交。想想当时是什么让思路顺畅起来，给下一个项目留下一条自己的经验。`
  ]
  return observations[category]
}

export function modelInput(r) {
  return {year:r.year,commits:r.totalCommits,days:r.activeDays,streak:r.streak.days,
    projects:r.repoCount,peak:r.busiest?.count??0,languages:r.languages.length,
    night:sum(r.hours.slice(0,4)),publicReviews:r.history?.years?.at(-1)?.reviews??null}
}
export async function modelStatus(lang,model=globalThis.LanguageModel) {
  if(!model?.availability)return 'unavailable'
  try {return await model.availability({expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:[lang]}]})}
  catch {return 'unavailable'}
}
export async function compose(r,lang,signal,model=globalThis.LanguageModel) {
  const session=await model.create({signal,expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:[lang]}]})
  try {
    const input=JSON.stringify(modelInput(r))
    const prompt='Write two warm and insightful sentences directly to the developer in '+(lang==='zh'?'Simplified Chinese':'English')+
      '. Use only these observed activity counts. Describe one pattern, then suggest one concrete next step. No numbers, names, comparisons with others, invented achievements, productivity claims, diagnosis, overtime praise or Markdown. '+input
    const result=(await session.prompt(prompt,{signal})).trim()
    if(!result||result.length>1000) throw new Error('Empty response')
    return result
  } finally {session.destroy?.()}
}
