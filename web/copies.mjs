import {dimensions,round} from './geometry.mjs'
import {anchor} from './drawing.mjs'

export const firstCopy=100_000_000
// Copies store only the original element id and the placement. The passive
// snapshot is the only source of pixels. Clipboard contents are never parsed.
export function copySpec(node,edit,box) {
  const base={...edit,note:''}
  if (edit.drawing) return base
  const source=edit.copyOf??edit.id
  return {...base,box,copyOf:source,
    scroll:anchor(node.ownerDocument,[box.x+box.w/2,box.y+box.h/2]),
    dx:0,dy:0,sx:1,sy:1}
}
export function copies(doc,map) {
  const cache=new Map()
  const win=doc.defaultView
  function make(source,id) {
    // A shadow tree keeps ids, input radio groups, and structural selectors
    // in the duplicate from changing the source layout or the inspected page.
    const host=doc.createElement('div')
    host.dataset.sian=String(id)
    host.isCopy=true
    host.style.cssText='all:initial!important;display:block!important;position:fixed!important;left:0!important;top:0!important;z-index:2147483500!important;transform-origin:0 0!important;pointer-events:auto!important'
    const root=host.attachShadow({mode:'closed'})
    const copy=source.cloneNode(true)
    const elements=[source,...source.querySelectorAll('*')]
    const clones=[copy,...copy.querySelectorAll('*')]
    const pseudos=[]
    const offsets=[]
    for (const [i,el] of elements.entries()) {
      const dest=clones[i]
      dest.removeAttribute('data-sian')
      dest.removeAttribute('autofocus')
      if (dest.matches('style,link,script')) {dest.remove();continue}
      if (!dest.style) continue
      // Frozen canvas pixels are CSS backgrounds installed by mount(). Keep
      // them in the computed styles without allocating another drawing buffer.
      const computed=win.getComputedStyle(el)
      // Resolve inherited properties, contextual selectors and grid sizing
      // once. Reuse the same copy for every pointer move.
      dest.style.cssText=[...computed].filter(k=>!k.startsWith('--')).map(k=>k+':'+computed.getPropertyValue(k)).join(';')
      dest.style.pointerEvents='none'
      if (el.scrollLeft || el.scrollTop) offsets.push([dest,el.scrollLeft,el.scrollTop])
      for (const pseudo of ['::before','::after']) {
        const css=win.getComputedStyle(el,pseudo)
        if (['none','normal',''].includes(css.content)) continue
        dest.dataset.copyPart=String(i)
        pseudos.push('[data-copy-part="'+i+'"]'+pseudo+'{'+[...css].filter(k=>!k.startsWith('--')).map(k=>k+':'+css.getPropertyValue(k)).join(';')+'}')
      }
    }
    Object.assign(copy.style,{position:'absolute',inset:'auto',left:0,top:0,margin:0})
    const style=doc.createElement('style')
    style.textContent=pseudos.join('\n')
    root.append(style,copy)
    return {host,copy,offsets,container:source.closest(':modal')||doc.documentElement}
  }
  function detach() {for (const {host} of cache.values()) host.remove()}
  function paint(edits,styleCopy) {
    const ids=new Set(edits.map(e=>e.id))
    for (const [id] of cache) if (!ids.has(id)) cache.delete(id)
    for (const e of edits) {
      if (!e.copyOf && e.copyOf!==0) continue
      const source=map.get(e.copyOf)
      if (!source) continue
      if (!cache.has(e.id)) cache.set(e.id,make(source,e.id))
      const {host,copy,offsets,container}=cache.get(e.id)
      host.scrollIntoView=()=>{
        for (const [id,x,y] of e.scroll) {
          const node=id===null?doc.scrollingElement:map.get(id)
          node?.scrollTo({left:x,top:y,behavior:'instant'})
        }
      }
      const b=dimensions(e)
      for (const [id,x,y] of e.scroll) {
        const node=id===null?doc.scrollingElement:map.get(id)
        if (node) {b.x+=x-node.scrollLeft;b.y+=y-node.scrollTop}
      }
      container.append(host)
      if (e.appearance) styleCopy(copy,e)
      for (const [dest,x,y] of offsets) dest.scrollTo(x,y)
      const set=(k,v)=>host.style.setProperty(k,v,'important')
      set('width',e.box.w+'px')
      set('height',e.box.h+'px')
      set('transform','none')
      const p=host.getBoundingClientRect(),r=copy.getBoundingClientRect()
      // Account for the source's own transform, e.g. a scaled card or inline icon.
      const sx=b.w/Math.max(1,r.width),sy=b.h/Math.max(1,r.height)
      set('width',Math.max(1,r.width)+'px')
      set('height',Math.max(1,r.height)+'px')
      set('transform','translate('+round(b.x-p.x)+'px,'+round(b.y-p.y)+'px) scale('+sx+','+sy+')')
      copy.style.left=round(parseFloat(copy.style.left)+p.x-r.x)+'px'
      copy.style.top=round(parseFloat(copy.style.top)+p.y-r.y)+'px'
    }
  }
  return {detach,paint,get:id=>cache.get(id)?.host,face:id=>cache.get(id)?.copy}
}
