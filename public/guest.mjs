// The static build supplies the same report engine as the Node service.
// Only a public login can reach this path. Never accept a GitHub token.
export async function guestReport(options, load = () => import('./report.mjs')) {
  const {login,year,timeZone,signal,onProgress} = options
  if (options.token !== undefined || options.privateRepos !== undefined ||
      typeof login !== 'string' || !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i.test(login)) {
    return {error:'login'}
  }
  if (!AbortSignal.any || !AbortSignal.timeout || !AbortSignal.prototype.throwIfAborted) {
    return {error:'browser_unsupported'}
  }
  try {
    signal?.throwIfAborted()
    const {buildReport} = await load()
    signal?.throwIfAborted()
    const data = await buildReport({publicLogin:login,year,timeZone,signal,onProgress})
    return {data}
  } catch (error) {
    if (signal?.aborted) throw error
    if (error.status===404) return {error:'user_not_found'}
    if (error.status===429 || error.status===403) return {error:'rate_limit'}
    if (error.name==='TimeoutError') return {error:'timeout'}
    if (error.incomplete) return {error:'incomplete'}
    return {error:'guest_network'}
  }
}
