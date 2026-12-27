// GitHub commit search only covers indexed default-branch commits. Its 1,000
// result ceiling applies per query, not per account or year.
const PAGE_SIZE = 100
const AUTHENTICATED = { searches: 24, graphqlRepos: 300, restRepos: 16 }
const PUBLIC = { searches: 9, graphqlRepos: 0, restRepos: 12 }
const PRIVATE_PAGES = 150
const DAY = 86_400_000
const dateOf = ms => new Date(ms).toISOString().slice(0, 10)
const repoPath = name => '/repos/' + name.split('/').map(encodeURIComponent).join('/')
const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en')
const upstreamError = (status = 502) => Object.assign(new Error('GitHub 暂时无法返回完整数据'), { status })

function githubClient(token, signal) {
  const browser = typeof window !== 'undefined'
  if (browser && token != null) throw new Error('Browser lookup supports public data only')
  const deadline = AbortSignal.timeout(50_000)
  // A request can share its GitHub quota with other clients. Reserve locally
  // before sending, and never raise a budget on an out-of-order response.
  const budgets = new Map()
  return async (path, body, paginated = false) => {
    const signals = [deadline, AbortSignal.timeout(12_000)]
    if (signal) signals.push(signal)
    const requestSignal = AbortSignal.any(signals)
    requestSignal.throwIfAborted()
    const bucket = body ? 'graphql' : path.startsWith('/search/') ? 'search' : 'core'
    const remaining = budgets.get(bucket) ?? Infinity
    if (!remaining) throw Object.assign(upstreamError(429), { limited: true })
    budgets.set(bucket, remaining - 1)
    const response = await fetch('https://api.github.com' + path, {
      signal: requestSignal,
      redirect: 'error',
      ...(browser && {credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store'}),
      headers: browser ? {Accept:'application/vnd.github+json'} : {
        'User-Agent': 'github-year',
        'Accept': 'application/vnd.github+json',
        ...(token && { 'Authorization': 'Bearer ' + token }),
        ...(body ? { 'Content-Type': 'application/json' } : { 'X-GitHub-Api-Version': '2026-03-10' })
      },
      ...(body && { method: 'POST', body: JSON.stringify(body) })
    })
    const quota = response.headers.get('x-ratelimit-remaining')
    if (quota !== null && /^\d+$/.test(quota)) {
      budgets.set(bucket, Math.min(budgets.get(bucket), Number(quota)))
    }
    if (!response.ok) {
      const limited = response.status === 429 || response.headers.has('retry-after') || quota === '0'
      if (limited) budgets.set(bucket, 0)
      await response.body?.cancel()
      throw Object.assign(upstreamError(response.status), { limited })
    }
    if (paginated) {
      const items = await response.json()
      if (!Array.isArray(items)) throw upstreamError()
      const link = response.headers.get('link')
      // Never forward a token to an address supplied in a pagination header.
      return { items, more: link ? /rel="next"/.test(link) : items.length === PAGE_SIZE }
    }
    return response.json()
  }
}

// The HTTP handler resolves user-selected IDs against a fresh installation list.
// Validate that internal contract again before constructing any private URLs.
function checkedSelection(repos) {
  if (!Array.isArray(repos) || !repos.length || repos.length > 100) {
    throw new RangeError('请选择 1 至 100 个私有仓库')
  }
  const ids = new Set()
  const names = new Set()
  for (const repo of repos) {
    const name = repo?.full_name
    if (repo?.private !== true || !Number.isSafeInteger(repo.id) || repo.id <= 0 ||
        typeof name !== 'string' || !/^[a-z0-9_-]+\/[a-z0-9_.-]+$/i.test(name) ||
        name.endsWith('/.') || name.endsWith('/..') || typeof repo.fork !== 'boolean' ||
        (repo.language !== null && typeof repo.language !== 'string') ||
        ids.has(repo.id) || names.has(name.toLowerCase())) {
      throw new RangeError('无效的私有仓库选择')
    }
    ids.add(repo.id)
    names.add(name.toLowerCase())
  }
  return { repos, contains: repo => ids.has(repo.id) || names.has(repo.full_name.toLowerCase()) }
}

function commitIndex(login, warnings) {
  const unique = new Map()
  const ownPrefix = login.toLowerCase() + '/'
  function add(item, repo) {
    const timestamp = Date.parse(item?.commit?.author?.date)
    if (!item?.sha || !Number.isFinite(timestamp) ||
        (item.author?.login && item.author.login.toLowerCase() !== login.toLowerCase())) {
      warnings.add('已跳过无法核验的提交记录。')
      return
    }
    // A private copy must never be exposed as public through a matching SHA.
    const previous = unique.get(item.sha)
    const owned = repo.full_name.toLowerCase().startsWith(ownPrefix)
    const priority = (repo.private ? 4 : 0) + (owned ? 2 : 0) + (repo.fork === false ? 1 : 0)
    if (!previous || priority > previous.priority ||
        (priority === previous.priority && repo.id < previous.id)) {
      unique.set(item.sha, {
        timestamp, priority, id: repo.id, private: repo.private,
        name: repo.full_name, nodeId: repo.node_id, language: repo.language
      })
    }
  }
  return { unique, add }
}

async function collectPublic({ request, limits, login, year, signal, warnings, add, selection, progress }) {
  // Search a small margin on both sides in case the recorded author offset
  // and the viewer's time zone straddle New Year in opposite directions.
  const wholeYear = { from: Date.UTC(year, 0, 1) - 2 * DAY, to: Date.UTC(year + 1, 0, 2), page: 1 }
  const queue = [wholeYear]
  // The same Git object may also be indexed in imports or forks. Compare
  // GitHub's raw total against (repository, SHA), but attribute each SHA once.
  const seen = new Set()
  let expected = 0
  let minimum = 0
  let pages = 0
  progress({ stage: 'public', pages })
  async function fetchPage(range) {
    const { from, to, page } = range
    const params = new URLSearchParams({
      q: `author:${login} is:public author-date:${dateOf(from)}..${dateOf(to)}`,
      sort: 'author-date', order: 'desc', per_page: PAGE_SIZE, page
    })
    const result = await request('/search/commits?' + params)
    if (!Array.isArray(result?.items) || !Number.isInteger(result.total_count)) throw upstreamError()
    signal.throwIfAborted()
    progress({ stage: 'public', pages: ++pages })
    return { result, range }
  }

  function consume({ result, range }) {
    const { from, to, page } = range
    const { total_count: count, items } = result
    // GitHub sometimes times out with HTTP 200 and no matches. Try the two
    // halves once, within the same deadline and request budget.
    if (range === wholeYear && result.incomplete_results && !items.length) {
      minimum = count
      const middle = from + Math.ceil((to - from) / (2 * DAY)) * DAY
      queue.push({from, to:middle-DAY, page:1, half:true}, {from:middle, to, page:1, half:true})
      return
    }
    if (range === wholeYear || range.half) expected += count
    if (result.incomplete_results) warnings.add('GitHub 搜索未完成，部分提交可能缺失。')
    for (const item of items) {
      const repo = item?.repository
      if (repo?.private !== false || !repo.full_name || !item.sha || selection?.contains(repo)) {
        warnings.add('已跳过无法核验的公开提交记录。')
        continue
      }
      const key = repo.full_name + ':' + item.sha
      if (seen.has(key)) continue
      seen.add(key)
      add(item, repo)
    }

    // Breadth-first scheduling gives each period a chance even for very large
    // histories. Keep the parent page, deduplicating it against the children.
    if (count > 1000 && page === 1 && from < to) {
      const divisions = Math.min(12, Math.ceil(count / 750))
      const step = Math.ceil(((to - from) / DAY + 1) / divisions) * DAY
      for (let start = from; start <= to; start += step) {
        queue.push({ from: start, to: Math.min(start + step - DAY, to), page: 1 })
      }
    } else if (page === 1 && count > PAGE_SIZE) {
      queue.push({ from, to, page: 2, last: Math.ceil(Math.min(1000, count) / PAGE_SIZE) })
    }
  }

  // A full report already uses two private slots. Public-only reports may
  // fetch two known pages at once. Consume in order to keep results stable.
  const width = selection ? 1 : 2
  let remaining = limits.searches
  while (queue.length && remaining > 0) {
    const batch = []
    while (queue.length && batch.length < width && remaining > 0) {
      const range = queue.shift()
      batch.push(range)
      remaining--
      if (range.last && range.page < range.last) queue.push({ ...range, page: range.page + 1 })
    }
    const results = await Promise.allSettled(batch.map(fetchPage))
    signal.throwIfAborted()
    let failure
    for (const result of results) {
      if (result.status === 'fulfilled') consume(result.value)
      else if (result.reason.status === 401) throw result.reason
      else failure ??= result.reason
    }
    if (failure) {
      if (!seen.size) throw failure
      warnings.add([403, 429].includes(failure.status)
        ? 'GitHub 触发访问限制，仅统计已取得的提交。'
        : 'GitHub 检索中断，仅统计已取得的提交。')
      return
    }
  }
  if (queue.length) warnings.add('达到单份报告的检索上限，仅统计已取得的提交。')
  else if (expected !== seen.size || seen.size < minimum) warnings.add('实际取得的记录与 GitHub 搜索总数不一致，部分提交可能缺失。')
}

async function collectPrivate({ request, login, year, signal, warnings, selection, add, progress }) {
  // List commits filters by last update, not author date. Request 31 extra
  // UTC days on each side, then apply the exact local author-year below.
  // Rebases or cherry-picks outside that window may still be absent.
  const params = new URLSearchParams({
    author: login, per_page: PAGE_SIZE,
    since: dateOf(Date.UTC(year, 0, 1) - 31 * DAY) + 'T00:00:00Z',
    until: dateOf(Date.UTC(year + 1, 0, 1) + 31 * DAY) + 'T00:00:00Z'
  })
  const queue = selection.repos.map(repo => ({ repo, page: 1 }))
  let remaining = PRIVATE_PAGES
  let limited = false
  let pages = 0
  progress({ stage: 'private', pages })
  async function worker() {
    while (queue.length && remaining > 0 && !limited) {
      remaining--
      const { repo, page } = queue.shift()
      // Omit sha to use the default branch. Only the list endpoint is needed.
      const path = repoPath(repo.full_name) + '/commits?' + params + '&page=' + page
      try {
        const { items, more } = await request(path, undefined, true)
        signal.throwIfAborted()
        for (const item of items) add(item, repo)
        progress({ stage: 'private', pages: ++pages })
        // Schedule subsequent pages behind every unvisited repository.
        if (more) queue.push({ repo, page: page + 1 })
      } catch (error) {
        signal.throwIfAborted()
        if (error.status === 401) throw error
        if (error.limited) limited = true
        warnings.add(error.limited
          ? '私有仓库触发访问限制，仅统计已取得的提交。'
          : '部分私有仓库未能完整读取，可能缺少提交。')
      }
    }
  }
  await Promise.all([worker(), worker()])
  if (queue.length && !limited) warnings.add('达到私有仓库分页上限，仅统计已取得的提交。')
}

// Search returns minimal repository metadata. Query just the primary language
// in batches, using REST metadata for missing nodes or unsupported scopes.
async function fillLanguages({ request, limits, signal, warnings, progress }, repos) {
  const pending = repos.filter(repo => !repo.private && repo.language === undefined)
  const ids = pending.map(repo => repo.nodeId).filter(Boolean).slice(0, limits.graphqlRepos)
  const byName = new Map(pending.map(repo => [repo.name, repo]))
  let resolved = repos.length - pending.length
  const notify = () => progress({ stage: 'languages', repos: resolved, total: repos.length })
  notify()
  async function loadMetadata(repo) {
    const meta = await request(repoPath(repo.name))
    signal.throwIfAborted()
    if (meta.private === false && 'language' in meta) {
      repo.language = meta.language || '其他'
      resolved++
      notify()
    }
  }
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const result = await request('/graphql', {
        query: 'query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository { nameWithOwner isPrivate primaryLanguage { name } } } }',
        variables: { ids: ids.slice(i, i + 100) }
      })
      if (!Array.isArray(result?.data?.nodes)) break
      signal.throwIfAborted()
      const previous = resolved
      for (const node of result.data.nodes) {
        const repo = byName.get(node?.nameWithOwner)
        if (repo && repo.language === undefined && node.isPrivate === false && 'primaryLanguage' in node) {
          repo.language = node.primaryLanguage?.name || '其他'
          resolved++
        }
      }
      if (resolved !== previous) notify()
    }
    // Bounded batches stop dispatching on upstream failures while allowing
    // the last successful responses in the same batch to contribute.
    const fallback = pending.filter(r => r.language === undefined).slice(0, limits.restRepos)
    for (let i = 0; i < fallback.length; i += 3) {
      const results = await Promise.allSettled(fallback.slice(i, i + 3).map(loadMetadata))
      signal.throwIfAborted()
      const failures = results.filter(r => r.status === 'rejected').map(r => r.reason)
      const unauthorized = failures.find(e => e.status === 401)
      if (unauthorized) throw unauthorized
      if (failures.some(e => e.status !== 404)) break
    }
  } catch (error) {
    signal?.throwIfAborted()
    if (error.status === 401) throw error
  }
  if (pending.some(repo => repo.language === undefined)) {
    warnings.add('部分仓库的主语言未能取得，已归入“其他”。')
  }
}

