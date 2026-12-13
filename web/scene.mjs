import {t,en} from './locale.mjs'
import {copies} from './copies.mjs'
import {paintAppearance} from './appearance.mjs'
import {drawingLayer} from './drawing.mjs'
import {clamp, round} from './geometry.mjs'

const controls = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=option], [role=switch], [role=meter], [role=slider], label'
const actionable=controls+', [role=img]'
const roles = {
  button:'버튼', h1:'제목', h2:'제목', h3:'제목', img:'이미지', canvas:'캔버스',
  svg:'그림', p:'문단', span:'텍스트', input:'입력란', header:'상단 영역',
  footer:'하단 영역', nav:'메뉴', section:'영역', aside:'보조 영역', dialog:'대화 상자'
}
function usable(el) {
  if (!el || !el.dataset.sian || el.matches('html,body,#root,script,style,link,meta,br')) return false
  const rect = el.getBoundingClientRect()
  return rect.width > 1 && rect.height > 1 && el.checkVisibility({opacityProperty:true,visibilityProperty:true})
}
export function targetAt(doc, x, y, precise = false) {
  let el
  if (precise) {
    const rule=doc.createElement('style')
    rule.textContent='body * {pointer-events:auto!important}'
    doc.head.append(rule)
    try { el=doc.elementFromPoint(x,y) } finally { rule.remove() }
  } else el = doc.elementFromPoint(x,y)
  if (!el) return null
  if (el.ownerSVGElement) el = el.closest('svg')
  if (!precise) el = el.closest(actionable) || el
  while (el && !usable(el)) el = el.parentElement
  return el
}
export function parentOf(el) {
  let p = el?.parentElement
  while (p && !usable(p)) p = p.parentElement
  return p
}

export function childrenOf(el) {
  if (!el || el.isDrawing || el.localName==='svg') return []
  const nodes=[],pending=[...el.children].reverse()
  while (pending.length) {
    const n=pending.pop()
    if (usable(n)) nodes.push(n)
    else if (n.childElementCount) pending.push(...[...n.children].reverse())
  }
  return nodes
}

export function elementType(el) {
  return t(roles[el.localName]) || (el.childElementCount?t('그룹'):t('요소'))
}
export function label(el) {
  const text = (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') ||
    el.innerText || el.textContent || '').replace(/\s+/g,' ').trim()
  if (text) return text.length > 30 ? text.slice(0,29) + '…' : text
  return t(roles[el.localName]) || el.classList[0] || t('요소')
}

function selector(el) {
  const parts = []
  for (let n = el; n && n.localName !== 'body'; n = n.parentElement) {
    if (n.id && n.ownerDocument.querySelectorAll('#'+CSS.escape(n.id)).length === 1) {
      parts.unshift('#' + CSS.escape(n.id))
      break
    }
    let part = n.localName
    if (n.classList.length) part += '.'+CSS.escape(n.classList[0])
    const siblings = [...n.parentElement.children].filter(s=>s.localName === n.localName)
    if (siblings.length > 1) part += ':nth-of-type('+(siblings.indexOf(n)+1)+')'
    parts.unshift(part)
  }
  return parts.join(' > ')
}
export function rect(el) {
  const { x,y,width,height } = el.getBoundingClientRect()
  return {x:round(x),y:round(y),w:round(width),h:round(height)}
}

