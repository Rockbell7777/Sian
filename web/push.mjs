import {round} from './geometry.mjs'
import {rect} from './scene.mjs'

const overlaps=(a,b)=>a.x<b.x+b.w-.2 && b.x<a.x+a.w-.2 && a.y<b.y+b.h-.2 && b.y<a.y+a.h-.2
const inside=(b,frame)=>b.x>=frame.x-.5 && b.y>=frame.y-.5 && b.x+b.w<=frame.x+frame.w+.5 && b.y+b.h<=frame.y+frame.h+.5

// Every drag sample starts at the same geometry. Propagate collisions only
// along one axis, in order, so a retreat never leaves accumulated offsets.
export function pushOffsets(start,target,neighbors,bounds) {
  const hit=neighbors.filter(r=>overlaps(target,r.box) && !overlaps(start,r.box))
  if (!hit.length) return []
  const delta={x:target.x-start.x+(target.w-start.w)/2,y:target.y-start.y+(target.h-start.h)/2}
  const main=Math.abs(delta.x)>Math.abs(delta.y)?'x':'y'
  const cross=main==='x'?'y':'x'
  const sign=Math.sign(delta[main])||1
  const other=Math.sign(delta[cross])||1
  for (const gap of [6,0]) {
    for (const [axis,direction] of [[main,sign],[main,-sign],[cross,other],[cross,-other]]) {
      const size=axis==='x'?'w':'h'
      const sorted=[...neighbors].sort((a,b)=>direction*(a.box[axis]-b.box[axis]))
      const active=[{box:target,source:start}]
      const moves=[]
      let blocked=false
      for(const row of sorted) {
        const from=row.box
        const box={...from}
        for(const prev of active) {
          if (overlaps(from,prev.source) || !overlaps(box,prev.box)) continue
          box[axis]=round(direction>0?prev.box[axis]+prev.box[size]+gap:prev.box[axis]-box[size]-gap)
        }
        if (box[axis]===from[axis]) continue
        if (!inside(box,bounds)) {blocked=true;break}
        active.push({box,source:from})
        moves.push({id:row.id,dx:round(box.x-from.x),dy:round(box.y-from.y)})
      }
      if (!blocked && hit.every(r=>moves.some(m=>m.id===r.id))) return moves
    }
  }
  return null
}

export function pushPlan(el,board,viewport,startEdits) {
  if (!el || el.isDrawing) return
  const id=Number(el.dataset.sian)
  const entry=startEdits.find(e=>e.id===id)
  const source=entry?.copyOf?board.get(entry.copyOf):el
  const parent=source?.parentElement
  if (!parent || parent.childElementCount>160 || source.ownerSVGElement) return
  const {width,height}=viewport
  const bounds={x:0,y:0,w:width,h:height}
  const win=source.ownerDocument.defaultView
  for (let p=parent;p && p!==source.ownerDocument.body;p=p.parentElement) {
    const style=win.getComputedStyle(p)
    if (style.overflowX==='visible' && style.overflowY==='visible') continue
    const b=rect(p)
    if (style.overflowX!=='visible') {
      const right=Math.min(bounds.x+bounds.w,b.x+b.w)
      bounds.x=Math.max(bounds.x,b.x)
      bounds.w=right-bounds.x
    }
    if (style.overflowY!=='visible') {
      const bottom=Math.min(bounds.y+bounds.h,b.y+b.h)
      bounds.y=Math.max(bounds.y,b.y)
      bounds.h=bottom-bounds.y
    }
  }
  const start=rect(el),neighbors=[]
  const copies=startEdits.filter(e=>e.copyOf && board.get(e.copyOf)?.parentElement===parent).map(e=>board.get(e.id))
  for (const child of [...parent.children,...copies]) {
    if (!child || child===el || !child.dataset.sian || child.matches('style,script,link,br,template,svg defs') ||
        !child.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
    if (!child.isCopy && ['fixed','sticky'].includes(win.getComputedStyle(child).position)) continue
    const box=rect(child)
    if (box.w>1 && box.h>1 && inside(box,bounds)) neighbors.push({id:Number(child.dataset.sian),box})
  }
  const initial=new Map(startEdits.map(e=>[e.id,e]))
  return target=>{
    const moves=pushOffsets(start,target,neighbors,bounds)
    if (!moves || moves.filter(m=>!initial.has(m.id)).length+startEdits.length+Number(!initial.has(id))>500) return null
    return moves.map(m=>{
      const item=initial.get(m.id) || board.describe(board.get(m.id))
      return {...item,dx:round(item.dx+m.dx),dy:round(item.dy+m.dy)}
    })
  }
}
