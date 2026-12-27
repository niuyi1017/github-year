// All queries are read-only. Search and repository connections are explicitly
// public. Recheck visibility on every page, even when reusing a public node ID.
const DAY = 86_400_000
const isoDay = ms => new Date(ms).toISOString().slice(0, 10)
const count = n => Number.isSafeInteger(n) && n >= 0
const validName = name => typeof name === 'string' && /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(name)
const isPublic = repo => repo?.isPrivate === false && repo.visibility === 'PUBLIC'
const nameOrder = (a,b) => a.name.localeCompare(b.name, 'en')
const byStars = (a,b) => b.stars - a.stars || b.forks - a.forks || nameOrder(a,b)
const byCount = (a,b) => b.count - a.count || a.login.localeCompare(b.login, 'en')
const error = (status=502) => Object.assign(new Error('GitHub 暂时无法返回公开统计数据。'), {status})

function client({ token, year, timeZone, signal, fetchImpl = fetch }) {
  if (typeof token !== 'string' || !token.trim()) throw error(401)
  if (!Number.isInteger(year) || year < 2008 || year > new Date().getUTCFullYear() + 1) throw error(400)
  const format = new Intl.DateTimeFormat('en-US', {timeZone, year:'numeric'})
  const now = Date.now()
  const warnings = new Set()
  const warn = message => warnings.add(message)
  const deadline = AbortSignal.timeout(50_000)
  const remaining = { graphql:36, search:8, stars:5 }
  const limited = 'GitHub 访问受限，部分统计未完成。'
  function localYear(date) {
    const ms = Date.parse(date)
    if (!Number.isFinite(ms)) {
      warn('部分记录缺少有效时间。')
      return null
    }
    return ms > now ? null : Number(format.format(ms))
  }
  async function request(bucket, path, payload) {
    signal?.throwIfAborted()
    deadline.throwIfAborted()
    if (remaining[bucket] <= 0) throw error(429)
    remaining[bucket]--
    const signals = [deadline, AbortSignal.timeout(12_000)]
    if (signal) signals.push(signal)
    const anon = bucket === 'stars'
    const response = await fetchImpl('https://api.github.com' + path, {
      signal: AbortSignal.any(signals), redirect:'error', cache:'no-store',
      method: payload ? 'POST' : 'GET',
      headers:{
        'User-Agent':'github-year',
        Accept:anon ? 'application/vnd.github.star+json' : 'application/vnd.github+json',
        ...(!anon && {Authorization:'Bearer '+token}),
        ...(payload ? {'Content-Type':'application/json'} : {'X-GitHub-Api-Version':'2026-03-10'})
      },
      ...(payload && {body:JSON.stringify(payload)})
    })
    const quota = response.headers.get('x-ratelimit-remaining')
    if (quota !== null && /^\d+$/.test(quota)) remaining[bucket] = Math.min(remaining[bucket], Number(quota))
    if (!response.ok) {
      if (response.status === 429 || response.headers.has('retry-after') || quota === '0') remaining[bucket] = 0
      await response.body?.cancel()
      if (response.status === 401 && !anon) throw error(401)
      throw error([403,429].includes(response.status) ? response.status : 502)
    }
    const data = await response.json()
    signal?.throwIfAborted()
    if (payload) {
      if (data?.errors?.length) {
        if (data.errors.some(item => item?.type === 'RATE_LIMITED')) {
          remaining.graphql = 0
          warn(limited)
          if (!data.data) throw error(429)
        } else warn('部分 GitHub 查询只返回了部分字段。')
      }
      if (!data?.data) throw error()
      return data.data
    }
    return { data, more:/rel="next"/.test(response.headers.get('link') || '') }
  }
  async function attempt(label, action) {
    try { return await action() }
    catch (e) {
      signal?.throwIfAborted()
      if (e.status === 401) throw error(401)
      warn([403,429].includes(e.status) ? limited : label+'数据不完整。')
      return null
    }
  }
  return {
    year,timeZone,signal,warn,localYear,request,attempt,
    from: Date.UTC(year,0,1), until: Date.UTC(year+1,0,1),
    gql:(query,variables={}) => request('graphql','/graphql',{query,variables}),
    result:(login,fields,sources) => {
      signal?.throwIfAborted()
      return { login,year,timeZone,...fields,sources,partial:warnings.size>0,warnings:[...warnings] }
    }
  }
}

