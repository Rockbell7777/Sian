import {en,errorText} from './locale.mjs'
import {icon} from './icons.mjs'
import {scene} from './scene.mjs'
import {mount} from './freeze.mjs'
import {brief} from './brief.mjs'

const $=id=>document.getElementById(id)
const ui=(ko,english)=>en?english:ko
const call=(method,arg)=>window.sian(method,arg)
function el(tag,cls='',text='') {
  const node=document.createElement(tag)
  if (cls) node.className=cls
  if (text) node.textContent=text
  return node
}
function button(label,glyph,handler,cls='') {
  const node=el('button',cls)
  node.title=label
  node.setAttribute('aria-label',label)
  if (glyph) node.innerHTML=icon(glyph)
  node.append(el('span','',label))
  node.onclick=handler
  return node
}
const pressed=(node,on)=>node.setAttribute('aria-pressed',String(on))
const tagOf=item=>item.resultOf?ui('반영본','Result'):null
const statusOf=item=>item.base?'v'+item.base+(item.dirty?' +':''):ui('초안','Draft')
const reference=item=>({id:item.id,version:item.version})

// Fit the original viewport as a single surface, including the annotation
// canvas. A sandboxed, script-free copy is used for every comparison tile.
function previews() {
  const sizes=new ResizeObserver(records=>{
    for (const {target,contentRect:{width,height}} of records) {
      const surface=target.querySelector('.optionCanvas')
      if (!surface || !width || !height) continue
      const scale=Math.min(width/surface.offsetWidth,height/surface.offsetHeight)
      surface.style.transform='translate(-50%,-50%) scale('+scale+')'
    }
  })
  const waiting=new IntersectionObserver(records=>{
    for(const {target,isIntersecting} of records) {
      if (!isIntersecting) continue
      waiting.unobserve(target)
      preview(target,target.option)
    }
  },{rootMargin:'180px'})
  async function preview(host,item) {
    try {
      const value=await call('load',item.id)
      if (!host.isConnected) return
      if (item.revision!==value.revision) throw Error(ui('다시 열어 최신 편집을 확인하세요.','Reopen to see recent edits.'))
      const frame=el('iframe'),ink=el('canvas'),surface=el('div','optionCanvas')
      frame.setAttribute('sandbox','allow-same-origin')
      frame.title=item.screen
      frame.tabIndex=-1
      const {width,height}=value
      Object.assign(ink,{width,height,hidden:true})
      Object.assign(surface.style,{width:width+'px',height:height+'px'})
      surface.append(frame,ink)
      surface.inert=true
      host.replaceChildren(surface)
      sizes.observe(host)
      const doc=await mount(frame,value.snapshot,value.view)
      if (!host.isConnected) return
      scene(doc,ink).paint(value.edits)
      host.dataset.ready='true'
    } catch (err) {
      if (host.isConnected) host.replaceChildren(el('span','',errorText(err)))
    }
  }
  return {
    add(host,item) {host.option=item;waiting.observe(host)},
    clear(){sizes.disconnect();waiting.disconnect()}
  }
}

