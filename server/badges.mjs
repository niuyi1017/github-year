// A user explicitly requests their own visible badges. Do not give the web
// page an API token, accept external URLs or return raw HTML to the browser.
export function parseBadges(html) {
  const cards=new Map()
  for (const [img] of html.matchAll(/<img\b[^>]{1,2048}>/gi)) {
    const label=img.match(/\balt=["']Achievement: ([A-Za-z0-9 ._+!&-]{1,80})["']/i)?.[1]
    if (!label || !/\bachievement-badge-card\b/.test(img)) continue
    const level=img.match(/-(bronze|silver|gold|default)-[\da-f]{6,}\./i)?.[1]||'default'
    cards.set(label,{name:label,level})
  }
  if (!cards.size) return {available:false,badges:[]}
  return {available:true,badges:[...cards.values()].slice(0,100)}
}

export async function buildBadges({token,signal,fetchImpl=fetch}) {
  const profile=await fetchImpl('https://api.github.com/user',{signal,redirect:'error',headers:{
    'User-Agent':'github-year',Accept:'application/vnd.github+json',Authorization:'Bearer '+token
  }})
  if(!profile.ok) throw Object.assign(new Error('profile'),{status:profile.status})
  const {login}=await profile.json()
  if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(login||'')) throw new Error('profile')
  const page=await fetchImpl('https://github.com/'+login+'?tab=achievements',{
    signal,redirect:'error',credentials:'omit',headers:{Accept:'text/html','Accept-Language':'en','User-Agent':'github-year'}
  })
  if(!page.ok || !page.headers.get('content-type')?.includes('text/html')) throw new Error('badges')
  const blocks=[]
  let total=0
  for await (const part of page.body) {
    total+=part.length
    if(total>1_500_000) throw new Error('size')
    blocks.push(part)
  }
  return {login,...parseBadges(Buffer.concat(blocks).toString())}
}
