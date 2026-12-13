import {clamp,round,dimensions} from './geometry.mjs'
import {t} from './locale.mjs'
import {scrollTarget} from './scroll.mjs'

export const shapes={arrow:'화살표',line:'직선',curve:'곡선',pen:'자유선',rect:'사각형',ellipse:'타원'}
export function editName(edit) {
  const kind=edit.drawing?.kind || edit.annotation?.kind || edit.annotation
  return Object.hasOwn(shapes,kind)?t(shapes[kind]):edit.name
}
export const startId=1_000_000_000
const maxPoints=2048
export function validDrawing(d) {
  return d && Object.hasOwn(shapes,d.kind) && /^#[\da-f]{6}$/i.test(d.color) && typeof d.color==='string' &&
    Number.isInteger(d.width) && d.width>=1 && d.width<=16 &&
    Array.isArray(d.points) && d.points.length>=2 && d.points.length<=maxPoints &&
    (d.kind==='pen' || d.points.length===(d.kind==='curve'?3:2)) &&
    d.points.every(p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && Math.abs(n)<20000)) &&
    validAnchor(d.scroll)
}
export function validAnchor(scroll) {
  return Array.isArray(scroll) && scroll.length<=64 && scroll.every(p=>Array.isArray(p) && p.length===3 &&
      (p[0]===null || Number.isSafeInteger(p[0]) && p[0]>=0) && p.slice(1).every(n=>Number.isFinite(n) && Math.abs(n)<1e8))
}

export function anchor(doc,[x,y]) {
  const {x:a,y:b}=scrollTarget(doc,x,y)
  return [...new Set([...a,...b])].filter(n=>n===doc.scrollingElement || n.dataset.sian).slice(0,64)
    .map(n=>[n===doc.scrollingElement?null:Number(n.dataset.sian),n.scrollLeft,n.scrollTop])
}
export function beginStroke(doc,style,x,y) {
  const p=[round(x),round(y)]
  return {...style,points:[p,p],scroll:anchor(doc,p)}
}
export function traceStroke(d,x,y,lock) {
  const [a,b]=d.points[0]
  let dx=x-a,dy=y-b
  if (d.kind==='pen') {
    const points=d.points
    const [u,v]=points.at(-1)
    if (Math.hypot(x-u,y-v)<1) return
    if (points.length>=maxPoints) d.points=points.filter((_,i)=>i%2===0)
    d.points.push([round(x),round(y)])
    return
  }
  if (lock) {
    if (['rect','ellipse'].includes(d.kind)) {
      const r=Math.max(Math.abs(dx),Math.abs(dy))
      dx=(dx<0?-r:r);dy=(dy<0?-r:r)
    } else {
      const angle=Math.round(Math.atan2(dy,dx)*4/Math.PI)*Math.PI/4
      const len=Math.hypot(dx,dy)
      dx=Math.cos(angle)*len;dy=Math.sin(angle)*len
    }
  }
  d.points[1]=[round(a+dx),round(b+dy)]
  if (d.kind==='curve') d.points[2]=[round(a+dx/2+dy*.22),round(b+dy/2-dx*.22)]
}

export function createMark(drawing,id) {
  const {kind,width,points}=drawing
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const r=width/2
  const x=Math.min(...xs)-r,y=Math.min(...ys)-r
  const box={x,y,w:Math.max(...xs)-x+r,h:Math.max(...ys)-y+r}
  return {id,name:t(shapes[kind]),selector:'',drawing,box,dx:0,dy:0,sx:1,sy:1,note:''}
}
function strokePath({kind,width},points) {
  const [[x,y],[u,v],mid]=points
  const path=new Path2D()
  if (kind==='rect') path.rect(x,y,u-x,v-y)
  else if (kind==='ellipse') path.ellipse((x+u)/2,(y+v)/2,Math.abs(u-x)/2,Math.abs(v-y)/2,0,0,2*Math.PI)
  else {
    path.moveTo(x,y)
    if (kind==='curve' && mid) path.quadraticCurveTo(2*mid[0]-(x+u)/2,2*mid[1]-(y+v)/2,u,v)
    else if (kind==='pen') {
      for (let i=1;i<points.length-1;i++) {
        const [a,b]=points[i], [c,d]=points[i+1]
        path.quadraticCurveTo(a,b,(a+c)/2,(b+d)/2)
      }
      path.lineTo(...points.at(-1))
    } else path.lineTo(u,v)
    if (kind==='arrow') {
      const a=Math.atan2(v-y,u-x)
      const len=Math.min(Math.hypot(u-x,v-y)*.45,width*3+8)
      for (const offset of [-.54,.54]) {
        path.moveTo(u,v)
        path.lineTo(u-len*Math.cos(a+offset),v-len*Math.sin(a+offset))
      }
    }
  }
  return path
}

// A drawing is a sibling of the passive frame. No elements or scripts are
// inserted into the saved HTML. Match the same unscaled coordinates on export.
export function drawingLayer(doc,canvas,getNode) {
  const records=new Map()
  const ctx=canvas.getContext('2d')
  const scrollers=d=>d.scroll.map(([id,x,y])=>[id===null?doc.scrollingElement:getNode(id),x,y])
  function target(id) {
    if (!records.has(id)) records.set(id,{
      ownerDocument:doc,dataset:{sian:String(id)},isDrawing:true,
      getBoundingClientRect() {
        const {x,y,w,h}=this.box
        return {x,y,width:w,height:h}
      },
      scrollIntoView() {
        for (const [node,x,y] of scrollers(this.item.drawing)) node?.scrollTo({left:x,top:y,behavior:'instant'})
      }
    })
    return records.get(id)
  }
  function paint(d,points) {
    const path=strokePath(d,points)
    ctx.strokeStyle=d.color
    ctx.lineCap=ctx.lineJoin='round'
    ctx.lineWidth=d.width
    ctx.stroke(path)
    return path
  }
  let visible=[]
  function redraw(edits,preview) {
    if (visible.length || !canvas.hidden) ctx.clearRect(0,0,canvas.width,canvas.height)
    visible=[]
    for (const item of edits) {
      const d=item.drawing
      if (!d) continue
      const box=dimensions(item)
      for (const [node,x,y] of scrollers(d)) if (node) {
        box.x+=x-node.scrollLeft
        box.y+=y-node.scrollTop
      }
      const points=d.points.map(([x,y])=>[box.x+(x-item.box.x)*item.sx,box.y+(y-item.box.y)*item.sy])
      visible.push(Object.assign(target(item.id),{box,item,points,path:paint(d,points)}))
    }
    if (preview) paint(preview,preview.points)
    canvas.hidden=!visible.length && !preview
  }
  function hit(x,y,scale) {
    for (let i=visible.length-1;i>=0;i--) {
      ctx.lineWidth=visible[i].item.drawing.width+10/scale
      if (ctx.isPointInStroke(visible[i].path,x,y)) return visible[i]
    }
  }
  return {redraw,hit,get:id=>records.get(id)}
}