export function createComparisons({modal,flush,load,run,current,home,selection,toast,send,canOpen,hasPage,refresh}) {
  const dialog=el('dialog')
  dialog.id='comparison'
  dialog.setAttribute('aria-labelledby','boardTitle')
  const progress=el('dialog')
  progress.id='batchLoading'
  progress.setAttribute('aria-live','polite')
  progress.oncancel=e=>e.preventDefault()
  document.body.append(dialog,progress)
  const previewsById=previews()
  const file=$('filePicker')
  let state,active,anchor,partner,mode='grid',working=false,queuedPicker,link
  let dirty=0,saved=0,queue=Promise.resolve(),timer,hasConflict=false
  const groupRef=()=>({group:state.id,ref:state.items[0].id})
  const get=id=>state.items.find(item=>item.id===id)
  const focused=()=>get(active)
  const base=()=>state.items.find(item=>item.role==='base')
  const payload=()=>({...groupRef(),revision:state.revision,title:state.title,
    items:state.items.map(({id,revision,role,note})=>({id,revision,role,note}))})
  function info() {
    if (!dialog.open || !state) return
    return {mode:'compare',group:state.id,projectKey:state.projectKey,title:state.title,
      candidates:state.items.map(({id,screen,original,width,height})=>({id,screen,original,width,height}))}
  }
  function report(err) {
    if (!dialog.open && $('sourceDialog').open) {
      $('sourceError').textContent=errorText(err)
      $('sourceError').hidden=false
      return
    }
    if (!dialog.open) {toast(errorText(err),5800);return}
    $('boardError').hidden=false
    $('boardMessage').textContent=errorText(err)
  }
  function persist() {
    clearTimeout(timer)
    queue=queue.catch(()=>{}).then(async()=>{
      if (dirty===saved || !state) return
      const rev=dirty
      try {
        const result=await call('updateComparison',payload())
        state.revision=result.revision
        saved=rev
        if (saved===dirty && $('boardStatus')) $('boardStatus').textContent=ui('저장됨','Saved')
        if (hasConflict) {hasConflict=false;$('boardError').hidden=true}
      } catch (err) {
        hasConflict=true
        $('boardStatus').textContent=ui('저장 실패','Unsaved')
        report(err)
        throw err
      }
    })
    return queue
  }
  function changed(delay=0) {
    dirty++
    $('boardStatus').textContent=ui('저장 중','Saving')
    clearTimeout(timer)
    if (delay) timer=setTimeout(()=>persist().catch(()=>{}),delay)
    else persist().catch(()=>{})
  }
  async function commit() {
    if (dirty!==saved || hasConflict) await persist()
    if (dirty!==saved) await persist()
  }
  async function protect(action) {
    if (working) return
    working=true
    dialog.inert=true
    try {
      await commit()
      return await action()
    } catch (err) {report(err)}
    finally {working=false;dialog.inert=false}
  }
  async function wait(label,fn) {
    progress.textContent=label
    progress.showModal()
    try {return await fn()} finally {progress.close()}
  }
  const onError=fn=>()=>Promise.resolve().then(fn).catch(report)
  const historyTitle=()=>ui('버전 기록','Versions')
  function chrome() {
    const bar=el('div','boardBar')
    const exit=button(ui('비교 닫기','Close comparison'),'back',()=>leave(),'iconOnly')
    exit.id='leaveBoard'
    const title=el('div','boardHeading')
    const heading=el('h2','',state.title)
    heading.id='boardTitle'
    heading.title=state.title
    const {width,height}=state.items[0]
    const details=el('div','boardDetails')
    const status=el('span','',ui('저장됨','Saved'))
    status.id='boardStatus'
    details.append(ui('화면 '+state.items.length+'개',state.items.length+' screens')+' · '+width+' × '+height+' · ',status)
    const rename=button(ui('비교 이름 변경','Rename set'),'pencil',()=>editTitle(),'iconOnly')
    const row=el('div','boardName')
    row.append(heading,rename)
    title.append(row,details)
    const tabs=el('div','boardTabs')
    tabs.setAttribute('role','group')
    tabs.setAttribute('aria-label',ui('비교 방식','Layout'))
    for(const [id,ko,english,glyph] of [['grid','모아 보기','Grid','project'],['pair','나란히','Pair','compare'],['focus','크게 보기','Focus','expand']]) {
      const b=button(ui(ko,english),glyph,()=>switchMode(id))
      b.dataset.mode=id
      b.disabled=id==='pair' && state.items.length<2
      tabs.append(b)
    }
    const actions=el('div','boardActions')
    const ask=button(ui('대안 요청문','Design brief'),'chat',onError(()=>brief(modal,{...groupRef(),available:12-state.items.length})))
    ask.id='askMore'
    ask.disabled=state.items.length>=12
    const add=button(ui('후보 추가','Add option'),'folder',()=>requestFiles({append:true}),'bordered')
    add.id='addCandidate'
    add.disabled=state.items.length>=12
    actions.append(ask,add)
    bar.append(exit,title,tabs,actions)
    const body=el('div','boardBody')
    const left=el('div','compareLeft')
    const controls=el('div','slotControl')
    const prev=button(ui('이전 후보','Previous'),'back',()=>step(-1),'iconOnly')
    const next=button(ui('다음 후보','Next'),'arrow',()=>step(1),'iconOnly')
    const target=el('select')
    target.id='anchorOption'
    target.setAttribute('aria-label',ui('왼쪽에 고정할 화면','Pin on left'))
    for(const i of state.items) target.add(new Option(i.screen,i.id))
    target.onchange=()=>{
      const previous=anchor
      anchor=Number(target.value)
      if (active===anchor) active=previous
      update()
    }
    const count=el('span')
    count.id='optionPosition'
    controls.append(target,prev,count,next)
    const gallery=el('div','gallery')
    gallery.id='gallery'
    const inspector=el('div','optionInspector')
    inspector.id='optionInspector'
    left.append(gallery,controls)
    body.append(left,inspector)
    const foot=el('div','boardFooter')
    const summary=el('div','selectionSummary')
    summary.id='selectionSummary'
    const share=button(ui('토론 준비','Prepare review'),'chat',()=>prepare(),'primary')
    share.id='shareBoard'
    foot.append(summary,share)
    const error=el('div')
    error.id='boardError'
    error.hidden=true
    error.setAttribute('role','alert')
    const message=el('span')
    message.id='boardMessage'
    error.append(message,button(ui('다시 읽기','Reload'),'refresh',onError(reload)))
    dialog.replaceChildren(bar,error,body,foot)
    gallery.style.setProperty('--items',state.items.length)
    for (const item of state.items) gallery.append(tile(item))
  }
  function tile(item) {
    const tile=el('article','optionTile')
    tile.dataset.id=item.id
    const text=el('div','tileTitle')
    const name=el('strong','',item.screen)
    name.title=item.screen
    const order=el('span','tileIndex',letter(item))
    if (item.original) order.innerHTML=icon('picture')
    const badge=el('span','roleLabel')
    text.append(order,name,badge)
    const edit=button(ui('편집','Edit'),'cursor',()=>editCandidate(item),'tileEdit')
    const bar=el('div','tileHeader')
    bar.append(text,edit)
    const picture=el('div','optionPicture',ui('불러오는 중…','Loading…'))
    const hit=el('button','tileTarget')
    hit.title=ui('클릭해 선택 · 더블클릭해 크게 보기','Click to select · double-click to enlarge')
    hit.setAttribute('aria-label',item.screen)
    hit.onclick=()=>activate(item.id)
    hit.ondblclick=()=>switchMode('focus')
    picture.inert=true
    tile.append(bar,picture,hit)
    previewsById.add(picture,item)
    return tile
  }
  function letter(item) {
    return item.original?'0':String.fromCharCode(65+state.items.filter(i=>!i.original).indexOf(item))
  }
  function activate(id) {
    if (id===active) return
    active=id
    update()
  }
  function switchMode(value) {
    mode=value
    if (mode==='pair' && anchor===active) anchor=state.items.find(item=>item.id!==active)?.id
    update()
  }
  function step(delta) {
    const choices=state.items.filter(i=>mode!=='pair'||i.id!==anchor)
    const index=choices.findIndex(i=>i.id===active)
    activate(choices[(index+(index===-1 && delta<0?1:0)+delta+choices.length)%choices.length].id)
    if (mode==='grid') dialog.querySelector('.optionTile.active')?.scrollIntoView({block:'nearest'})
  }
  function roles() {
    for (const tile of dialog.querySelectorAll('.optionTile')) {
      const item=get(Number(tile.dataset.id))
      tile.dataset.role=item.role
      const badge=tile.querySelector('.roleLabel')
      badge.textContent=(item.role==='base'?ui('기본안','Base'):item.role==='reference'?ui('참고','Ref'):tagOf(item))||statusOf(item)
      badge.title=statusOf(item)+(item.note?' · '+item.note:'')
    }
    const choose=base(),refs=state.items.filter(i=>i.role==='reference')
    const summary=$('selectionSummary')
    const caption=el('strong','',choose?ui('기본안 · ','Base · ')+choose.screen:ui('기본안을 골라 주세요','Choose your base design'))
    const value=refs.length?ui('참고 · ','References · ')+refs.map(i=>i.screen).join(', '):ui('참고할 후보도 함께 보낼 수 있어요.','Add references from other options.')
    const tip=el('span','',value)
    caption.title=caption.textContent
    tip.title=value
    summary.replaceChildren(caption,tip)
    $('shareBoard').disabled=!choose
  }
  function update() {
    const item=focused()
    if (mode==='pair') {
      if (active!==anchor) partner=active
      else if (!get(partner) || partner===anchor) partner=state.items.find(i=>i.id!==anchor)?.id
    }
    dialog.dataset.mode=mode
    for(const tab of dialog.querySelectorAll('button[data-mode]')) pressed(tab,tab.dataset.mode===mode)
    for(const tile of dialog.querySelectorAll('.optionTile')) {
      const id=Number(tile.dataset.id),on=id===active
      tile.classList.toggle('active',on)
      pressed(tile.querySelector('.tileTarget'),on)
      tile.hidden=mode!=='grid' && !on && !(mode==='pair' && (id===anchor || id===partner))
      tile.style.order=mode==='pair' && id===anchor?'-1':''
    }
    $('anchorOption').hidden=mode!=='pair'
    $('anchorOption').value=String(anchor)
    $('optionPosition').textContent=(state.items.indexOf(item)+1)+' / '+state.items.length
    roles()
    renderPanel(item)
  }
  function renderPanel(item) {
    const panel=$('optionInspector')
    const heading=el('div','optionName')
    const title=el('h3','',item.screen)
    title.title=item.screen
    const order=el('span','tileIndex',letter(item))
    if (item.original) order.innerHTML=icon('picture')
    const version=el('span','optionVersion',statusOf(item))
    if (item.baseProjectVersion) version.title=ui('프로젝트 v','Project v')+item.baseProjectVersion
    heading.append(order,title,version)
    const buttons=el('div','candidateChoice')
    const main=button(ui('기본안으로','Use as base'),'check',()=>{
      const unset=item.role==='base'
      if (base()) base().role='none'
      item.role=unset?'none':'base'
      changed()
      refreshRoles()
    })
    main.id='setBase'
    const include=button(ui('참고에 포함','Reference'),'bookmark',()=>{
      item.role=item.role==='reference'?'none':'reference'
      changed()
      refreshRoles()
    })
    include.id='includeReference'
    buttons.append(main,include)
    const field=el('label','optionNote',ui('이 안에서 가져올 부분','What to keep'))
    const textarea=el('textarea')
    textarea.id='candidateNote'
    textarea.maxLength=2000
    textarea.rows=4
    textarea.placeholder=ui('예) 정렬 메뉴만 가져오고 위치는 유지','e.g. Keep the sort menu in this position')
    textarea.value=item.note
    textarea.oninput=()=>{item.note=textarea.value;changed(180);refreshRoles()}
    textarea.onblur=()=>{if (saved!==dirty) persist().catch(()=>{})}
    field.append(textarea)
    const hint=el('p','choiceHint')
    function refreshRoles() {
      pressed(main,item.role==='base')
      pressed(include,item.role==='reference')
      include.disabled=item.role==='base'
      hint.textContent=item.role==='none'?ui('이 안의 메모는 선택해야 전달돼요.','Select this option to include its notes.'):
        ui('이 안의 메모와 편집 내용이 전달돼요.','Includes this note and the edits.')
      roles()
    }
    refreshRoles()
    const operations=el('div','optionOps')
    const edit=button(ui('직접 편집','Edit design'),'cursor',()=>editCandidate(item),'bordered')
    edit.id='editCandidate'
    const duplicate=button(ui('복제','Duplicate'),'copy',()=>protect(async()=>{
      const next=await call('duplicateCandidate',{...groupRef(),id:item.id,revision:state.revision})
      display(next,next.items.at(-1).id)
    }),'bordered')
    duplicate.id='duplicateCandidate'
    duplicate.disabled=state.items.length>=12
    const preview=button(ui('원본 실행','Run source'),'play',()=>runCandidate(item))
    preview.id='runCandidate'
    const history=button(historyTitle(),'history',()=>versions(item))
    history.id='candidateHistory'
    operations.append(edit,duplicate,preview,history)
    const result=button(ui('반영본 등록','Add implementation'),'picture',()=>requestFiles({append:true,asResult:true}))
    result.id='addImplementation'
    result.title=ui('토론 준비한 기본안에 실제 구현 결과를 연결해요.','Link the implemented HTML to the prepared base version.')
    const prepared=state.prepared
    result.disabled=!prepared || state.items.length>=12
    const details=el('p','linkHint',item.resultOf?ui('프로젝트 v'+item.resultOf+'의 반영본','Implementation of project v'+item.resultOf):
      prepared?ui(`${prepared.screen} v${prepared.version}에 구현 결과를 연결해요.`,`Link the implementation to ${prepared.screen} v${prepared.version}.`):
        ui('토론 준비 후 기본안에 구현 결과를 연결해요.','Link an implementation to a prepared base.'))
    panel.replaceChildren(heading,buttons,field,hint,operations,result,details)
    panel.scrollTop=0
  }
  function display(value,chosen,reset=false) {
    const fresh=reset || state?.id!==value.id
    previewsById.clear()
    state=value
    hasConflict=false
    saved=dirty=0
    if (fresh) {mode='grid';anchor=undefined}
    active=get(chosen)?.id??base()?.id??state.items.find(i=>!i.original)?.id??state.items[0].id
    if (!get(anchor)) anchor=state.items.find(i=>i.id!==active)?.id
    if (state.items.length<2) mode='focus'
    chrome()
    $('sourceDialog').close()
    if (!dialog.open) dialog.showModal()
    document.title='시안 · Sian — '+state.title
    update()
    $('leaveBoard').focus({preventScroll:true})
    if (mode==='grid') dialog.querySelector('.optionTile.active')?.scrollIntoView({block:'nearest'})
  }
  async function reload() {
    if (hasConflict && !await modal(ui('최신 묶음을 다시 열까요?','Reload comparison?'),ui('저장하지 못한 메모와 선택을 다른 창의 내용으로 교체해요. 필요한 문구를 먼저 복사하세요.','Unsaved notes and choices will be replaced. Copy any unsaved text first.'),ui('다시 읽기','Reload'),true)) return
    const value=await call('comparison',groupRef())
    display(value,active)
  }
  async function editTitle() {
    const input=el('input','setName')
    input.maxLength=80
    input.value=state.title
    input.setAttribute('aria-label',ui('비교 이름','Comparison title'))
    if (await modal(ui('비교 이름 변경','Rename comparison'),input,ui('저장','Save'),true) && input.value.trim()) {
      state.title=input.value.trim()
      $('boardTitle').textContent=$('boardTitle').title=state.title
      document.title='시안 · Sian — '+state.title
      changed()
    }
  }
  function detach() {
    previewsById.clear()
    dialog.close()
    dialog.replaceChildren()
  }
  async function leave() {
    await protect(async()=>{
      await call('closeComparison',groupRef())
      detach()
      link=null
      if (hasPage()) await refresh()
      else await home()
    })
  }
  async function editCandidate(item) {
    await protect(async()=>{
      detach()
      link={...groupRef(),id:item.id}
      if (!await load(item.id)) display(state,item.id)
    })
  }
  async function runCandidate(item) {
    await protect(async()=>{
      const [row]=(await call('library')).rows.filter(row=>row.id===item.id)
      const source=row?.source
      if (!source || !['file','url','demo'].includes(source.kind)) throw Error(ui('원본을 실행할 수 없어요. 편집 사본은 그대로 남아요.','Source unavailable. The saved copy is still editable.'))
      if (!await modal(ui('원본을 실행할까요?','Run the source?'),source.location+'\n\n'+ui('저장한 편집은 유지돼요. 현재 파일의 스크립트가 실행됩니다.','Edits are preserved. Scripts in the current source will run.'),ui('실행','Run'),true)) return
      const entry=await call('register',row.project==='demo'?'demo':source.location)
      if (entry.key!==row.project) throw Error(ui('원본 경로를 확인하세요.','Check the source path.'))
      detach()
      link={...groupRef(),id:item.id}
      let failure
      if (!await run(entry,{projectKey:row.projectKey,projectRef:item.id,projectTitle:row.projectTitle,continuing:true,comparisonId:state.id},false,err=>{failure=err})) {
        display(state,item.id)
        throw failure || Error(ui('원본을 실행할 수 없어요. 편집 사본은 그대로 남아요.','Source unavailable. The saved copy is still editable.'))
      }
    })
  }
  async function versions(item) {
    await protect(async()=>{
      const index=await call('library')
      const records=index.history.filter(i=>i.id===item.id)
      const section=el('div','optionHistory')
      section.append(el('p','',ui('이 후보만 복원해요. 아직 저장하지 않은 수정은 별도로 보관해요.','Only this option is restored. Unsaved edits are backed up.')))
      const save=button(ui('현재 편집을 버전으로 저장','Save current edit as version'),'saved',()=>$('dialog').close('save'),'bordered')
      save.disabled=!item.dirty
      save.id='saveCheckpoint'
      section.append(save)
      for (const entry of records) {
        const line=el('div','versionChoice')
        const text=el('span','','v'+entry.version+' · '+(entry.kind==='backup'?ui('복원 전 초안','Backup'):entry.title))
        text.append(el('small','',ui('프로젝트 v','Project v')+entry.projectVersion+' · '+new Date(entry.created).toLocaleString(en?'en-US':'ko-KR')))
        const restore=button(ui('복원','Restore'),'reset',()=>$('dialog').close('restore:'+entry.version))
        restore.disabled=entry.base && !item.dirty
        restore.dataset.version=entry.version
        line.append(text,restore)
        section.append(line)
      }
      const result=await modal(item.screen+' · '+historyTitle(),section,ui('닫기','Close'))
      if (result==='save') await call('checkpoint',{id:item.id,revision:item.revision,title:item.screen})
      else if (result?.startsWith('restore:')) await call('restore',{id:item.id,revision:item.revision,version:Number(result.split(':')[1])})
      else return
      await reload()
    })
  }
  async function prepare() {
    await protect(async()=>{
      const ref=groupRef()
      const selection=state.items.filter(i=>i.role!=='none')
      const names=selection.map(i=>(i.role==='base'?ui('기본안','Base'):ui('참고안','Reference'))+' · '+i.screen).join('\n')
      if (!await modal(ui('선택한 안을 토론할까요?','Prepare selected designs?'),names+'\n\n'+ui('선택한 화면과 메모만 토론 버전으로 고정해요. 이 연결의 이전 토론 대상을 교체하고, 연결한 MCP에서 선택한 버전들을 읽을 수 있게 해요.','Only these screens and notes will be shared with connected MCP clients. This replaces the previous review on this connection.'),ui('토론 준비','Prepare review'),true)) return
      const review=await call('publishComparison',payload())
      const [primary]=review.items
      let completed=0
      try {
        await wait('',async()=>{
          for (const item of review.items) {
            progress.textContent=ui('토론 이미지 준비 중','Preparing images')+'  '+(++completed)+' / '+review.items.length
            await call('prepare',reference(item))
          }
        })
      } catch (err) {
        report(Error(ui('버전은 저장됐어요. 토론 준비를 다시 눌러 주세요. ','Versions saved. Retry preparing images. ')+errorText(err)))
        return
      }
      await send({...primary,comparison:review})
      const next=await call('comparisonInfo',ref)
      display(next,active)
    })
  }
  function requestFiles(options={}) {
    if (working) return
    queuedPicker=options
    file.value=''
    file.accept='.html,.htm'
    file.multiple=!options.asResult
    file.click()
  }
  function resetPicker() {
    queuedPicker=undefined
    file.accept='.htm,.html,.sian'
    file.multiple=true
  }
  file.addEventListener('cancel',resetPicker)
  function picked() {
    if (!queuedPicker) return false
    const options=queuedPicker
    resetPicker()
    onError(async()=>{
      try {await pick(options.append || options.originalId?{}:selection(),options)}
      finally {file.value=''}
    })()
    return true
  }
  async function pick(track={},options={}) {
    const {append,originalId,asResult}=options
    const files=Array.from(file.files)
    if (!files.length || files.some(f=>!/\.html?$/i.test(f.name))) throw Error(ui('비교할 HTML 파일만 선택해 주세요.','Choose only HTML files.'))
    if ((!append && !originalId && files.length<2) || files.length+(append?state.items.length:originalId?1:0)>12) throw Error(ui('한 묶음에 화면을 2~12개 넣어 주세요.','A set can contain 2–12 screens.'))
    const sources=await call('files')
    if (sources.length!==files.length) throw Error(ui('파일을 다시 선택해 주세요.','Please choose the files again.'))
    const setup=el('div','boardSetup')
    const name=el('input','setName')
    name.placeholder=ui('비교 이름','Comparison title')
    name.value=track.screen || ui('디자인 비교','Design comparison')
    name.maxLength=80
    const original=el('select')
    original.id='chooseOriginal'
    original.add(new Option(ui('모두 후보로 등록','All are design options'),''))
    const line=(title,control)=>{
      const label=el('label','',title)
      label.append(control)
      setup.append(label)
    }
    if (!append) {
      line(ui('비교 이름','Set name'),name)
      if (!originalId) line(ui('원본으로 표시','Mark original'),original)
      else setup.append(el('p','',ui('열어 둔 시안의 현재 상태를 원본으로 함께 보관해요.','The current draft is copied as the original.')))
    }
    const fields=sources.map((s,i)=>{
      original.add(new Option(s.title,i))
      const input=el('input')
      input.value=s.title.replace(/\.html?$/i,'').slice(0,80)
      input.maxLength=80
      line(s.title,input)
      return input
    })
    original.onchange=()=>fields.forEach((f,i)=>{f.disabled=original.value===String(i)})
    setup.append(el('p','',ui('각 HTML의 스크립트를 실행해 장면을 저장합니다. 신뢰하는 파일만 여세요.','Scripts in each HTML file run to capture the screen. Only open trusted files.')))
    if (!await modal(asResult?ui('반영본 연결','Link implementation'):append?ui('후보 추가','Add options'):ui('비교 묶음 만들기','Create comparison'),setup,ui('열기','Open'),true)) return
    const request=append?{...groupRef(),asResult,prepared:asResult?state.prepared:undefined}:{originalId,ref:originalId??track.projectRef,name:name.value.trim()||undefined,project:track.projectKey,newTitle:track.newTitle}
    const chosen=sources.filter((s,i)=>original.value!==String(i))
    if (original.value!=='') request.original=sources[Number(original.value)].location
    request.files=chosen.map(s=>s.location)
    request.labels=fields.filter(f=>!f.disabled).map(f=>f.value)
    await open(request)
  }
  async function open(request) {
    if (working || !canOpen()) throw Error(ui('현재 작업을 마치고 다시 열어 주세요.','Finish the current operation first.'))
    working=true
    try {
      await commit()
      await flush()
      const next=await wait(ui('같은 크기로 화면을 준비하고 있어요…','Preparing screens at the same size…'),()=>call('importComparison',request))
      display(next,request.group && request.files?.length?next.items.at(-1).id:undefined,true)
      return info()
    } finally {working=false}
  }
  async function resume(group,ref,chosen) {
    return protect(async()=>{
      await flush()
      const next=await call('comparison',{group,ref})
      display(next,chosen,group!==state?.id)
    })
  }
  dialog.oncancel=e=>{e.preventDefault();leave()}
  document.addEventListener('keydown',e=>{
    if (!dialog.open || working || e.defaultPrevented || document.querySelector('dialog[open]:not(#comparison)')) return
    if (e.isComposing || e.target.closest('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault()
      step(e.key==='ArrowLeft'?-1:1)
    }
  })
  for(const type of ['dragover','drop']) document.addEventListener(type,e=>{
    if (!dialog.open || working || !e.dataTransfer?.types.includes('Files') ||
        document.querySelector('dialog[open]:not(#comparison)')) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (type==='dragover') {e.dataTransfer.dropEffect='copy';return}
    file.files=e.dataTransfer.files
    pick({},{append:true}).catch(report).finally(()=>{file.value=''})
  },true)
  $('makeBoard').onclick=()=>requestFiles()
  $('makeBrief').onclick=onError(()=>brief(modal,{original:current()}))
  $('openBoard').onclick=onError(async()=>{
    const item=current()
    if (item?.comparisonId) return resume(item.comparisonId,item.id,item.id)
    if (link && item?.id===link.id) return resume(link.group,link.ref,link.id)
    if (!item?.id) return
    await flush()
    requestFiles({originalId:item.id})
  })
  function sync() {
    const item=current(),btn=$('openBoard')
    btn.hidden=!item?.id
    const back=item?.comparisonId || (link && link.id===item?.id)
    btn.classList.toggle('linked',!!back)
    btn.title=btn.ariaLabel=back?ui('비교로 돌아가기','Back to comparison'):ui('이 장면으로 비교 시작','Compare this scene')
    btn.querySelector('span').textContent=back?ui('비교로','Compare'):ui('비교','Compare')
  }
  return {resume,open,pick,picked,info,sync,commit,pending:()=>working || saved!==dirty,
    visible:()=>dialog.open,leave,link:()=>link}
}
