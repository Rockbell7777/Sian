// Playwright serializes this one function into the isolated preview frame.
// It needs no access to the editor window, bindings, project path or cookies.
export async function captureDocument(doc=document,{external=false}={}) {
  doc??=document
  if (external && (!/^https?:$/.test(location.protocol) || !['localhost','127.0.0.1','[::1]'].includes(location.hostname) ||
    window.top!==window || location.username || location.password)) throw new Error('로컬 앱을 연 탭에서만 쓸 수 있어요.')
  const passive = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; base-uri 'none'; form-action 'none'"
  function inlineAsset(url, base) {
    try {
      const absolute = new URL(url, base)
      if (absolute.protocol === 'data:' || absolute.origin !== location.origin) return url
      return absolute.href
    } catch { return url }
  }

  async function dataUrl(url) {
    const response = await fetch(url,{signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
    if (!response.ok) return ''
    const blob = await response.blob()
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(reader.error)
      reader.onload = () => resolve(reader.result)
      reader.readAsDataURL(blob)
    })
  }

  function freezeAnimations(doc) {
    const active = new Map()
    const pseudo = new Map()
    for (const a of doc.getAnimations()) {
      const node = a.effect?.target
      if (!node || !a.effect.getKeyframes) continue
      if (a.effect.pseudoElement) {
        const part=a.effect.pseudoElement
        if (part==='::before' || part==='::after') {
          const props=pseudo.get(node)??new Set()
          props.add(part)
          pseudo.set(node,props)
        }
        continue
      }
      // A short entrance may still be on its first translucent frame. The
      // passive copy has animations disabled, so let its open styles settle
      // without seeking the live animation or advancing the rest of the game.
      const timing = a.effect.getComputedTiming()
      const frames = a.effect.getKeyframes()
      const dialog = node.closest('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"],:popover-open')
      const settle = dialog && timing.iterations===1 && timing.endTime<=500 && a.playbackRate>0 &&
        (node===dialog || frames.some(f=>f.opacity!==undefined))
      const last = settle && ['both','forwards'].includes(timing.fill) ?
        frames.find(f=>f.computedOffset===(timing.direction==='reverse' ? 0 : 1)) : null
      const styles = doc.defaultView.getComputedStyle(node)
      const props = active.get(node) ?? new Map()
      for (const frame of frames) {
        for (const prop of Object.keys(frame)) {
          if (['offset', 'computedOffset', 'easing', 'composite'].includes(prop)) continue
          const key = prop.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
          const v = settle ? last?.[prop] : styles.getPropertyValue(key)
          if (v) props.set(key, v)
        }
      }
      active.set(node, props)
    }
    return {active,pseudo}
  }

  // Gather all visible state synchronously before waiting for image/font conversions.
  const win = doc.defaultView
  const heading=[...doc.querySelectorAll('dialog[open] :is(h1,h2),[role="dialog"] :is(h1,h2),main h1,h1')]
    .filter(el=>el.getClientRects().length && el.checkVisibility({visibilityProperty:true,opacityProperty:true}))
  const screen=(heading.find(el=>el.closest('dialog,[role="dialog"]'))||heading[0])?.innerText?.replace(/\s+/g,' ').trim().slice(0,80)
  const root = doc.documentElement.cloneNode(true)
  const from = doc.querySelectorAll('*')
  const to = [root, ...root.querySelectorAll('*')]
  const {active:animated,pseudo} = freezeAnimations(doc)
  const pseudoStyles=[]
  let svgLayers=0
  const scroll = []
  const dialogs = []
  const assets = new Map()
  const warnings = []
  const scrollX = win.scrollX, scrollY = win.scrollY
  const width=win.innerWidth,height=win.innerHeight
  const viewport=doc.documentElement
  let gutter=win.innerWidth>viewport.clientWidth || win.innerHeight>viewport.clientHeight
  let scrollable=viewport.scrollHeight>win.innerHeight || viewport.scrollWidth>win.innerWidth
  const base = doc.baseURI
  function embed(src,relativeTo=base) {
    if (!src || src.startsWith('data:') || src.startsWith('#')) return src
    const url = inlineAsset(src, relativeTo)
    if (!url.startsWith(location.origin + '/') && !url.startsWith('blob:' + location.origin)) return ''
    if (external && /[?#]/.test(url)) return ''
    if (!assets.has(url)) assets.set(url, {mark: '__sian_asset_' + assets.size + '__'})
    return assets.get(url).mark
  }
  // Inline SVG data URLs may themselves contain url(#gradient) and quote characters.
  const rewrite = (css,relativeTo=base) => css.replace(/url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\s*\)/gi,
    (full,dq,sq,raw) => {
      const url = (dq ?? sq ?? raw).trim()
      if (url.startsWith('data:') || url.startsWith('#')) return full
      return 'url("' + embed(url,relativeTo) + '")'
    })
  function sheetText(sheet,depth=0) {
    if (depth>10) return ''
    return [...sheet.cssRules].map(rule=>{
      if (rule.type===3) {
        if (!rule.styleSheet) return ''
        const nested=sheetText(rule.styleSheet,depth+1)
        return rule.media.length?'@media '+rule.media.mediaText+'{'+nested+'}':nested
      }
      return rewrite(rule.cssText,sheet.href || base)
    }).join('\n').replace(/<\/style/gi,'<\\/style')
  }
  for (let i=0; i<from.length; i++) {
    const src = from[i], dst = to[i], tag = src.localName.toLowerCase()
    if (external) {
      // A removed subtree must not initiate any asset reads. Preserve style
      // sheets and SVG symbols that are referenced from visible elements.
      if (!root.contains(dst)) continue
      if (src.hidden || tag==='input' && src.type==='hidden' || tag==='dialog' && !src.open ||
          (src.parentElement?.matches('details:not([open])') && tag!=='summary') ||
          (src instanceof HTMLElement && tag!=='style' && tag!=='link' && doc.body.contains(src) &&
           win.getComputedStyle(src).display==='none')) {
        dst.remove()
        continue
      }
    }
    if (['script','iframe','frame','object','embed','base','noscript','audio','video','source','track','template'].includes(tag) ||
        (tag === 'meta' && !src.hasAttribute('charset'))) {
      dst.remove()
      continue
    }
    if (tag === 'link' || tag === 'style') {
      if (src.sheet && !src.sheet.disabled) {
        try {
          const style = doc.createElement('style')
          style.textContent = sheetText(src.sheet)
          if (src.media) style.setAttribute('media', src.media)
          dst.replaceWith(style)
        } catch { dst.remove(); warnings.push('일부 스타일을 읽을 수 없어요.') }
      } else dst.remove()
      continue
    }
    for (const a of [...dst.attributes]) {
      const key = a.name.toLowerCase()
      if (external && (key.startsWith('data-') || /^(?:nonce|value|autocomplete|integrity|form|name|srcset|srcdoc|crossorigin|referrerpolicy|poster|dirname|placeholder|cite|itemid|resource|about)$/.test(key))) dst.removeAttribute(a.name)
      if (key.startsWith('on') || key.startsWith('data-sian') || key==='srcset' || key==='xlink:href' && !a.value.startsWith('#') || ['srcdoc','srcset','nonce','integrity','autofocus','action','formaction','ping','contenteditable'].includes(key) ||
          (key === 'href' && !a.value.startsWith('#')) || (key === 'src' && tag !== 'img')) dst.removeAttribute(a.name)
    }
    const field=(tag==='input'||tag==='textarea') && !['password','hidden','file'].includes(src.type) &&
      !/(password|one-time-code|cc-)/i.test(src.getAttribute('autocomplete'))
    if (external && field && src.placeholder) dst.setAttribute('placeholder',src.placeholder)
    // Retain :any-link styling and whole-link selection without copying
    // a navigation target, query string or download into the passive scene.
    if (tag==='a' && src.hasAttribute('href')) {
      dst.setAttribute('href','#')
      for (const attr of ['target','download','attributionsrc']) dst.removeAttribute(attr)
    }
    dst.setAttribute('data-sian', String(i))
    if (!gutter && src!==viewport && src.clientWidth && src.clientHeight &&
        (src.scrollHeight>src.clientHeight || src.scrollWidth>src.clientWidth)) {
      const style=win.getComputedStyle(src)
      if (/(auto|scroll)/.test(style.overflow) && style.scrollbarWidth!=='none') {
        scrollable=true
        const borders=(a,b)=>parseFloat(style[a])+parseFloat(style[b])
        gutter=src.offsetWidth-src.clientWidth-borders('borderLeftWidth','borderRightWidth')>1 ||
          src.offsetHeight-src.clientHeight-borders('borderTopWidth','borderBottomWidth')>1
      }
    }
    if (src.scrollTop || src.scrollLeft) scroll.push([i,src.scrollLeft,src.scrollTop])
    if (tag === 'dialog' && src.matches(':modal')) dialogs.push(i)
    if (tag === 'input') {
      dst.removeAttribute('value')
      if (!external && field) dst.setAttribute('value',src.value)
      // A dirty input keeps its live value in the clone after removal, even
      // when an app has mirrored a changed time back to its HTML attribute.
      if (external && field && src.type==='time' && !dst.value && src.defaultValue && src.defaultValue===src.value)
        dst.setAttribute('value',src.defaultValue)
      dst.toggleAttribute('checked',!external && src.checked)
    }
    if (tag === 'textarea') dst.textContent = external?'':src.value
    if (external && src.hasAttribute('contenteditable')) dst.replaceChildren()
    if (tag === 'option') dst.toggleAttribute('selected',!external && src.selected)
    if (tag === 'img') {dst.removeAttribute('loading');dst.setAttribute('src',embed(src.currentSrc || src.src))}
    if (tag === 'image' && src.href?.baseVal) dst.setAttribute('href',embed(src.href.baseVal))
    if (tag === 'canvas' && src.width && src.height) {
      try {
        // Without scripts a canvas shows fallback content instead of its
        // intrinsic bitmap. Preserve the actual CSS size, even in flex rows.
        const css=win.getComputedStyle(src)
        for (const key of ['width','height']) if (css[key].endsWith('px')) dst.style.setProperty(key,css[key],'important')
        if (css.display==='inline') dst.style.setProperty('display','inline-block','important')
        dst.setAttribute('data-sian-canvas',src.toDataURL('image/png'))
      } catch { warnings.push('캔버스 일부를 복사하지 못했어요.') }
    }
    if (animated.has(src)) {
      const properties=animated.get(src)
      for (const [key,v] of properties) dst.style.setProperty(key, v, 'important')
      // Chromium rasterizes animated SVG parts on separate layers. Keep their
      // sampling when motion stops, with a cap for heavily animated documents.
      if (src.ownerSVGElement && properties.has('transform') && svgLayers++<24 && win.getComputedStyle(src).willChange==='auto') {
        dst.style.setProperty('will-change','transform','important')
      }
    }
    for (const part of pseudo.get(src)??[]) {
      // Only computed numeric values, never arbitrary keyframe declarations.
      const {transform,opacity}=win.getComputedStyle(src,part)
      if (/^(none|matrix(3d)?\([0-9eE., +\-]+\))$/.test(transform) && /^[0-9.eE+\-]+$/.test(opacity)) {
        pseudoStyles.push('[data-sian="'+i+'"]'+part+'{transform:'+transform+'!important;opacity:'+opacity+'!important}')
      }
    }
    const inline = dst.getAttribute('style')
    if (inline?.includes('url(')) dst.setAttribute('style',rewrite(inline))
  }
  if (external) {
    // Keep only the display copy, without comments or hidden application state.
    const walker=doc.createTreeWalker(root,NodeFilter.SHOW_COMMENT)
    const comments=[]
    while (walker.nextNode()) comments.push(walker.currentNode)
    for (const comment of comments) comment.remove()
  }
  const head = root.querySelector('head')
  const csp = doc.createElement('meta')
  csp.httpEquiv = 'Content-Security-Policy'
  csp.content = passive
  head.prepend(csp)
  const stop = doc.createElement('style')
  stop.textContent = '*,*::before,*::after,*::backdrop{transition:none!important;animation:none!important;scroll-behavior:auto!important;scroll-snap-type:none!important;overflow-anchor:none!important;caret-color:transparent!important}'
  stop.textContent+=pseudoStyles.join('')
  head.append(stop)
  let html = '<!doctype html>' + root.outerHTML
  await Promise.all([...assets].map(async ([url, info]) => {
    try { info.src = await dataUrl(url) } catch { info.src = '' }
    if (!info.src) warnings.push('일부 이미지를 복사하지 못했어요.')
  }))
  for (const {mark,src} of assets.values()) html = html.replaceAll(mark, () => src)
  const snapshot={html, screen, scroll, dialogs, scrollX, scrollY, overlayScrollbars:scrollable && !gutter, warnings:[...new Set(warnings)]}
  if (!external) return snapshot
  // Never copy path segments, query strings or fragments from a signed-in tab.
  if (html.length>40_000_000) throw new Error('장면이 너무 커요. 창 크기를 줄여 주세요.')
  return {origin:location.origin,width,height,snapshot}
}