async function profile(ctx) {
  try {
    const {viewer} = await ctx.gql('query ImpactViewer { viewer { id login followers(first:1) { totalCount } following(first:1) { totalCount } } }')
    if (!viewer?.id || typeof viewer.login !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(viewer.login)) throw error()
    return viewer
  } catch (e) {
    ctx.signal?.throwIfAborted()
    throw error([401,403,429].includes(e.status) ? e.status : 502)
  }
}

const REPO = `id nameWithOwner isPrivate visibility isFork createdAt stargazerCount forkCount
  owner { __typename login } primaryLanguage { name } licenseInfo { spdxId }`
const NEXT = 'pageInfo { hasNextPage endCursor }'
const STARS = 'orderBy:{field:STARRED_AT,direction:DESC}'
const RELEASES = 'orderBy:{field:CREATED_AT,direction:DESC}'
const OWNED = `query Owned($after:String) {
  viewer { repositories(first:50,after:$after,ownerAffiliations:[OWNER],visibility:PUBLIC,isFork:false,
    orderBy:{field:STARGAZERS,direction:DESC}) {
    ${NEXT} nodes {
      ${REPO}
      firstStar:stargazers(first:1,orderBy:{field:STARRED_AT,direction:ASC}) { edges { starredAt } }
      recent:stargazers(first:50,${STARS}) { ${NEXT} edges { starredAt } }
      releases(first:25,${RELEASES}) { ${NEXT} nodes { id publishedAt isDraft } }
    }
  } }
}`
const MORE_STARS = `query MoreStars($id:ID!,$after:String!) {
  node(id:$id) { ... on Repository { id isPrivate visibility
    recent:stargazers(first:100,after:$after,${STARS}) { ${NEXT} edges { starredAt } }
  } }
}`
const MORE_RELEASES = `query MoreReleases($id:ID!,$after:String!) {
  node(id:$id) { ... on Repository { id isPrivate visibility
    releases(first:100,after:$after,${RELEASES}) { ${NEXT} nodes { id publishedAt isDraft } }
  } }
}`

function summary(repo) {
  const license = repo.licenseInfo?.spdxId
  return {
    name:repo.nameWithOwner,stars:repo.stargazerCount,forks:repo.forkCount,
    language:repo.primaryLanguage?.name || null, starsThisYear:null, releases:null,
    license:typeof license==='string' && !['NOASSERTION','NONE'].includes(license) ? license : null
  }
}
function usable(repo) {
  return isPublic(repo) && repo.id && validName(repo.nameWithOwner) &&
    count(repo.stargazerCount) && count(repo.forkCount)
}
function next(page, rows) {
  if (!page?.pageInfo || !Array.isArray(rows)) throw error()
  if (!page.pageInfo.hasNextPage) return null
  if (!page.pageInfo.endCursor || !rows.length) throw error()
  return page.pageInfo.endCursor
}

// Stars are a snapshot: GitHub does not expose historical unstars. Descending
// pagination can stop at the first older star. Release publication may be
// delayed after draft creation, so releases are never cut by creation time.
function tally(ctx, item, kind, page) {
  const stars = kind === 'recent'
  const rows = stars ? page?.edges : page?.nodes
  const after = next(page,rows)
  for (const row of rows) {
    if (!row) throw error()
    if (!stars && row.isDraft) continue
    const year = ctx.localYear(stars ? row.starredAt : row.publishedAt)
    if (stars && year !== null && year < ctx.year) return null
    if (year === ctx.year) item[stars ? 'starsThisYear' : 'releases']++
  }
  return after
}

