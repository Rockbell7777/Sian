import { mount } from './freeze.mjs'
import { scene, rect, placePin, ghostStyle } from './scene.mjs'
import { differs } from './geometry.mjs'
import { visibleInScene } from './scroll.mjs'

function outline(box, className, style) {
  const el = document.createElement('div')
  el.className = className
  Object.assign(el.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'},style)
  document.body.append(el)
}

window.showReview = async record => {
  const canvas=document.createElement('canvas')
  Object.assign(canvas,{width:record.width,height:record.height,hidden:true})
  Object.assign(canvas.style,{position:'absolute',left:0,top:0})
  document.body.append(canvas)
  const board = scene(await mount(document.querySelector('iframe'),record.snapshot,record.view),canvas)
  window.editReview = () => {
    board.paint(record.edits)
    return record.edits.map(e => {
      const el=board.get(e.id)
      const box=rect(el)
      return visibleInScene(el,box)?box:{...box,visible:false}
    })
  }
  window.markReview = () => {
    const placed = []
    const visible=record.edits.map((e,i)=>{
      const el=board.get(e.id)
      return {e,i,el,box:rect(el)}
    }).filter(({el,box})=>visibleInScene(el,box))
    const occupied=visible.map(item=>item.box)
    for (const {e,i,el,box} of visible) {
      const {x,y} = placePin(el,box,record.width,record.height,placed)
      if (!e.drawing && !e.copyOf && differs({...e,note:'',appearance:undefined})) outline(e.box,'ghost',ghostStyle(e.box,box,1,occupied.filter(r=>r!==box)))
      if (!e.drawing && !e.copyOf) outline(box,'outline')
      const pin = document.createElement('div')
      pin.className = 'pin'
      pin.textContent = i+1
      Object.assign(pin.style,{left:x-12+'px',top:y-12+'px',zIndex:1})
      document.body.append(pin)
    }
  }
}
