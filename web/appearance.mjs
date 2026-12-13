// Only these typed proposal fields can become style declarations. Text edits
// address direct Text children so an icon, link or nested element survives.
export const families={
  system:'system-ui, sans-serif',
  gothic:'"Malgun Gothic", sans-serif',
  segoe:'"Segoe UI", sans-serif',
  arial:'Arial, sans-serif',
  serif:'Georgia, "Batang", serif',
  mono:'Consolas, monospace'
}
const color=v=>typeof v==='string' && /^#[\da-f]{6}$/i.test(v)
const range=(v,lo,hi)=>Number.isFinite(v) && v>=lo && v<=hi
const fields={
  text:v=>Array.isArray(v) && v.length>0 && v.length<=64 && new Set(v.map(r=>r?.slot)).size===v.length &&
    v.every(r=>r && Object.keys(r).length===2 && Number.isSafeInteger(r.slot) && r.slot>=0 && r.slot<100000 &&
      typeof r.value==='string' && r.value.length<=4000 && !r.value.includes('\0')),
  color,backgroundColor:v=>color(v)||v==='transparent',
  fontFamily:v=>typeof v==='string' && Object.hasOwn(families,v),
  fontWeight:v=>Number.isInteger(v) && range(v,100,900),
  fontSize:v=>range(v,4,512),letterSpacing:v=>range(v,-20,80),lineHeight:v=>range(v,4,1024)
}
export function validAppearance(a) {
  return a && typeof a==='object' && !Array.isArray(a) && Object.keys(a).length &&
    Object.entries(a).every(([key,value])=>Object.hasOwn(fields,key) && fields[key](value))
}
export function acceptsText(node) {
  return node?.nodeType===3 && !node.parentElement.closest('input,textarea,select,option,script,style,template,noscript,svg,canvas,video,audio')
}
export function appearanceLabel(a,english=false,full=false) {
  if (!a) return ''
  const parts=[]
  if (a.text) parts.push(full?a.text.map(r=>'“'+r.value+'”').join(' / '):english?'Text':'문구')
  if (a.fontFamily) parts.push(families[a.fontFamily].split(',')[0].replaceAll('"',''))
  if (a.fontSize) parts.push(a.fontSize+'px')
  if (a.fontWeight) parts.push((english?'Weight ':'굵기 ')+a.fontWeight)
  if (a.letterSpacing!=null) parts.push((english?'Tracking ':'자간 ')+a.letterSpacing+'px')
  if (a.lineHeight) parts.push((english?'Line ':'행간 ')+a.lineHeight+'px')
  if (a.color) parts.push((english?'Text ':'글자 ')+a.color)
  if (a.backgroundColor) parts.push((english?'Fill ':'배경 ')+(a.backgroundColor==='transparent'?(english?'None':'투명'):a.backgroundColor))
  return parts.join(' · ')
}
export function paintAppearance(el,a,set,originals) {
  if (!el || !validAppearance(a)) return
  for (const {slot,value} of a.text||[]) {
    const node=el.childNodes[slot]
    if (!acceptsText(node)) continue
    if (!originals.has(node)) originals.set(node,node.data)
    node.data=value
  }
  if (a.backgroundColor) {
    const bg=el.ownerDocument.defaultView.getComputedStyle(el).backgroundImage
    if (/gradient\(/.test(bg) && !bg.includes('url(')) set(el,'background-image','none')
    set(el,'background-color',a.backgroundColor)
  }
  if (a.color) {
    set(el,'color',a.color)
    set(el,'-webkit-text-fill-color',a.color)
  }
  if (a.fontFamily) set(el,'font-family',families[a.fontFamily])
  if (a.fontWeight) set(el,'font-weight',String(a.fontWeight))
  if (a.fontSize) set(el,'font-size',a.fontSize+'px')
  if (a.letterSpacing!=null) set(el,'letter-spacing',a.letterSpacing+'px')
  if (a.lineHeight) set(el,'line-height',a.lineHeight+'px')
}