async function ownedProjects(ctx, viewer) {
  const items = new Map()
  const pending = []
  const created = new Set()
  const firstStars = new Set()
  let available = false
  let after = null
  const label = '个人原创项目'
  for (let i=0; i<6; i++) {
    const page = await ctx.attempt(label, async () => {
      const {viewer:owner} = await ctx.gql(OWNED,{after})
      const page = owner.repositories
      return {nodes:page.nodes, after:next(page,page.nodes)}
    })
    if (!page) break
    available = true
    for (const repo of page.nodes) {
      if (!usable(repo) || repo.isFork !== false ||
          repo.nameWithOwner.split('/')[0].toLowerCase() !== viewer.login.toLowerCase()) {
        ctx.warn('跳过无法核实的个人原创项目。')
        continue
      }
      if (items.has(repo.id)) continue
      const item = {...summary(repo),starsThisYear:0,releases:0}
      items.set(repo.id,item)
      if (ctx.localYear(repo.createdAt) === ctx.year) created.add(item)
      const first = repo.stargazerCount ? ctx.localYear(repo.firstStar?.edges?.[0]?.starredAt) : null
      if (first === ctx.year) firstStars.add(item)
      for (const kind of ['recent','releases']) {
        if (kind === 'recent') {
          if (!item.stars || first > ctx.year) continue
          if (first === ctx.year && ctx.localYear(repo.recent?.edges?.[0]?.starredAt) === ctx.year) {
            item.starsThisYear = item.stars
            continue
          }
        }
        try {
          const cursor = tally(ctx,item,kind,repo[kind])
          if (cursor) pending.push({id:repo.id,kind,item,after:cursor})
        } catch { ctx.warn('部分项目的获星或发布记录不完整。') }
      }
    }
    after = page.after
    if (!after) break
    if (i === 5) ctx.warn('个人原创项目最多读取 300 个。')
  }
  for (let i=0; i<10 && pending.length; i++) {
    const task = pending.shift()
    const {kind,id,item,after:cursor} = task
    if (!items.has(id)) continue
    await ctx.attempt('获星或发布记录', async () => {
      const {node} = await ctx.gql(kind === 'recent' ? MORE_STARS : MORE_RELEASES,{id,after:cursor})
      if (!isPublic(node) || node.id !== id) {
        items.delete(id)
        throw error()
      }
      const more = tally(ctx,item,kind,node[kind])
      if (more) pending.push({...task,after:more})
    })
  }
  if (pending.length) ctx.warn('获星或发布记录超过分页上限。')
  if (!available) return {
    count:null,newCount:null,firstStarCount:null,starredCount:null,
    stars:null,forks:null,starsThisYear:null,releases:null,
    milestones:{10:null,100:null,1000:null},featured:null,rising:null,top:[]
  }
  const all = [...items.values()].sort(byStars)
  const recent = all.filter(item=>created.has(item))
  const sum = key => all.reduce((total,item)=>total+item[key],0)
  const rising = recent.filter(item=>item.starsThisYear>0).sort((a,b)=>b.starsThisYear-a.starsThisYear || byStars(a,b))
  return {
    count:all.length,newCount:recent.length,firstStarCount:all.filter(item=>firstStars.has(item)).length,
    starredCount:all.filter(item=>item.stars>0).length,
    stars:sum('stars'),forks:sum('forks'),starsThisYear:sum('starsThisYear'),releases:sum('releases'),
    milestones:Object.fromEntries([10,100,1000].map(n=>[n,all.filter(item=>item.stars>=n).length])),
    featured:all[0] || null,rising:rising[0] || null,top:all.slice(0,10)
  }
}

// The viewer's starredRepositories connection has no public-only filter.
// Omit the user token entirely on this endpoint to exclude private favorites.
async function favorites(ctx,viewer) {
  const items = new Map()
  let pages = 0
  for (let page=1;page<=5;page++) {
    const response = await ctx.attempt('今年收藏', async () => {
      const result = await ctx.request('stars',`/users/${viewer.login}/starred?sort=created&direction=desc&per_page=100&page=${page}`)
      if (!Array.isArray(result.data)) throw error()
      return result
    })
    if (!response) break
    pages++
    let done = false
    for (const entry of response.data) {
      const repo = entry?.repo
      if (repo?.private !== false || repo.visibility !== 'public' || !validName(repo.full_name) ||
          !count(repo.stargazers_count) || !count(repo.forks_count)) {
        ctx.warn('跳过无法核验的公开收藏。')
        continue
      }
      const year = ctx.localYear(entry.starred_at)
      if (year !== null && year < ctx.year) done = true
      if (year === ctx.year) items.set(repo.full_name,{
        name:repo.full_name,stars:repo.stargazers_count,forks:repo.forks_count,
        language:repo.language || null,starsThisYear:null,releases:null,license:null
      })
    }
    if (done || !response.more) break
    if (page===5) ctx.warn('公开收藏最多查看最近 500 条。')
  }
  return {count:pages ? items.size : null,top:[...items.values()].slice(0,10)}
}

