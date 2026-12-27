// The two user-token endpoints restrict results to the user's access AND the
// app installation's access. Never substitute an installation-only token.
const MAX_INSTALLATION_PAGES = 5
const MAX_REPOSITORY_PAGES = 50
const validId = id => Number.isSafeInteger(id) && id > 0
const failure = (status = 502) => Object.assign(new Error('无法读取 GitHub App 授权范围。'), { status })

async function readPage({ token, signal, fetchImpl }, path, page, key) {
  signal?.throwIfAborted()
  const timeout = AbortSignal.timeout(12_000)
  const url = `https://api.github.com${path}?per_page=100&page=${page}`
  let response
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        'User-Agent': 'github-year',
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2026-03-10',
      },
    })
    if (response.status !== 200) {
      await response.body?.cancel()
    } else {
      const data = await response.json()
      signal?.throwIfAborted()
      if (Array.isArray(data?.[key]) && Number.isSafeInteger(data.total_count) && data.total_count >= 0) {
        return { rows: data[key], total: data.total_count }
      }
    }
  } catch {
    signal?.throwIfAborted()
    // Transport errors, invalid JSON and upstream messages may contain private data.
    throw failure()
  }
  if (key === 'repositories' && response.status === 404) return null
  throw failure([401, 403, 429].includes(response.status) ? response.status : 502)
}

function allowInstallation(item, appSlug, warnings) {
  if (!validId(item?.id) || item.app_slug !== appSlug) {
    warnings.add('已跳过无法核实应用身份的安装。')
    return false
  }
  if (item.suspended_at !== null || item.suspended_by != null) {
    warnings.add('已跳过暂停使用或状态不明的安装。')
    return false
  }
  const permissions = item.permissions
  if (permissions?.metadata !== 'read' || permissions.contents !== 'read' || Object.keys(permissions).length !== 2) {
    warnings.add('部分安装权限不符。仅接受 Metadata 和 Contents 两项只读权限。')
    return false
  }
  return true
}

function pickRepo(repo, warnings) {
  if (repo?.private !== true) return
  if (repo.permissions?.pull === false) {
    warnings.add('已跳过没有读取权限的仓库。')
    return
  }
  const { id, full_name, fork, language } = repo
  if (!validId(id) || typeof full_name !== 'string' ||
      !/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(full_name) || typeof fork !== 'boolean') {
    warnings.add('部分仓库信息不完整，已跳过。')
    return
  }
  return { id, full_name, private: true, fork, language: typeof language === 'string' ? language : null }
}

export async function listPrivateRepos({ token, appSlug, signal, fetchImpl = fetch }) {
  if (typeof token !== 'string' || !token.trim()) throw failure(401)
  if (typeof appSlug !== 'string' || !appSlug.trim() || appSlug.trim() !== appSlug) throw failure(403)
  const client = { token, signal, fetchImpl }
  const warnings = new Set()
  const ids = new Set()
  const repos = new Map()
  let seen = 0
  for (let page = 1; page <= MAX_INSTALLATION_PAGES; page++) {
    const { rows, total } = await readPage(client, '/user/installations', page, 'installations')
    for (const item of rows) {
      if (allowInstallation(item, appSlug, warnings)) ids.add(item.id)
    }
    seen += rows.length
    if (seen >= total) break
    if (!rows.length || page === MAX_INSTALLATION_PAGES) {
      warnings.add('安装列表未读完，每次最多查看 5 页安装。')
      break
    }
  }
  if (!ids.size) warnings.add('暂时没有可用的安装，请确认 GitHub App 已安装并获授权。')

  let remaining = MAX_REPOSITORY_PAGES
  for (const id of ids) {
    const selected = []
    let count = 0
    for (let page = 1; ; page++) {
      if (!remaining) {
        warnings.add('仓库列表已达到 50 页上限，部分仓库未显示。')
        break
      }
      remaining--
      const result = await readPage(client, `/user/installations/${id}/repositories`, page, 'repositories')
      if (!result) {
        // An installation disappeared between requests. Discard all its earlier pages.
        ids.delete(id)
        selected.length = 0
        warnings.add('部分安装已失效或没有访问权限，请重新确认授权。')
        break
      }
      for (const item of result.rows) {
        const repo = pickRepo(item, warnings)
        if (repo) selected.push(repo)
      }
      count += result.rows.length
      if (count >= result.total) break
      if (!result.rows.length) {
        warnings.add('仓库列表在读取时发生变化，请刷新后重试。')
        break
      }
    }
    for (const repo of selected) repos.set(repo.id, repo)
  }
  if (ids.size && !repos.size) warnings.add('可用安装下没有可读取的私有仓库，请检查仓库选择和访问权限。')
  return { repos: [...repos.values()], warnings: [...warnings], installations: ids.size }
}