export function scene(doc,canvas) {
  const map = new Map([...doc.querySelectorAll('[data-sian]')].map(n=>[Number(n.dataset.sian),n]))
  const styles = new WeakMap()
  const texts=new Map()
  const applied = new Set()
  const original = new Map()
  let rendered=[]
  const duplicates=copies(doc,map)
  const ink=canvas && drawingLayer(doc,canvas,id=>map.get(id))
  const get = id => map.get(id) || ink?.get(id) || duplicates.get(id)
  function describe(el) {
    const id = Number(el.dataset.sian)
    if (!original.has(id)) {
      // A child first selected after its parent moved must still point to
      // its unedited box. Measure once, restoring the layout before paint.
      const restore=applied.size || texts.size ? rendered : null
      if (restore) reset()
      try {
        original.set(id, {
          id, name:label(el), selector:selector(el), box:rect(el),
          dx:0, dy:0, sx:1, sy:1, note:''
        })
      } finally { if (restore) paint(restore) }
    }
    return {...original.get(id)}
  }

  function reset() {
    for (const [node,text] of texts) node.data=text
    texts.clear()
    duplicates.detach()
    ink?.redraw([])
    for (const el of applied) {
      const saved = styles.get(el)
      if (saved === null) el.removeAttribute('style')
      else el.setAttribute('style',saved)
    }
    applied.clear()
    rendered=[]
  }

  function set(el, key, value) {
    if (!styles.has(el)) styles.set(el,el.getAttribute('style'))
    el.style.setProperty(key, value, 'important')
    applied.add(el)
  }

  // A card dragged past a clipped panel should remain visible. Keep scrolling
  // parents and the document viewport intact, and restore every change on reset.
  function reveal(el) {
    const target=el.getBoundingClientRect()
    for (let p=el.parentElement;p && p!==doc.body;p=p.parentElement) {
      const r=p.getBoundingClientRect()
      if (target.left>=r.left && target.top>=r.top && target.right<=r.right && target.bottom<=r.bottom) continue
      const css=doc.defaultView.getComputedStyle(p)
      if (!p.scrollLeft && !p.scrollTop && ['hidden','clip'].includes(css.overflow)) {
        set(p,'overflow','visible')
      }
      if (css.position!=='static' && (css.isolation==='isolate'||css.zIndex!=='auto'||css.transform!=='none')) {
        set(p,'z-index','2147482999')
      }
    }
  }

  function transform(e) {
    const el = get(e.id)
    if (!el || !(e.dx || e.dy || e.sx !== 1 || e.sy !== 1)) return
    const old = el.getBoundingClientRect()
    const computed = doc.defaultView.getComputedStyle(el)
    const base = computed.transform === 'none' ? '' : computed.transform
    if (computed.position === 'static') set(el,'position','relative')
    if (computed.display === 'inline') set(el,'display','inline-block')
    set(el,'z-index','2147483000')
    // Keep layout slots intact. Resolve movement in viewport units even inside a scaled parent.
    const matrix = (x,y) => {
      set(el,'transform','translate('+x+'px,'+y+'px) scale('+e.sx+','+e.sy+') '+base)
      return el.getBoundingClientRect()
    }
    const p = matrix(0,0)
    const vx = matrix(1,0), vy = matrix(0,1)
    const a = vx.x-p.x, b = vx.y-p.y, c = vy.x-p.x, d = vy.y-p.y
    const det = a*d-b*c
    const x = old.x+e.dx-p.x, y = old.y+e.dy-p.y
    if (Math.abs(det) < 1e-6) matrix(x,y)
    else matrix((d*x-c*y)/det, (a*y-b*x)/det)
    reveal(el)
  }

  function paint(edits) {
    reset()
    // Document order puts a moved container before its children.
    rendered=[...edits].sort((a,b)=>a.id-b.id)
    duplicates.paint(edits,(el,e)=>paintAppearance(el,e.appearance,set,texts))
    for (const e of rendered) if (e.appearance && !e.copyOf && !e.drawing) paintAppearance(get(e.id),e.appearance,set,texts)
    for (const e of rendered) if (!e.drawing && !e.copyOf) transform(e)
    ink?.redraw(edits)
  }
  function rebase(edits,compare=false) {
    reset()
    original.clear()
    const result=edits.map(e=>!e.drawing && !e.copyOf && get(e.id)?{...e,box:rect(get(e.id))}:e)
    if (!compare) paint(result)
    return result
  }
  return {ink,get, describe, paint, reset, rebase,face:id=>duplicates.face(id)??get(id),
    originalText:node=>texts.get(node)??node.data}
}

// A nearby control can fill a vacated slot. An enclosing panel is not a
// replacement, even when it covers the whole slot.
export function fillsSlot(origin,other) {
  const width=Math.min(origin.x+origin.w,other.x+other.w)-Math.max(origin.x,other.x)
  const height=Math.min(origin.y+origin.h,other.y+other.h)-Math.max(origin.y,other.y)
  return width>0 && height>0 && width*height>=.75*Math.max(origin.w*origin.h,other.w*other.h)
}

export function slotNote(edit, edits) {
  if (edit.drawing || edit.copyOf || !edit.box || !edit.final || edit.visible===false || fillsSlot(edit.box,edit.final)) return ''
  const index=edits.findIndex(other=>!other.drawing && !other.copyOf && other!==edit && other.visible!==false && other.final && fillsSlot(edit.box,other.final))
  return index<0 ? '' : t(' · 원래 자리에 ')+(index+1)+(en?'':'번')
}

// Keep the original coordinates, but leave a gap between a replacement's
// solid border and the dashed edge. Clip out the moved element itself.
export function ghostStyle(origin, box, scale=1, occupied=[]) {
  let offset=0
  for (const other of occupied) {
    if (!fillsSlot(origin,other)) continue
    const overhang=Math.max(0,origin.x-other.x,origin.y-other.y,
      other.x+other.w-origin.x-origin.w,other.y+other.h-origin.y-origin.h)
    offset=Math.max(offset,Math.min(12,Math.ceil(overhang*scale)+4))
  }
  const style={outlineOffset:offset+'px',clipPath:'none'}
  const x=(box.x-origin.x)*scale, y=(box.y-origin.y)*scale
  const w=origin.w*scale, h=origin.h*scale
  const right=x+box.w*scale, bottom=y+box.h*scale
  const pad=5+offset
  if (x>w+pad || y>h+pad || right < -pad || bottom < -pad) return style
  const outside='M-'+pad+' -'+pad+' H'+(w+pad)+' V'+(h+pad)+' H-'+pad+' Z'
  const cutout='M'+(x-3)+' '+(y-3)+' H'+(right+3)+' V'+(bottom+3)+' H'+(x-3)+' Z'
  style.clipPath='path(evenodd, "'+outside+' '+cutout+'")'
  return style
}

