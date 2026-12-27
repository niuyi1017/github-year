// Nine rows of square pixels per digit. Reuse the same lettering for every year.
const glyphs = [
  [126,255,231,231,231,231,231,255,126],
  [24,56,120,56,56,56,56,127,127],
  [126,255,231,7,62,124,224,255,255],
  [254,255,7,62,62,7,231,255,126],
  [14,30,62,110,206,255,255,14,14],
  [255,255,224,254,255,7,231,255,126],
  [62,126,224,254,255,231,231,255,126],
  [255,255,7,14,28,56,112,112,112],
  [126,255,231,126,126,231,231,255,126],
  [126,255,231,231,255,127,7,126,124]
]
export function yearPath(year) {
  let path = ''
  for (const [i, char] of [...String(year)].entries()) {
    glyphs[Number(char)].forEach((mask, y) => {
      for (let x = 0; x < 8; x++) {
        if (mask & (128 >> x)) path += `M${i*9+x} ${y}h1v1h-1z`
      }
    })
  }
  return path
}

export function displayYear(year) {
  const path = yearPath(year)
  document.querySelector('#digits').innerHTML = `<svg role="img" aria-label="${year}" class="numbers" viewBox="0 0 35 9" shape-rendering="crispEdges">
    <defs><linearGradient id="sunshine" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#ffefad"/><stop offset=".11" stop-color="#ffefad"/>
      <stop offset=".11" stop-color="#ffe387"/><stop offset=".55" stop-color="#ffdb75"/>
      <stop offset=".55" stop-color="#ffd069"/><stop offset=".88" stop-color="#ffc863"/>
      <stop offset=".88" stop-color="#ffa652"/>
    </linearGradient></defs>
    <path fill="url(#sunshine)" d="${path}"/></svg>` +
    [1,2,3].map(i => `<svg class="shine s${i}" viewBox="0 0 11 11" aria-hidden="true"><use href="#star"/></svg>`).join('')
}

export function starlight() {
  const sky = document.getElementById('stars')
  let seed = 42
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (let n = 0; n < 65; n++) {
    const el = document.createElement('i')
    const glint = n % 9 === 0
    let x = rand() * 94 + 3
    let y = rand() * 51
    if (x < 45 && y > 16) continue
    if (glint) el.className = 'glint'
    const size = glint ? 9 + n % 8 : n % 3 + 1
    Object.assign(el.style,{left:x+'%',top:y+'%',width:size+'px',height:size+'px',animationDelay: -rand()*6+'s',animationDuration: (2+rand()*4)+'s'})
    sky.append(el)
  }
}
