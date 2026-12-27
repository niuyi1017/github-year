const key = 'github-year-language'
export function languagePreference(query) {
  if (['en','zh'].includes(query)) return query
  try {
    const saved = localStorage.getItem(key)
    if (['en','zh'].includes(saved)) return saved
  } catch { /* Some browsers block storage when opening the offline edition. */ }
}

// Static sites, the offline demo and local servers have no network region.
function validZone(zone) {
  if (!zone) return
  try {
    new Intl.DateTimeFormat('en',{timeZone:zone})
    return zone
  } catch { /* The server and browser may have different time zone data. */ }
}

export function regionDefaults(region, deviceZone=Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const device=validZone(deviceZone)
  const mainland=region?.lang==='zh' || (!region && ['Asia/Shanghai','Asia/Urumqi','Asia/Chongqing','PRC'].includes(device))
  if (mainland) return {lang:'zh',timeZone:'Asia/Shanghai'}
  return {lang:'en',timeZone:validZone(region?.timeZone) || device || 'UTC'}
}

export function rememberLanguage(lang) {
  try { localStorage.setItem(key,lang) } catch {}
}

const englishWarnings = [
  [/安装权限不符/, 'An installation was skipped because it did not have exactly read-only Contents and Metadata permissions.'],
  [/没有可用的安装/, 'No eligible installations found.'],
  [/暂停使用/, 'An installation is suspended or its status could not be verified.'],
  [/核实应用身份/, 'An installation could not be matched to this GitHub App.'],
  [/安装已失效|安装列表未读完/, 'Some installations were unavailable or could not be listed.'],
  [/没有可读取的私有仓库/, 'The app has no private repositories you can read.'],
  [/没有读取权限|仓库信息不完整/, 'Some repositories were inaccessible or missing required information.'],
  [/仓库列表/, 'The list is incomplete. Refresh it to check availability.'],
  [/主语言/, 'Repositories with no language information are grouped under Other.'],
  [/无法核验/, 'Some commits could not be verified and were skipped.'],
  [/访问限制/, 'GitHub rate-limited the request. Only retrieved commits are included.'],
  [/分页上限|检索上限/, 'The report reached the page limit. Some commits are missing.'],
  [/私有仓库/, 'Some private repositories could not be read in full.']
]
export function warningsText(list,lang) {
  if (lang==='zh') return list.join('')
  return [...new Set(list.map(w=>englishWarnings.find(([re])=>re.test(w))?.[1] ||
    'GitHub returned incomplete results. Some commits may be missing.'))].join(' ')
}

const errors = {
  denied:['你取消了 GitHub 授权，随时可以重新连接。','GitHub authorization was canceled. You can reconnect at any time.'],
  state:['授权链接已过期或与当前浏览器不匹配，请重新开始。','The sign-in link expired or was opened in a different browser. Please start again.'],
  scope:['应用继承了额外权限。请在 GitHub 撤销旧授权后重新连接。','This app inherited extra permissions. Revoke the previous grant in GitHub and reconnect.'],
  oauth:['GitHub 授权未完成，请稍后重试。','Authorization did not finish. Please try again.'],
  unconfigured:['此站点尚未启用 GitHub 登录。可以先体验示例报告。','GitHub sign-in is unavailable here. You can still try the demo.'],
  app_unconfigured:['此站点尚未启用私有仓库功能。','Private repositories are unavailable on this site.'],
  offline:['暂时无法连接年报服务。请检查网络后再试。','Could not reach the report service. Check your connection and retry.'],
  browser_unsupported:['当前浏览器版本较旧，请在新版浏览器中打开年报。','Please open your recap in an up-to-date browser.'],
  guest_network:['浏览器暂时无法读取 GitHub 的公开数据。请检查网络后重试。','Your browser could not load public data from GitHub. Check your connection and retry.'],
  login:['请输入有效的 GitHub 用户名。','Enter a valid GitHub username.'],
  unauthorized:['登录已过期，请重新连接 GitHub。','Your session has expired. Please reconnect to GitHub.'],
  full_required:['请先授权访问私有仓库。','Connect the GitHub App to include private repositories.'],
  rate_limit:['GitHub 暂时限制了请求，请稍后重试。','GitHub rate-limited this request. Please try again later.'],
  busy:['已有请求正在处理，请稍后重试。','Another request is in progress. Please try again later.'],
  user_not_found:['找不到该 GitHub 用户，请检查用户名。','GitHub could not find that username. Check the spelling.'],
  selection_changed:['访问权限发生变化，请刷新并重新选择仓库。','Access has changed. Refresh the list and select your repositories again.'],
  selection:['请选择 1 至 100 个不同的私有仓库。','Choose between 1 and 100 distinct private repositories.'],
  timeout:['GitHub 响应超时，请稍后再试。','GitHub took too long to respond. Please try again.'],
  incomplete:['GitHub 没有返回完整记录，暂时无法确认这一年的提交。请稍后重试。','GitHub returned incomplete results. We couldn’t verify your commits for the year. Please try again later.'],
  github:['无法读取 GitHub 数据，请稍后重试。','Could not retrieve your GitHub data. Please try again.'],
  exists:['已有本地配置，请按项目说明手动接入。','A local configuration already exists. Follow the manual setup guide.'],
  setup:['无法启动注册向导，请检查 4179 端口。','The setup wizard could not start. Check local port 4179.']
}
export function errorText(code,lang,serverText) {
  if (lang==='zh' && serverText) return serverText
  const pair = Object.hasOwn(errors,code) ? errors[code] : errors.offline
  return pair[lang==='en'?1:0]
}
