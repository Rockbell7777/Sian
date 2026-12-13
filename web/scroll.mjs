// The pointer layer sits above a script-free document, so no wheel or
// touchscreen events reach it. Move its native scrollers, innermost first.
function chain(doc,el,axis) {
  const vertical=axis==='y'
  const root=doc.scrollingElement
  const nodes=[]
  for(let node=el;node;node=node.parentElement) {
    const css=doc.defaultView.getComputedStyle(node)
    const range=vertical ? node.scrollHeight-node.clientHeight : node.scrollWidth-node.clientWidth
    const overflow=vertical ? css.overflowY : css.overflowX
    const overscroll=vertical ? css.overscrollBehaviorY : css.overscrollBehaviorX
    if (range>0 && node!==root && /^(auto|scroll|overlay)$/.test(overflow)) {
      nodes.push(node)
      if (overscroll!=='auto') return nodes
    }
    if (node.matches(':modal')) return nodes
  }
  if (root) {
    const css=doc.defaultView.getComputedStyle(root)
    const overflow=vertical ? css.overflowY : css.overflowX
    const parent=doc.defaultView.getComputedStyle(doc.body)
    const body=vertical ? parent.overflowY : parent.overflowX
    const range=vertical ? root.scrollHeight-root.clientHeight : root.scrollWidth-root.clientWidth
    if (range>0 && !/^(hidden|clip)$/.test(overflow==='visible'?body:overflow)) nodes.push(root)
  }
  return nodes
}
export function scrollTarget(doc,x,y) {
  let el=doc.elementFromPoint(x,y) || doc.body
  // Copies float over the passive document. Follow the underlying list when
  // scrolling, drawing or creating another duplicate under the pointer.
  if (el?.isCopy) el=doc.elementsFromPoint(x,y).find(n=>!n.isCopy) || doc.body
  return {x:chain(doc,el,'x'),y:chain(doc,el,'y')}
}

// The transparent editing layer also sits above native scrollbars. A mouse
// in an actual scrollbar gutter must pan its list, not move the list itself.
// Overlay scrollbars reserve no space, so never claim a strip of page content.
export function scrollbarAt(doc,x,y) {
  const win=doc.defaultView
  const targets=scrollTarget(doc,x,y)
  for (const axis of ['y','x']) for (const node of targets[axis]) {
    const vertical=axis==='y',root=node===doc.scrollingElement
    const css=win.getComputedStyle(node)
    const rtl=css.direction==='rtl'
    const rect=root?{x:0,y:0,width:win.innerWidth,height:win.innerHeight}:node.getBoundingClientRect()
    const w=root?win.innerWidth:node.offsetWidth
    const h=root?win.innerHeight:node.offsetHeight
    if (!w || !h || !rect.width || !rect.height) continue
    const border=side=>root ? 0 : parseFloat(css['border'+side+'Width']) || 0
    const left=root && rtl ? w-node.clientWidth : node.clientLeft
    const top=root?0:node.clientTop
    const mouseX=(x-rect.x)*w/rect.width
    const mouseY=(y-rect.y)*h/rect.height
    const gutter=vertical ? (rtl ? mouseX>=border('Left') && mouseX<left :
      mouseX>=left+node.clientWidth && mouseX<w-border('Right')) :
      mouseY>=top+node.clientHeight && mouseY<h-border('Bottom')
    if (!gutter) continue
    const point=vertical ? mouseY-top : mouseX-left
    const track=vertical ? node.clientHeight : node.clientWidth
    if (point<0 || point>track || track<2) continue
    const total=vertical ? node.scrollHeight : node.scrollWidth
    const key=vertical?'scrollTop':'scrollLeft'
    const min=!vertical && rtl?track-total:0
    const thumb=Math.min(track*.95,Math.max(18,track*track/total))
    const travel=(total-track)/(track-thumb)
    const start=(node[key]-min)/travel
    const step=point<start?-1:point>start+thumb?1:0
    const factor=vertical ? h/rect.height : w/rect.width
    return {node,key,axis,step:step*track*.88,factor:factor*travel}
  }
  return null
}

export function wheelDelta(event,page) {
  const unit=event.deltaMode===1 ? 32 : event.deltaMode===2 ? page*.9 : 1
  return event.shiftKey && !event.deltaX ? [event.deltaY*unit,0] : [event.deltaX*unit,event.deltaY*unit]
}

export function scrollBy(target,dx,dy) {
  let moved=false
  for (const [axis,amount] of [['x',dx],['y',dy]]) {
    if (!amount) continue
    const key=axis==='x'?'scrollLeft':'scrollTop'
    for (const node of target[axis]) {
      const old=node[key]
      node[key]=old+amount
      if (old!==node[key]) {moved=true;break}
    }
  }
  return moved
}

export function scrollView(doc) {
  const scroll=[]
  for (const el of doc.querySelectorAll('[data-sian]')) {
    if (el===doc.scrollingElement) continue
    if (el.scrollTop || el.scrollLeft) scroll.push([Number(el.dataset.sian),el.scrollLeft,el.scrollTop])
  }
  return {scrollX:doc.defaultView.scrollX,scrollY:doc.defaultView.scrollY,scroll}
}

export function visibleInScene(el,box=el.getBoundingClientRect()) {
  const win=el.ownerDocument.defaultView
  let left=Math.max(0,box.x),top=Math.max(0,box.y)
  let right=Math.min(win.innerWidth,box.x+(box.w??box.width))
  let bottom=Math.min(win.innerHeight,box.y+(box.h??box.height))
  for (let p=el.parentElement;p;p=p.parentElement) {
    const css=win.getComputedStyle(p)
    if (css.overflow==='visible' || p===el.ownerDocument.scrollingElement) continue
    const r=p.getBoundingClientRect()
    if (css.overflowX!=='visible') {left=Math.max(left,r.x);right=Math.min(right,r.right)}
    if (css.overflowY!=='visible') {top=Math.max(top,r.y);bottom=Math.min(bottom,r.bottom)}
  }
  return bottom>top && right>left
}