// Search provides public repository IDs and a coverage cross-check. It never
// supplies line counts. Split large ranges before paging past search's 1,000 cap.
async function candidates(ctx,viewer) {
  const queue = [{from:ctx.from-2*DAY,to:ctx.until+DAY,page:1}]
  const projects = new Map()
  const seen = new Set()
  let expected
  for (let i=0;i<8 && queue.length;i++) {
    const {from,to,page}=queue.shift()
    const params = new URLSearchParams({
      q:`author:${viewer.login} is:public author-date:${isoDay(from)}..${isoDay(to)}`,
      sort:'author-date',order:'desc',per_page:100,page
    })
    const data = await ctx.attempt('公开提交检索', async () => {
      const {data} = await ctx.request('search','/search/commits?'+params)
      if (!Array.isArray(data?.items) || !count(data.total_count)) throw error()
      return data
    })
    if (!data) break
    expected ??= data.total_count
    if (data.incomplete_results) ctx.warn('GitHub 未完成公开提交检索。')
    for (const item of data.items) {
      const repo = item?.repository
      if (repo?.private !== false || (repo.visibility && repo.visibility !== 'public') ||
          !repo.node_id || !validName(repo.full_name) || !item.sha ||
          (item.author?.login && item.author.login.toLowerCase() !== viewer.login.toLowerCase())) {
        ctx.warn('已跳过无法核验的公开提交。')
        continue
      }
      seen.add(repo.node_id+':'+item.sha)
      if (ctx.localYear(item.commit?.author?.date) !== ctx.year) continue
      if (!projects.has(repo.node_id)) projects.set(repo.node_id,new Set())
      projects.get(repo.node_id).add(item.sha)
    }
    if (data.total_count>1000 && from<to && page===1) {
      const divisions = Math.min(6,Math.ceil(data.total_count/800))
      const width = Math.ceil(((to-from)/DAY+1)/divisions)*DAY
      for (let start=from;start<=to;start+=width) {
        queue.push({from:start,to:Math.min(to,start+width-DAY),page:1})
      }
    } else if (page*100 < Math.min(data.total_count,1000)) {
      queue.push({from,to,page:page+1})
    }
  }
  if (queue.length || (expected != null && expected!==seen.size)) ctx.warn('公开提交检索未覆盖全部记录。')
  return expected == null ? null : projects
}

const PERSON = 'author { __typename login }'
const COMMENTS = `comments(last:30) { pageInfo { hasPreviousPage } nodes { createdAt ${PERSON} } }`
const REVIEWS = `{ pageInfo { hasPreviousPage } nodes { id submittedAt ${PERSON} } }`
function discussionQuery(kind) {
  const type = kind==='issues' ? 'Issue' : 'PullRequest'
  const extra = kind==='incoming' ? '' : kind==='issues' ? COMMENTS : kind==='reviews'
    ? `reviews(last:50, author:$login) ${REVIEWS}`
    : `mergedAt mergedBy { __typename login } reviews(last:50) ${REVIEWS} ${COMMENTS}`
  return `query Discuss${kind}($query:String!,$after:String${kind==='reviews'?', $login:String!':''}) {
    search(query:$query,type:ISSUE,first:${kind==='incoming'?100:40},after:$after) {
      ${NEXT} nodes { ... on ${type} {
        id createdAt ${PERSON} repository { ${REPO} } ${extra}
      } }
    }
  }`
}

function addExternal(external,viewer,repo) {
  if (repo.nameWithOwner.split('/')[0].toLowerCase() === viewer.login.toLowerCase()) return
  external.set(repo.id,repo)
}
function person(actor) {
  return actor?.__typename === 'User' && typeof actor.login==='string' ? actor.login : null
}