export function pinPosition(box, width, height, placed, diameter = 24, clear, tail) {
  const r = diameter/2 + 2, gap = r+20
  const right = box.x + box.w, bottom = box.y + box.h
  const midX = box.x + box.w/2, midY = box.y + box.h/2
  const corners = [[box.x,box.y],[right,box.y],[box.x,bottom],[right,bottom]]
  // Prefer a free edge. Keep the entire pin clear of the corner hit areas,
  // including when an element is partially outside the viewport.
  const nearTop = Math.min(midY,box.y+24)
  const anchors = [
    [right+gap,nearTop], [box.x-gap,nearTop], [midX,box.y-gap], [midX,bottom+gap],
    [right-gap,box.y+gap], [box.x+gap,box.y+gap]
  ]
  const bounded = ([x,y])=>({x:clamp(x,r,width-r),y:clamp(y,r,height-r)})
  const free = ({x,y})=>corners.every(([u,v])=>Math.hypot(u-x,v-y)>=gap) &&
    placed.every(p=>Math.hypot(p.x-x,p.y-y)>=diameter+4)
  // Keep a line's number near the start of the stroke. The opposite corner
  // of a long arrow can belong to another edit, especially its target.
  if (tail) {
    const [[x,y],[u,v]]=tail
    const len=Math.hypot(x-u,y-v) || 1
    const dx=(x-u)*(gap+5)/len,dy=(y-v)*(gap+5)/len
    if (x>=0 && y>=0 && x<=width && y<=height) {
      const nearby=[[x+dx,y+dy],[x-dy,y+dx],[x+dy,y-dx]].map(bounded)
        .filter(p=>Math.hypot(p.x-x,p.y-y)>=r+4 && free(p))
      if (nearby.length) {
        // A stroke can lie entirely over a background image. Even then, try
        // the other sides of the line before covering a button or a copy.
        const pos=(clear && (nearby.find(p=>clear(p)) || nearby.find(p=>clear(p,true)))) || nearby[0]
        placed.push(pos)
        return pos
      }
    }
  }
  const candidates=anchors.map(bounded).filter(free)
  let pos = (clear && candidates.find(p=>clear(p))) || candidates[0]
  if (!pos) {
    // Multiple notes can share an edge. Try nearby rows before a fallback.
    const start=bounded(anchors[0])
    for (let step=1; step<=placed.length+2 && !pos; step++) {
      const d=step*(diameter+4)
      pos=[[start.x-d,start.y],[start.x+d,start.y],[start.x,start.y+d],[start.x,start.y-d]].map(bounded).find(free)
    }
    pos ??= start
  }
  placed.push(pos)
  return pos
}

// Prefer an empty side of the selected element over a neighboring button
// or title. All hit tests use the frozen document's unscaled coordinates.
export function placePin(el,box,width,height,placed,scale=1) {
  const doc=el.ownerDocument
  const avoid=actionable+',h1,h2,h3,h4,h5,h6,img,svg,canvas'
  const clear=({x,y},controlsOnly=false)=>{
    for (const [dx,dy] of [[0,0],[24,0],[-24,0],[0,20],[0,-20]]) {
      const u=(x+dx)/scale,v=(y+dy)/scale
      const hit=doc.elementFromPoint(u,v)
      if (!hit || hit===doc.body || hit===doc.documentElement) continue
      if (hit.isCopy || hit.closest(controlsOnly?controls:avoid)) return false
      if (controlsOnly) continue
      for (const child of hit.childNodes) {
        if (child.nodeType!==3 || !child.textContent.trim()) continue
        const range=doc.createRange()
        range.selectNodeContents(child)
        if ([...range.getClientRects()].some(r=>u>=r.left && u<=r.right && v>=r.top && v<=r.bottom)) return false
      }
    }
    return true
  }
  const kind=el.isDrawing && el.item.drawing.kind
  const tail=kind && !['ellipse','rect'].includes(kind) &&
    [el.points[0],el.points[kind==='curve'?2:1]].map(([x,y])=>[x*scale,y*scale])
  return pinPosition({x:box.x*scale,y:box.y*scale,w:box.w*scale,h:box.h*scale},width*scale,height*scale,placed,24,clear,tail)
}
