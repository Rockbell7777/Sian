import {t,en} from './locale.mjs'
import {icon} from './icons.mjs'
import {actions,defaults,groups,guide,keyChoices,keyIssue,keyText,label,modifiers,fromKey,extraRedo} from './keymap.mjs'

const $=id=>document.getElementById(id)
const pressed=(button,on)=>button.setAttribute('aria-pressed',String(on))
const normalize=text=>text.toLowerCase().replace(/[\s+]/g,'').replace(/control|컨트롤/g,'ctrl')
  .replaceAll('알트','alt').replace(/쉬프트|시프트/g,'shift').replaceAll('스페이스','space')
const caps=binding=>binding.split('+').map(key=>'<kbd>'+label(key)+'</kbd>').join('<i>+</i>')

export function createKeys({initial,update}) {
  const dialog=$('keys'),list=$('keyList'),search=$('keySearch'),changed=$('changedKeys')
  const edit=$('keyEdit'),base=$('keyBase'),apply=$('keyApply'),preview=$('keyPreview')
  const buttons=[...$('keyOptions').querySelectorAll('button')]
  let keys=initial,group='',onlyChanged=false,action,candidate,saving=false
  function selectGroup(id) {
    group=id
    for (const button of $('keyGroups').children) pressed(button,button.dataset.group===id)
  }
  for (const [id,name,glyph] of [['',t('전체'),'layer'],...groups]) {
    const button=document.createElement('button')
    button.dataset.group=id
    button.innerHTML=icon(glyph)+'<span>'+name+'</span>'
    button.onclick=()=>{
      selectGroup(id)
      onlyChanged=false
      search.value=''
      render()
    }
    $('keyGroups').append(button)
  }
  function render(message='',returnTo='') {
    const scroll=returnTo?list.scrollTop:0
    list.replaceChildren()
    const query=normalize(search.value)
    const count=actions.filter(a=>keys[a.id]!==a.key).length
    changed.querySelector('b').textContent=count
    changed.classList.toggle('hasEdits',!!count)
    pressed(changed,onlyChanged)
    $('resetKeys').disabled=!count
    let found=0
    for (const [id,name] of groups) {
      if (group && group!==id) continue
      const section=document.createElement('section')
      const heading=document.createElement('h3')
      heading.textContent=t(name)
      section.append(heading)
      if (id==='guide') {
        if (onlyChanged) continue
        for (const rowData of guide) {
          const [title,gesture,hint]=rowData.map(t)
          if (!normalize([t(name),title,gesture,hint,...rowData].join(' ')).includes(query)) continue
          const row=document.createElement('div')
          row.className='keyRow fixedKey'
          row.innerHTML='<span>'+title+(hint?'<small>'+hint+'</small>':'')+'</span><span>'+gesture+'</span>'
          section.append(row)
        }
      } else for (const a of actions.filter(a=>a.group===id)) {
        const title=t(a.name)
        const binding=keys[a.id],modified=binding!==a.key
        if (onlyChanged && !modified) continue
        const alias=a.id==='redo' && !modified?keyText(extraRedo):''
        const hint=alias?alias+t('로도 다시 실행할 수 있어요.'):t(a.hint)
        if (!normalize([name,t(name),a.name,title,hint,keyText(binding),binding.replace(/Key|Digit/g,''),a.gesture==='Click'?'클릭 click 세부 선택':''].join(' ')).includes(query)) continue
        const row=document.createElement('button')
        row.className='keyRow'+(modified?' modified':'')
        row.dataset.action=a.id
        row.setAttribute('aria-haspopup','dialog')
        row.setAttribute('aria-label',title+t(' 단축키 변경, ')+keyText(binding)+(modified?t(', 변경됨'):''))
        row.innerHTML='<span>'+title+(hint?'<small>'+hint+'</small>':'')+'</span>'+
          '<span class="keyCaps">'+caps(binding)+'</span>'+icon('pencil')
        row.onclick=()=>configure(a)
        section.append(row)
      }
      if (section.childElementCount>1) {
        found+=section.childElementCount-1
        list.append(section)
      }
    }
    if (!found) {
      const empty=document.createElement('div')
      empty.className='noKeys'
      empty.innerHTML=icon(onlyChanged&&!query?'keyboard':'search')+'<strong>'+
        (onlyChanged&&!query?t('아직 변경한 단축키가 없어요'):t('일치하는 동작이 없어요'))+'</strong><button>'+t('전체 보기')+'</button>'
      empty.querySelector('button').onclick=()=>$('keyGroups').firstElementChild.click()
      list.append(empty)
    }
    $('keysStatus').classList.toggle('hint',!message && !query && group!=='guide')
    $('keysStatus').textContent=message || (query?t('검색 결과 ')+found+(en?'':'개'):
      group==='guide'?t('기본 조작은 고정되어 있어요.'):t('동작을 눌러 단축키를 바꿔 보세요.'))
    list.scrollTop=scroll
    if (returnTo) (list.querySelector('[data-action="'+returnTo+'"]')||changed).focus({preventScroll:true})
  }
  search.oninput=()=>{selectGroup('');render()}
  changed.onclick=()=>{
    onlyChanged=!onlyChanged
    selectGroup('')
    search.value=''
    render()
  }
  $('keysClose').onclick=$('keysDone').onclick=()=>dialog.close()
  $('resetKeys').onclick=()=>configure(null)

  for (const key of keyChoices) base.add(new Option(label(key),key))
  function propose(combo,error='') {
    candidate=combo
    const parts=combo.split('+'),key=parts.pop()
    for (const button of buttons) pressed(button,parts.includes(button.textContent))
    base.value=key
    preview.innerHTML=caps(combo)
    const issue=error || keyIssue(keys,action.id,combo)
    $('keyIssue').textContent=issue
    preview.classList.toggle('invalid',!!issue)
    apply.disabled=!!issue || keys[action.id]===combo
    $('keyDefault').disabled=combo===action.key && !issue
  }
  for (const button of buttons) button.onclick=()=>{
    const mod=button.textContent
    if (action.gesture) propose(mod+'+'+action.gesture)
    else {
      const current=candidate.split('+')
      const newMods=modifiers.filter(m=>current.includes(m)!==(m===mod))
      propose([...newMods,current.at(-1)].join('+'))
    }
  }
  base.onchange=()=>propose([...candidate.split('+').slice(0,-1),base.value].join('+'))
  function configure(item) {
    action=item
    $('keyTitle').textContent=item?t(item.name):t('모든 단축키를 초기화할까요?')
    $('keyPicker').hidden=$('keyDefault').hidden=!item
    $('keyHint').textContent=!item?t('변경한 단축키를 모두 기본값으로 되돌려요. 시안과 메모는 그대로 남아요.'):
      item.gesture?t('함께 누를 키를 하나 선택하세요.'):t('새 조합을 키보드로 누르거나 아래에서 선택하세요.')
    apply.textContent=item?t('저장'):t('초기화')
    apply.disabled=false
    if (item) {
      base.hidden=!!item.gesture
      $('keyDefault').title=t('기본값으로 되돌리기 (')+keyText(item.key)+')'
      propose(keys[item.id])
    }
    edit.showModal()
    if (item) preview.focus()
    else $('keyCancel').focus()
  }
  edit.onkeydown=e=>{
    if (!action || e.isComposing || ['Tab','Escape'].includes(e.key) || e.target===base) return
    if (e.code==='Enter' || e.code==='NumpadEnter') {
      if (e.target===preview) {e.preventDefault();apply.click()}
      return
    }
    if (e.code==='Space' && e.target!==preview) return
    e.preventDefault()
    if (saving || e.repeat) return
    const mod={Control:'Ctrl',Alt:'Alt',Shift:'Shift'}[e.key]
    if (action.gesture) {
      if (mod) propose(mod+'+'+action.gesture)
      else propose(candidate,t('Ctrl, Alt, Shift 중 하나를 선택하세요.'))
    } else if (!mod && e.key!=='Meta') {
      if (e.metaKey || !keyChoices.includes(e.code)) propose(candidate,t('영문, 숫자, 방향키, Space 또는 / , . 키를 사용하세요.'))
      else propose(fromKey(e))
    }
  }
  $('keyDefault').onclick=()=>{propose(action.key);preview.focus()}
  $('keyClose').onclick=$('keyCancel').onclick=()=>edit.close()
  edit.oncancel=e=>{if(saving)e.preventDefault()}
  apply.onclick=async()=>{
    if (saving || apply.disabled) return
    saving=true
    edit.inert=true
    try {
      keys=await window.sian('setKey',action?{id:action.id,binding:candidate}:{reset:true})
      update(keys)
      edit.close()
      if (!action) {onlyChanged=false;selectGroup('');search.value=''}
      render(action?t(action.name)+' · '+keyText(candidate)+t(' 저장됨'):t('기본 단축키로 되돌렸어요.'),action?.id)
      if (!action) $('keysDone').focus()
    } catch {
      const message=t('저장하지 못했어요. 목록을 다시 열어 확인해 주세요.')
      if (action) $('keyIssue').textContent=message
      else $('keyHint').textContent=message
    } finally {edit.inert=saving=false}
  }
  return async function open() {
    if (dialog.open) return
    for (const button of $('keyGroups').children) {
      const group=groups.find(([id])=>id===button.dataset.group)
      button.querySelector('span').textContent=t(group?.[1] || '전체')
    }
    for (const option of base.options) option.textContent=label(option.value)
    selectGroup('')
    search.value=''
    onlyChanged=false
    render()
    dialog.showModal()
    if (matchMedia('(pointer:fine)').matches) search.focus()
    // Another session can update the same local preferences.
    try {
      const current=await window.sian('keymap')
      if (!dialog.open || edit.open || JSON.stringify(keys)===JSON.stringify(current)) return
      keys=current
      update(keys)
      render()
    } catch {
      $('keysStatus').classList.remove('hint')
      $('keysStatus').textContent=t('최근 설정을 읽지 못했어요.')
    }
  }
}