async function discussions(ctx,viewer,external) {
  const people = new Map()
  const previous = new Set()
  const authors = new Set()
  const contributed = new Set()
  const available = new Set()
  const counts = {prs:0,merged:0,reviewed:0,receivedReviews:0,issues:0,reviewedPRs:0}
  const own = login => login?.toLowerCase() === viewer.login.toLowerCase()
  function interaction(login,year) {
    if (!login || own(login)) return
    const key = login.toLowerCase()
    if (year === ctx.year-1) previous.add(key)
    if (year !== ctx.year) return
    if (!people.has(key)) people.set(key,{login,count:0})
    people.get(key).count++
  }
  function inner(page) {
    if (page?.pageInfo?.hasPreviousPage || !Array.isArray(page?.nodes)) ctx.warn('部分讨论或评审未完整读取。')
    return page?.nodes ?? []
  }
  const filters = {
    prs:'is:pr author:'+viewer.login,
    reviews:`is:pr reviewed-by:${viewer.login} -author:${viewer.login}`,
    issues:'is:issue author:'+viewer.login,
    incoming:`is:pr user:${viewer.login} -author:${viewer.login}`
  }
  const start = isoDay(Date.UTC(ctx.year-1,0,1)-2*DAY)
  const end = isoDay(ctx.until+DAY)
  const queue = Object.keys(filters).map(kind=>({kind,after:null,page:1}))
  const seen = new Set()
  while (queue.length) {
    const {kind,after,page} = queue.shift()
    // Both years use the same bounded search. A missing contact in the
    // preceding year says nothing about earlier collaboration.
    const dates = kind==='incoming' ? `created:${start}..${end}` : `created:<=${end} updated:>=${start}`
    const vars = {
      query:`is:public ${filters[kind]} ${dates} sort:created-desc`,
      after,...(kind==='reviews' && {login:viewer.login})
    }
    const result = await ctx.attempt('公开协作',async () => {
      const {search} = await ctx.gql(discussionQuery(kind),vars)
      return {rows:search.nodes,after:next(search,search.nodes)}
    })
    if (!result) continue
    available.add(kind)
    for (const thread of result.rows) {
      const repo = thread?.repository
      if (!thread?.id || !usable(repo)) {
        ctx.warn('已跳过无法核实的公开讨论。')
        continue
      }
      const key = kind+':'+thread.id
      if (seen.has(key)) continue
      seen.add(key)
      const author = person(thread.author)
      if (kind==='incoming') {
        if (!author || own(author) || repo.isFork!==false || !own(repo.nameWithOwner.split('/')[0])) continue
        const year = ctx.localYear(thread.createdAt)
        if (year===ctx.year) contributed.add(repo.id)
        interaction(author,year)
        continue
      }
      if (kind==='reviews') {
        if (own(author)) continue
        let reviewed = false
        for (const review of inner(thread.reviews)) {
          if (!own(person(review?.author)) || !review.submittedAt) continue
          const year = ctx.localYear(review.submittedAt)
          interaction(author,year)
          if (year!==ctx.year) continue
          counts.reviewed++
          reviewed = true
          if (author) authors.add(author.toLowerCase())
        }
        if (reviewed) {
          counts.reviewedPRs++
          addExternal(external,viewer,repo)
        }
        continue
      }
      if (!own(author)) continue
      if (ctx.localYear(thread.createdAt)===ctx.year) {
        if (kind==='issues') counts.issues++
        else {
          counts.prs++
          if (thread.mergedAt) counts.merged++
        }
        addExternal(external,viewer,repo)
      }
      for (const comment of inner(thread.comments)) {
        interaction(person(comment?.author),ctx.localYear(comment?.createdAt))
      }
      if (kind==='prs') {
        if (thread.mergedAt) interaction(person(thread.mergedBy),ctx.localYear(thread.mergedAt))
        for (const review of inner(thread.reviews)) {
          const login = person(review?.author)
          if (!login || own(login) || !review.submittedAt) continue
          const year = ctx.localYear(review.submittedAt)
          if (year===ctx.year) counts.receivedReviews++
          interaction(login,year)
        }
      }
    }
    if (result.after) {
      if (page<(kind==='incoming'?2:4)) queue.push({kind,after:result.after,page:page+1})
      else ctx.warn('公开协作达到分页上限，部分互动可能缺失。')
    }
  }
  if (!available.has('prs')) counts.prs = counts.merged = counts.receivedReviews = null
  if (!available.has('reviews')) counts.reviewed = counts.reviewedPRs = null
  if (!available.has('issues')) counts.issues = null
  const returningPeople = [...people.keys()].filter(login=>previous.has(login)).length
  return {
    contributedCount:available.has('incoming') ? contributed.size : null,
    collaboration:{
      ...counts,people:available.size ? people.size : null,top:[...people.values()].sort(byCount).slice(0,10),
      returningPeople:available.size ? returningPeople : null,
      newPeople:available.size ? people.size-returningPeople : null,
      reviewedAuthors:available.has('reviews') ? authors.size : null
    }
  }
}

