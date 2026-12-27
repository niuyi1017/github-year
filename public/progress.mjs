// Streaming is optional: JSON is still supported by old servers and API clients.
export async function reportResponse(response, progress) {
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    return {status:response.status, data:await response.json()}
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    while (true) {
      const {value,done} = await reader.read()
      buffer += decoder.decode(value,{stream:!done})
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        const message = JSON.parse(line)
        if (message.type==='progress') progress(message)
        else if (message.type==='report' || message.type==='error') return message
      }
      if (done) throw new Error('Incomplete response')
    }
  } finally {
    await reader.cancel().catch(()=>{})
  }
}

export function loadingView(t) {
  return `<div class="working">
    <svg aria-hidden="true" viewBox="0 0 180 63" shape-rendering="crispEdges">
      <g fill="#ffe08d">
        <path d="M26 20h2v4h4v2h-4v4h-2v-4h-4v-2h4zM147 5h2v4h4v2h-4v4h-2v-4h-4V9h4z"/>
        <path class="flicker" d="M156 41h2v3h3v2h-3v3h-2v-3h-3v-2h3zM41 5h3v3h-3zM11 42h2v2h-2z"/>
      </g>
      <g class="typing-cat">
        <path d="M60 32V9h4V5h4v4h5v4h6v3h23v-3h5V9h5V5h4v4h4v23h4v13H56V32z" fill="#090b2c"/>
        <path fill="#f89398" d="M64 14h4v4h5v4h-9zm52 0h-4v4h-5v4h9z"/>
        <path fill="#ffcf75" class="cat-eyes" d="M73 26h6v9h-6zm28 0h6v9h-6z"/>
        <path fill="#fc8c91" d="M88 33h5v3h-5z"/>
        <path fill="#f6806d" d="M53 30h4V19h4v22h-8zm74 0h-4V19h-4v22h8z"/>
      </g>
      <path fill="#bfb6fd" d="M49 39h78v17h7v4H46v-4h3z"/>
      <path fill="#796ec9" d="M49 43h78v13H49z"/>
      <path fill="#ffe3a0" d="M84 46h5v2h2v-2h5v5h-3v2h-2v2h-2v-2h-2v-2h-3z"/>
      <path fill="#716fca" d="M22 60h135v2H22z"/>
    </svg>
    <div id="stage" role="status">${t('正在连接 GitHub','Connecting to GitHub')}</div>
    <div class="loader"></div><div id="actual"></div>
    <button class="minor" data-action="close">${t('取消生成','Cancel')}</button></div>`
}

export function progressDisplay(t, root) {
  const counts = {}
  const stage = root.querySelector('#stage')
  const actual = root.querySelector('#actual')
  return event => {
    if (!stage.isConnected) return
    const name = event.stage
    const titles = {
      profile:t('正在确认你的 GitHub 身份','Checking your GitHub profile'),
      permissions:t('正在核对仓库权限','Verifying access to your repositories'),
      public:t('正在读取提交记录','Reading your commits'),
      private:t('正在读取提交记录','Reading your commits'),
      languages:t('正在识别项目的主要语言','Finding the main languages'),
      summary:t('正在寻找最忙的一天和最晚的提交','Finding your busiest day and latest night')
    }
    stage.textContent = titles[name] || titles.public
    if (Number.isInteger(event.pages)) counts[name] = event.pages
    if (name==='languages') {
      actual.textContent = t(`已识别 ${event.repos} / ${event.total} 个仓库`,`${event.repos} of ${event.total} repositories checked`)
    } else if (Object.keys(counts).length) {
      actual.textContent = ['public','private'].filter(k=>k in counts).map(k=>{
        const label = k==='public' ? t('公开','Public') : t('私有','Private')
        return t(`${label}记录 ${counts[k]} 页`,`${label} · ${counts[k]} ${counts[k]===1?'page':'pages'}`)
      }).join('   /   ')
    } else actual.textContent=''
  }
}
