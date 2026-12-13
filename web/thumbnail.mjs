import {icon} from './icons.mjs'

// Never launch a renderer just to populate a list. Decode only visible rows,
// keep small previews in memory, and bound the number of full-size images in flight.
const cache=new Map(),waiting=new Map(),jobs=[]
let active=0
function drain() {
  while (jobs.length && active<2) {
    const start=jobs.shift()
    active++
    start().finally(()=>{active--;drain()})
  }
}
async function shrink(record) {
  const url=await window.sian('thumbnail',{id:record.id,version:record.version})
  if (!url) return
  const source=new Image()
  source.src=url
  await source.decode()
  const canvas=document.createElement('canvas')
  canvas.width=152
  canvas.height=96
  const ctx=canvas.getContext('2d')
  const ratio=Math.min(canvas.width/source.naturalWidth,canvas.height/source.naturalHeight)
  const w=ratio*source.naturalWidth,h=ratio*source.naturalHeight
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
  return canvas.toDataURL('image/webp',.85)
}
const visible=new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting) continue
    visible.unobserve(target)
    const record=target.record,key=record.id+'/'+record.version
    const show=url=>{
      if (!url || !target.isConnected) return
      const image=new Image()
      image.alt=''
      image.src=url
      target.replaceChildren(image)
    }
    if (cache.has(key)) {show(cache.get(key));continue}
    if (waiting.has(key)) {waiting.get(key).push({target,show});continue}
    waiting.set(key,[{target,show}])
    jobs.push(async()=>{
      try {
        if (!waiting.get(key).some(w=>w.target.isConnected)) return
        const url=await shrink(record)
        if (!url) return
        if (cache.size>=96) cache.delete(cache.keys().next().value)
        cache.set(key,url)
        for (const node of waiting.get(key)) node.show(url)
      } catch { /* The full preview can be retried independently. */ }
      finally {waiting.delete(key)}
    })
    drain()
  }
},{rootMargin:'80px'})

export function thumbnail(record,row=record) {
  const slot=document.createElement('span')
  slot.className='thumbnail'
  slot.setAttribute('aria-hidden','true')
  slot.innerHTML=icon(row.width<row.height?'mobile':'desktop')
  if (record?.ready) {
    slot.record=record
    visible.observe(slot)
  }
  return slot
}
export function discardThumbnails(parent) {
  for (const el of parent.querySelectorAll('.thumbnail')) visible.unobserve(el)
}