function dailyHighlights(calendar) {
  const dates = Object.keys(calendar).sort()
  let busiest = null
  let streak = { days: 0, start: null, end: null }
  let length = 0
  dates.forEach((date, index) => {
    const count = calendar[date]
    if (!busiest || count > busiest.count) busiest = { date, count }
    length = Date.parse(date) - Date.parse(dates[index - 1]) === DAY ? length + 1 : 1
    if (length > streak.days) streak = { days: length, start: dates[index + 1 - length], end: date }
  })
  return { activeDays: dates.length, busiest, streak }
}

export async function buildReport({ token, publicLogin, privateRepos, year, timeZone, signal, onProgress }) {
  // Never fall back to public lookup if an authenticated request fails.
  const anonymous = token == null
  if (anonymous) {
    if (privateRepos !== undefined || typeof publicLogin !== 'string' ||
        !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i.test(publicLogin)) {
      throw new RangeError('无效的 GitHub 用户名')
    }
  } else if (typeof token !== 'string' || !token || publicLogin != null) {
    throw new RangeError('无效的授权方式')
  }
  const selection = privateRepos === undefined ? null : checkedSelection(privateRepos)
  const limits = anonymous ? PUBLIC : AUTHENTICATED
  if (!Number.isInteger(year) || year < 2008 || year > new Date().getUTCFullYear() + 1) {
    throw new RangeError('无效的报告年份')
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  })
  const stop = new AbortController()
  const active = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
  const request = githubClient(token, active)
  const progress = event => {
    active.throwIfAborted()
    onProgress?.(event)
  }
  progress({ stage: 'profile' })
  const profile = await request(anonymous ? '/users/' + publicLogin : '/user')
  if (!profile?.login) throw upstreamError()
  const user = { login: profile.login, name: profile.name || profile.login, avatarUrl: profile.avatar_url || '' }
  if (Number.isSafeInteger(profile.id)) user.id=profile.id
  if (profile.created_at && Number.isFinite(Date.parse(profile.created_at))) {
    user.joined=new Intl.DateTimeFormat('sv-SE',{timeZone}).format(new Date(profile.created_at))
  }
  for (const key of ['followers','following','public_repos']) if (Number.isSafeInteger(profile[key])) user[key]=profile[key]
  const dayStats = {}
  const lifecycle = new Map()
  const warnings = new Set()
  const months = Array(12).fill(0)
  const hours = Array(24).fill(0)
  const calendar = {}
  const projects = new Map()
  const now = Date.now()
  let totalCommits = 0
  let latest = null
  let latestRank = -1

  const { unique, add } = commitIndex(user.login, warnings)
  const context = { request, limits, login: user.login, year, signal: active, warnings, add, selection, progress }
  if (selection) {
    try {
      // Start private work first and reserve an independent slot for search.
      await Promise.all([
        collectPrivate(context),
        collectPublic(context).catch(error => {
          active.throwIfAborted()
          if (error.status === 401) throw error
          warnings.add([403, 429].includes(error.status)
            ? '公开提交搜索触发访问限制，仅统计已取得的提交。'
            : '未能完成公开提交搜索，仅统计已取得的提交。')
        })
      ])
    } catch (error) {
      stop.abort()
      throw error
    }
  } else {
    await collectPublic(context)
  }
  active.throwIfAborted()
  for (const { name, nodeId, language, timestamp, private: isPrivate } of unique.values()) {
    if (timestamp > now) continue
    const local = Object.fromEntries(formatter.formatToParts(timestamp).map(part => [part.type, part.value]))
    if (Number(local.year) !== year) continue
    const date = `${local.year}-${local.month}-${local.day}`
    const hour = Number(local.hour)
    const clock = local.hour+':'+local.minute
    const day=dayStats[date]??={first:clock,last:clock,projects:new Set(),night:0}
    if (clock<day.first) day.first=clock
    if (clock>day.last) day.last=clock
    if (hour<4) day.night++
    day.projects.add(name)
    if (!lifecycle.has(name)) lifecycle.set(name,new Set())
    lifecycle.get(name).add(date)
    totalCommits++
    months[local.month - 1]++
    hours[hour]++
    calendar[date] = (calendar[date] ?? 0) + 1
    if (!projects.has(name)) {
      projects.set(name, { name, nodeId, language, private: isPrivate, count: 0 })
    }
    projects.get(name).count++
    // 04:00 is the start of a new working day for ranking only. The displayed
    // date, contribution calendar and streak still use civil midnight.
    const rank = ((hour + 20) % 24) * 3600 + local.minute * 60 + Number(local.second)
    if (rank > latestRank || (rank === latestRank && date < latest.date)) {
      latestRank = rank
      latest = { date, time: local.hour + ':' + local.minute, repo: name, private: isPrivate }
    }
  }

  // Failed searches must not be presented as a genuinely empty year.
  if (!totalCommits && warnings.size) throw Object.assign(upstreamError(), { incomplete:true })
  const ranked = [...projects.values()].sort(byCount)
  await fillLanguages(context, ranked)
  progress({ stage: 'summary' })
  const totals = new Map()
  const repos = ranked.map(({ name, language, count, private: isPrivate }) => {
    language ||= '其他'
    totals.set(language, (totals.get(language) || 0) + count)
    return { name, language, count, private: isPrivate }
  })
  const languages = [...totals].map(([name, count]) => ({ name, count })).sort(byCount)
  for (const day of Object.values(dayStats)) day.projects=day.projects.size
  const activity = [...lifecycle].map(([name,days])=>{
    const dates=[...days].sort()
    let gap=0,resumed=null
    for(let i=1;i<dates.length;i++){
      const interval=(Date.parse(dates[i])-Date.parse(dates[i-1]))/DAY-1
      if(interval>gap){gap=interval;resumed=dates[i]}
    }
    return {name,first:dates[0],last:dates.at(-1),days:dates.length,gap,resumed}
  })
  return {
    dayStats,activity,observedAt:new Date(now).toISOString(),
    year, timeZone, user, mode: selection ? 'full' : 'public',
    privateRepoCount: repos.filter(repo => repo.private).length,
    totalCommits, ...dailyHighlights(calendar), latest,
    repoCount: repos.length, repos, languages, months, hours, calendar,
    partial: warnings.size > 0, warnings: [...warnings]
  }
}