// Only count known SPDX matches, not every public repository. This deliberately
// conservative subset follows https://opensource.org/licenses and spdx.org.
const COMMON_OSI = new Set([
  'MIT','Apache-2.0','ISC','BSD-2-Clause','BSD-3-Clause','MPL-2.0','EPL-1.0','EPL-2.0',
  'Unlicense','Zlib','BSL-1.0','Artistic-2.0','BlueOak-1.0.0','EUPL-1.2','OFL-1.1',
  ...['GPL-2.0','GPL-3.0','AGPL-3.0','LGPL-2.0','LGPL-2.1','LGPL-3.0']
    .flatMap(id=>[id,id+'-only',id+'-or-later'])
])
const PROJECTS = `query PublicProjects($ids:[ID!]!) { nodes(ids:$ids) { ... on Repository { ${REPO} } } }`
async function externalProjects(ctx, viewer, external, projects) {
  const ids = projects ? [...projects.keys()].filter(id=>!external.has(id)) : []
  if (ids.length>300) ctx.warn('最多补查 300 个公开提交项目。')
  for (let i=0;i<Math.min(300,ids.length);i+=100) {
    const batch=ids.slice(i,i+100)
    const page = await ctx.attempt('外部项目',async () => {
      const {nodes} = await ctx.gql(PROJECTS,{ids:batch})
      if (!Array.isArray(nodes)) throw error()
      return nodes
    })
    if (!page) continue
    const checked = new Set()
    for (const repo of page) {
      if (!usable(repo) || !batch.includes(repo.id)) continue
      checked.add(repo.id)
      addExternal(external,viewer,repo)
    }
    if (batch.length !== checked.size) ctx.warn('部分提交项目已不可访问。')
  }
  const organizations = new Map()
  const ranked = []
  for (const repo of external.values()) {
    ranked.push(summary(repo))
    const owner = repo.owner
    if (owner?.__typename !== 'Organization' || !owner.login) continue
    if (!organizations.has(owner.login)) organizations.set(owner.login,{login:owner.login,count:0})
    organizations.get(owner.login).count++
  }
  ranked.sort(byStars)
  const openSource = ranked.filter(repo=>COMMON_OSI.has(repo.license))
  const known = projects || ranked.length
  return {
    count:known ? ranked.length : null,top:ranked.slice(0,10),mostStarred:ranked[0] || null,
    openSourceCount:known ? openSource.length : null,openSourceTop:openSource.slice(0,10),mostStarredOpenSource:openSource[0] || null,
    organizationCount:known ? organizations.size : null,organizations:[...organizations.values()].sort(byCount).slice(0,10)
  }
}

export async function buildImpact(options) {
  const cancel = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal,cancel.signal]) : cancel.signal
  const ctx = client({...options,signal})
  const viewer = await profile(ctx)
  const external = new Map()
  const [owned,{collaboration,contributedCount},projects,starred] = await Promise.all([
    ownedProjects(ctx,viewer),discussions(ctx,viewer,external),candidates(ctx,viewer),favorites(ctx,viewer)
  ]).catch(e=>{cancel.abort();throw e})
  const others = await externalProjects(ctx,viewer,external,projects)
  const followers = viewer.followers?.totalCount
  const following = viewer.following?.totalCount
  if (!count(followers) || !count(following)) ctx.warn('关注数据不完整。')
  return ctx.result(viewer.login,{
    user:{login:viewer.login, followers:count(followers)?followers:null, following:count(following)?following:null},
    owned:{...owned,contributedCount},starred,collaboration,external:others
  },[
    'GitHub 个人公开非 Fork 仓库。Stars、Forks 和关注数为当前值，首星和年度获星只统计仍保留的星。',
    'Release 按本人原创项目的公开发布时间统计。收藏为当年添加且仍保留的公开仓库。',
    '协作含原创仓库收到的 PR、本人公开 PR 与议题收到的评论、评审、合并及本人提交的评审。按可见记录与上一年比较，排除自己和机器人。',
    '开源项目仅统计 GitHub 识别到常见 OSI 许可的外部公开仓库，名单外项目可能遗漏。',
    'PR 按创建年份统计，合并数为其中现已合并的数量。外部项目含本人公开提交、创建议题或 PR 及评审涉及的非本人项目。'
  ])
}

