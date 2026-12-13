import {acceptsText,validAppearance} from './appearance.mjs'
import {en} from './locale.mjs'

const $=id=>document.getElementById(id)
const colors=['color','backgroundColor']
const sizes=['fontSize','letterSpacing','lineHeight']
const selects=['fontWeight','fontFamily']
const hex=css=>{
  const rgb=css.match(/[\d.]+/g)
  return rgb?.length>=3 && css.startsWith('rgb')?'#'+rgb.slice(0,3).map(v=>Math.round(+v).toString(16).padStart(2,'0')).join(''):'#000000'
}
export function appearanceInspector({current,apply,choose}) {
  let id,field,slots=[],index,inner,sourceBoard
  const panel=$('appearance')
  const text=$('elementText')
  panel.open=innerWidth>=900 && innerHeight>=800
  function change(key,value,continuous=false) {
    const item=current()
    if (!item || id!==item.id || item.drawing) return
    const appearance={...item.appearance}
    if (value===undefined) delete appearance[key]
    else appearance[key]=value
    if (Object.keys(appearance).length && !validAppearance(appearance)) return
    const before=field
    field=continuous?key:null
    const result={...item}
    if (Object.keys(appearance).length) result.appearance=appearance
    else delete result.appearance
    if (JSON.stringify(result.appearance)!==JSON.stringify(item.appearance)) apply(result,!continuous || before!==key,continuous?200:0)
  }
  function selectText() {
    index=Number($('textSlot').value)
    const node=slots.find(s=>s.slot===index)
    if (node) text.value=node.node.data
  }
  $('textSlot').onchange=selectText
  text.oninput=()=>{
    const item=current(),part=slots.find(s=>s.slot===index)
    if (!item || !part) return
    const list=(item.appearance?.text||[]).filter(r=>r.slot!==index)
    if (text.value!==part.original) list.push({slot:index,value:text.value})
    change('text',list.length?list.sort((a,b)=>a.slot-b.slot):undefined,true)
  }
  panel.addEventListener('focusout',()=>{field=null})
  $('innerText').onclick=()=>{if (inner) {choose(inner);text.focus();text.select()}}
  for (const key of colors) {
    $(key).oninput=()=>change(key,$(key).value,true)
    $(key).onchange=()=>{change(key,$(key).value,true);field=null}
  }
  for (const key of sizes) {
    const el=$(key)
    el.onkeydown=e=>{if (e.key==='Enter') el.blur()}
    el.onchange=()=>{
      if (el.value==='') change(key,undefined)
      else if (Number.isFinite(el.valueAsNumber)) change(key,Math.max(+el.min,Math.min(+el.max,el.valueAsNumber)))
    }
    el.onblur=()=>{if (el.value!=='') el.value=String(Math.max(+el.min,Math.min(+el.max,el.valueAsNumber)))}
  }
  for (const key of selects) $(key).onchange=()=>{
    const v=$(key).value
    change(key,v?(key==='fontWeight'?Number(v):v):undefined)
  }
  $('noFill').onclick=()=>change('backgroundColor',current()?.appearance?.backgroundColor==='transparent'?undefined:'transparent')
  $('resetAppearance').onclick=()=>{
    const item={...current()}
    delete item.appearance
    apply(item,true)
  }
  function update(board,item) {
    panel.hidden=!!item.drawing
    if (panel.hidden) return
    const el=board.face(item.id)
    if (!el) return
    if (sourceBoard!==board || id!==item.id) {sourceBoard=board;id=item.id;index=undefined;field=null}
    const css=el.ownerDocument.defaultView.getComputedStyle(el)
    const appearance=item.appearance||{}
    slots=[]
    for (const [slot,node] of el.childNodes.entries()) {
      if (!acceptsText(node)) continue
      const original=board.originalText(node)
      if (original.trim() && original.length<=4000) slots.push({slot,node,original})
    }
    $('textField').hidden=!slots.length
    const target=$('textSlot')
    target.hidden=slots.length<2
    if (slots.length) {
      if (!slots.some(r=>r.slot===index)) index=slots[0].slot
      target.replaceChildren(...slots.map(r=>new Option(r.original.trim().slice(0,50),r.slot)))
      target.value=String(index)
      if (document.activeElement!==text) selectText()
    }
    inner=!item.copyOf && !slots.length && [...el.querySelectorAll('[data-sian]')].find(child=>
      child.getBoundingClientRect().width && [...child.childNodes].some(n=>acceptsText(n) && n.data.trim() && n.data.length<=4000))
    $('innerText').hidden=!inner
    for(const key of sizes) {
      const input=$(key)
      const value=appearance[key]??parseFloat(css[key])
      if (document.activeElement!==input) input.value=Number.isFinite(value)?String(Math.round(value*10)/10):''
      input.placeholder=key==='letterSpacing'?'0':en?'Auto':'자동'
    }
    for(const key of colors) {
      $(key).value=hex(css[key])
      $(key).parentElement.title=$(key).value
    }
    for(const key of selects) $(key).value=String(appearance[key]??'')
    $('noFill').setAttribute('aria-pressed',String(appearance.backgroundColor==='transparent'))
    $('resetAppearance').hidden=!item.appearance
  }
  return {update,start(){
    if (panel.hidden) return
    panel.open=true
    if (!slots.length && inner) choose(inner)
    if (slots.length) {text.focus();text.select()}
    else panel.scrollIntoView({block:'nearest'})
  }}
}
