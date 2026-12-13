import {label,parentOf,childrenOf,elementType} from './scene.mjs'
import {t,en} from './locale.mjs'
import {icon} from './icons.mjs'

const $=id=>document.getElementById(id)
function wrapper(el) {
  if (!el?.matches('div:not([role],[aria-label],[title],[tabindex])') || el.childElementCount!==1 ||
    [...el.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())) return false
  const r=el.getBoundingClientRect(),c=el.firstElementChild.getBoundingClientRect()
  if (['x','y','width','height'].some(k=>Math.abs(r[k]-c[k])>.5)) return false
  const s=el.ownerDocument.defaultView.getComputedStyle(el)
  return s.backgroundImage==='none' && s.backgroundColor==='rgba(0, 0, 0, 0)' && s.boxShadow==='none' &&
    !['Top','Bottom','Left','Right'].some(side=>parseFloat(s['border'+side+'Width'])) &&
    !el.scrollTop && !el.scrollLeft && el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth
}
function family(el,full) {
  const all=[]
  for (let p=el;p;p=parentOf(p)) all.unshift(p)
  return all.filter((node,i)=>full || i===0 || node===el || !wrapper(node))
}
function children(el,full) {
  const result=childrenOf(el)
  return result.map(node=>{
    while (!full && wrapper(node)) {
      const [child]=childrenOf(node)
      if (!child) break
      node=child
    }
    return node
  })
}

export function layerPicker({select,preview}) {
  const trigger=$('hierarchy'),popup=$('layersMenu'),list=$('layerList')
  let current,path=[],full=false
  const depth=n=>en?'Level '+n:n+'단계'
  function update(el) {
    if (current!==el && popup.matches(':popover-open')) popup.hidePopover()
    current=el
    path=el && !el.isDrawing && !el.isCopy?family(el,full):[]
    const top=path.length===1
    $('level').textContent=path.length ? (top?t('최상위'):depth(path.length)):el?.isCopy?t('복제본'):t('그리기')
    $('up').disabled=path.length<2
    trigger.disabled=!path.length
    trigger.title=path.length ? path.map(label).join(' › '):''
  }
  function layout() {
    if (!popup.matches(':popover-open')) return
    const edge=10,r=trigger.getBoundingClientRect()
    const below=innerHeight-r.bottom
    const above=below<popup.offsetHeight+edge+6 && r.top>below
    const x=Math.min(Math.max(edge,r.left-8),innerWidth-popup.offsetWidth-edge)
    popup.style.maxHeight=(Math.max(110,(above?r.top:below)-edge-6))+'px'
    const y=above?r.top-popup.offsetHeight-6:r.bottom+6
    Object.assign(popup.style,{left:x+'px',top:Math.max(edge,y)+'px'})
  }
  function render() {
    list.replaceChildren()
    const sub=children(current,full)
    const names=new Map()
    for (const el of [...path,...sub]) {
      const name=label(el)
      names.set(name,(names.get(name)??0)+1)
    }
    const add=(node,index)=>{
      const button=document.createElement('button')
      button.style.setProperty('--level',Math.min(index,6))
      button.type='button'
      const here=node===current
      button.innerHTML=icon(here?'cursor':node.childElementCount?'layer':'square')+'<span></span><small></small>'
      const text=label(node)
      const role=elementType(node)
      const name=names.get(text)>1 && role!==text?text+' · '+role:text
      button.querySelector('span').textContent=name
      button.querySelector('small').textContent=index===0?t('최상위'):here?t('선택됨'):depth(index+1)
      button.title=name
      button.setAttribute('aria-current',String(here))
      button.onpointerenter=button.onfocus=()=>preview(node)
      button.onclick=()=>{
        const trail=[]
        const which=path.indexOf(node)
        if (which>=0) trail.push(...path.slice(which+1).reverse())
        popup.hidePopover()
        select(node,trail)
      }
      list.append(button)
    }
    path.forEach(add)
    if (sub.length) {
      const info=document.createElement('h3')
      info.textContent=t('하위 요소')+' · '+sub.length
      list.append(info)
      sub.forEach(el=>add(el,path.length))
    }
    $('showWrappers').checked=full
    layout()
    list.querySelector('[aria-current=true]')?.focus({preventScroll:true})
    list.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
  }
  $('showWrappers').onchange=e=>{
    full=e.target.checked
    update(current)
    render()
  }
  popup.onpointerleave=()=>preview(null)
  popup.addEventListener('toggle',()=>{
    const open=popup.matches(':popover-open')
    trigger.setAttribute('aria-expanded',String(open))
    if (open && path.length) render()
    else preview(null)
  })
  list.onkeydown=e=>{
    const dir={ArrowUp:-1,ArrowDown:1}[e.key]
    if (!dir) return
    e.preventDefault()
    const nodes=[...list.querySelectorAll('button')]
    nodes[nodes.indexOf(document.activeElement)+dir]?.focus()
  }
  window.addEventListener('resize',layout)
  return {update,parent:()=>path.at(-2)}
}