const LINES = `query PublicLines($ids:[ID!]!, $author:ID!, $since:GitTimestamp!, $until:GitTimestamp!, $after:String) {
  nodes(ids:$ids) { ... on Repository {
    id isPrivate visibility isFork nameWithOwner
    defaultBranchRef { target { ... on Commit {
      history(first:100, author:{id:$author}, since:$since, until:$until, after:$after) {
        ${NEXT} nodes { oid authoredDate additions deletions author { user { id } } }
      }
    } } }
  } }
}`

export async function buildLines(options) {
  const ctx = client(options)
  const viewer = await profile(ctx)
  const projects = await candidates(ctx,viewer)
  const verified = new Map()
  const queue = []
  const all = projects ? [...projects.keys()] : []
  for (let i=0;i<all.length;i+=3) queue.push({ids:all.slice(i,i+3),after:null})
  // Git history uses commit time. Extend both ends and apply the exact author
  // year after retrieval, including commits whose Git offset crossed midnight.
  const range = {
    since:new Date(ctx.from-31*DAY).toISOString(),
    until:new Date(ctx.until+31*DAY).toISOString(),author:viewer.id
  }
  let pages = 0
  while (queue.length && pages<30) {
    const {ids,after} = queue.shift()
    const rows = await ctx.attempt('代码行数', async () => {
      const {nodes} = await ctx.gql(LINES,{...range,ids,after})
      if (!Array.isArray(nodes)) throw error()
      return nodes
    })
    pages++
    if (!rows) continue
    const found = new Set()
    for (const repo of rows) {
      if (!isPublic(repo) || !validName(repo.nameWithOwner) || !ids.includes(repo.id)) continue
      const history = repo.defaultBranchRef?.target?.history
      let cursor
      try { cursor=next(history,history?.nodes) } catch { continue }
      found.add(repo.id)
      if (!verified.has(repo.id)) {
        const owned = repo.nameWithOwner.split('/')[0].toLowerCase()===viewer.login.toLowerCase()
        verified.set(repo.id,{name:repo.nameWithOwner,priority:(owned?2:0)+(repo.isFork===false?1:0),commits:new Map()})
      }
      const {commits} = verified.get(repo.id)
      for (const commit of history.nodes) {
        if (commit?.author?.user?.id!==viewer.id || !commit.oid || !count(commit.additions) || !count(commit.deletions)) {
          ctx.warn('已跳过无法核验作者或行数的提交。')
          continue
        }
        if (ctx.localYear(commit.authoredDate)===ctx.year) {
          commits.set(commit.oid,{additions:commit.additions,deletions:commit.deletions})
        }
      }
      if (cursor) queue.push({ids:[repo.id],after:cursor})
    }
    for (const id of ids) {
      if (!found.has(id)) {
        verified.delete(id)
        ctx.warn('部分项目缺少可核验的公开提交历史。')
      }
    }
  }
  if (queue.length) ctx.warn('代码行数查询达到分页上限。')
  const seen = new Set()
  const ranked = []
  let additions=0, deletions=0
  for (const repo of [...verified.values()].sort((a,b)=>b.priority-a.priority || nameOrder(a,b))) {
    const row = {name:repo.name,additions:0,deletions:0,commits:0}
    for (const [sha,change] of repo.commits) {
      if (seen.has(sha)) continue
      seen.add(sha)
      row.commits++
      row.additions+=change.additions
      row.deletions+=change.deletions
    }
    if (row.commits) ranked.push(row)
    additions+=row.additions
    deletions+=row.deletions
  }
  if (projects && [...projects.values()].some(shas=>[...shas].some(sha=>!seen.has(sha)))) ctx.warn('部分检索到的提交缺少行数。')
  ranked.sort((a,b)=>b.additions+b.deletions-a.additions-a.deletions || nameOrder(a,b))
  const known = projects && (projects.size===0 || seen.size>0)
  return ctx.result(viewer.login,known ? {
    additions,deletions,commits:seen.size,projects:ranked.length,top:ranked.slice(0,10)
  } : {additions:null,deletions:null,commits:null,projects:null,top:[]},[
    '从 GitHub 公开提交搜索定位仓库，按默认分支提交历史中的作者和时间统计，同一 SHA 只计一次。',
    '新增与删除包含文档、生成文件等文本变化。跨年变基超过 31 天、未索引仓库或分页限制可能造成遗漏。'
  ])
}
