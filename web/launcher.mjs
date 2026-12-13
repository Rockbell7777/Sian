import {t,en,errorText} from './locale.mjs'
import {welcome} from './welcome.mjs'
import {projectCards} from './projects.mjs'
import {icon} from './icons.mjs'
import {isScene,decodeScene,fromSceneFile} from './import.mjs'

const $=id=>document.getElementById(id)
const names={demo:'내장 예제',vite:'로컬 프로젝트',file:'HTML 파일',url:'로컬 서버',self:'시안 창'}
export function sourceLabel(p) {
  if (!p) return t('보관한 화면')
  if (p.kind==='demo'||p.kind==='self') return t(names[p.kind])
  if (p.kind==='url') return new URL(p.location).pathname==='/' ? t(names.url) : new URL(p.location).pathname
  return p.location.split(/[\\/]/).filter(Boolean).at(p.kind==='file'?-2:-1) || t(names[p.kind])
}
export function sourceChooser({config,open,library,connect,hasPage,confirm,importScene,load}) {
  const refreshGuide=welcome(config)
  const dialog=$('sourceDialog')
  const input=$('sourceInput')
  const file=$('filePicker')
  const feedback=$('sourceError')
  function labels() {
    $('brandName').textContent=en?config.brand.latin:config.brand.name
    $('sessionLabel').textContent=t('세션 ')+config.session
    $('sessionLabel').title=t('세션 이름 · ')+config.session
    if (!hasPage()) document.title=config.brand.name+' · '+config.brand.latin+t(' — 홈')
  }
  labels()
  $('startConnect').onclick=connect
  $('startLibrary').onclick=()=>library()
  $('closeSource').onclick=()=>dialog.close()
  dialog.oncancel=event=>{if(!hasPage()) event.preventDefault()}
  function report(error) {
    feedback.hidden=!error
    feedback.textContent=error?errorText(error):''
  }
  function remember(p) {
    if (['url','file'].includes(p.kind)) config.catalog=[p,...config.catalog.filter(entry=>entry.key!==p.key)]
    return p.key
  }
  let opening=false
  const target=$('targetProject'),newName=$('newProject')
  target.onchange=()=>{
    newName.hidden=target.value!=='@new'
    if (!newName.hidden) newName.focus()
  }
  function selectProject(key) {
    target.value=key
    $('sourceOptions').open=true
    target.onchange()
    if (key!=='@new') input.focus()
    $('sourceForm').scrollIntoView({block:'center'})
  }
  $('createProject').onclick=()=>selectProject('@new')
  function selection() {
    const screen=$('screenTitle').value.trim()
    const details=screen?{screen}:{}
    if (target.value!=='@new') return target.value?{projectKey:target.value,projectTitle:target.selectedOptions[0].textContent,...details}:details
    if (!newName.value.trim()) {
      $('sourceOptions').open=true
      newName.focus()
      throw new Error(t('새 프로젝트 이름을 입력해 주세요.'))
    }
    return {newTitle:newName.value.trim(),...details}
  }
  let refreshId=0
  async function targets(keepSelection=false) {
    const token=++refreshId
    if (!keepSelection) {
      newName.value=$('screenTitle').value=''
      newName.hidden=true
      target.replaceChildren(new Option(t('자동 · 기존 연결 또는 주소와 폴더'),''),new Option(t('＋ 새 프로젝트 만들기'),'@new'))
    }
    const [{saved,titles},rows,history]=await Promise.all([window.sian('workspaces'),window.sian('list'),window.sian('history')])
    if (token!==refreshId) return
    const host=$('projects')
    const expanded=keepSelection?new Set([...host.querySelectorAll('details[open]')].map(el=>el.dataset.project)):null
    projectCards(host,{rows,history,load,library,run:runLatest,add:selectProject,expanded})
    $('projectIntro').hidden=!!host.children.length
    config.workspaceTitles=titles
    for (const button of $('sourceGroups').querySelectorAll('button[data-source]')) {
      const row=config.catalog.find(p=>p.key===button.dataset.source)
      if (row) label(button,row)
    }
    const choices=new Map(saved.map(s=>[s.key,s.title]))
    for (const p of config.catalog) if (p.kind==='vite' && !choices.has(p.key)) choices.set(p.key,p.title)
    const selected=target.value
    target.replaceChildren(new Option(t('자동 · 기존 연결 또는 주소와 폴더'),''))
    for (const [key,title] of choices) if (!['sian-self','demo'].includes(key)) target.add(new Option(title,key))
    target.add(new Option(t('＋ 새 프로젝트 만들기'),'@new'))
    if (selected && [...target.options].some(o=>o.value===selected)) target.value=selected
    newName.hidden=target.value!=='@new'
  }
  async function runLatest(row) {
    if (opening) return
    opening=true
    try {
      const known=config.catalog.find(p=>p.key===row.project)
      if (!known || row.source?.kind==='url') {
        if (!await confirm(t('최신 원본을 실행할까요?'),(row.source?.location||row.projectTitle)+t('\n\n저장한 장면은 그대로 남아요. 로그인이나 당시 진행 상황은 복원되지 않아요.'),t('실행'),true)) return
      }
      const entry=known||await window.sian('register',row.source.location)
      if (entry.key!==row.project) throw new Error(t('저장한 원본과 위치가 달라요. 파일이나 주소를 다시 선택하세요.'))
      dialog.close()
      await open(entry,{projectKey:row.projectKey,projectTitle:row.projectTitle},false)
    } catch(err) {report(err)} finally {opening=false}
  }
  async function choose(value,pasted) {
    if (opening) return
    opening=true
    report()
    try {
      const track=value==='demo'?{}:selection()
      if (pasted || (value==='@picker' && /\.sian$/i.test(file.files[0]?.name))) {
        const data=decodeScene(pasted||await fromSceneFile(file.files[0]))
        if (!dialog.open) return
        const title=track.newTitle||track.projectTitle||await window.sian('workspaceFor',data.origin)
        if (!dialog.open) return
        const message=data.snapshot.screen+' · '+data.width+' × '+data.height+'\n'+data.origin+t('\n저장할 프로젝트 · ')+title+
          t('\n\n이 장면만 보관함에 저장해요. 로그인과 실행 상태는 가져오지 않아요. 토론 준비 전에는 AI에 공유되지 않아요.')
        const original=document.title
        document.title=config.brand.name+' · '+config.brand.latin+t(' — 장면 가져오기')
        let accepted
        try {accepted=await confirm(t('이 장면을 가져올까요?'),message,t('가져오기'),true,{focusConfirm:true})}
        finally {document.title=original}
        if (accepted) {
          dialog.close()
          if (await importScene(data,track)) input.value=''
        }
        return
      }
      const p=value==='@picker' ? await window.sian('file') : await window.sian('register',value)
      if (!dialog.open) return
      if (['file','url'].includes(p.kind)) input.value=p.location
      dialog.close()
      if (await open(p,track)) input.value=''
    } catch (err) {report(err)} finally {
      opening=false
      if (value==='@picker') file.value=''
    }
  }
  $('sourceForm').onsubmit=event=>{event.preventDefault();choose(input.value)}
  input.oninput=()=>report()
  $('fileOpen').onclick=()=>{file.value='';file.click()}
  file.onchange=()=>{if(file.files[0]) choose('@picker')}
  // A shell drop in the chooser is equivalent to selecting a single file.
  // Elsewhere never let a dragged file navigate away from the editor.
  const accepting=()=>dialog.open && !opening && !document.querySelector('dialog[open]:not(#sourceDialog)')
  document.addEventListener('paste',event=>{
    if (!accepting()) return
    const text=event.clipboardData?.getData('text/plain')
    if (!isScene(text)) return
    event.preventDefault()
    choose('@paste',text)
  })
  const clearDrop=()=>dialog.classList.remove('dropping')
  document.addEventListener('dragover',event=>{
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    const allowed=accepting() && dialog.contains(event.target)
    event.dataTransfer.dropEffect=allowed?'copy':'none'
    dialog.classList.toggle('dropping',allowed)
  })
  dialog.addEventListener('dragleave',event=>{if (!dialog.contains(event.relatedTarget)) clearDrop()})
  dialog.addEventListener('close',clearDrop)
  document.addEventListener('drop',event=>{
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    clearDrop()
    if (!accepting() || !dialog.contains(event.target)) return
    const {files}=event.dataTransfer
    if (files.length!==1 || !/\.(html?|sian)$/i.test(files[0].name)) {
      report(t('HTML 파일이나 시안 장면(.sian) 한 개를 놓아 주세요.'))
      return
    }
    file.files=files
    choose('@picker')
  })
  $('demo').onclick=()=>choose('demo')
  function action(row,connected) {
    const button=document.createElement('button')
    button.textContent=connected?(row.kind==='vite'?t('다시 연결'):t('등록')):t('연결 해제')
    button.className='shortcut'
    button.dataset.key=row.key
    button.setAttribute('aria-label',row.title+' '+button.textContent)
    button.title=connected?t('바로가기에 추가'):t('바로가기에서만 해제해요. 시안과 버전은 남아요.')
    button.onclick=async()=>{
      if (!connected && !await confirm(t('프로젝트 연결을 해제할까요?'),row.title+t(' 바로가기를 해제해요.\n')+
        (row.kind==='vite'?t('아래의 연결 해제한 프로젝트에서 다시 연결할 수 있어요.'):t('최근에 연 화면에서 다시 등록할 수 있어요.'))+
        t('\n\n원본 파일과 보관함의 시안·버전은 그대로 남아요.'),t('연결 해제'),true)) return
      try {
        const {flags,detached,source}=await window.sian('shortcut',{key:row.key,connected})
        Object.assign(config,{flags,detached})
        if (row.kind==='vite') config.catalog=connected?[...config.catalog,source]:config.catalog.filter(p=>p.key!==row.key)
        fill()
        await targets()
      } catch (err) {report(err)}
    }
    return button
  }
  function label(button,row) {
    const destination=config.workspaceTitles?.[row.key]
    const title=destination && destination!==row.title ?
      (row.kind==='url'?destination:row.title+' · '+destination) : row.title
    button.querySelector('b').textContent=title+(hasPage() && row.key===$('project').value?t(' · 현재 화면'):'')
    button.title=t(names[row.kind])+' · '+row.location+(destination?t('\n보관함 · ')+destination:'')
  }
  function group(title,sources,canForget) {
    if (!sources.length) return
    const heading=document.createElement('h3')
    heading.textContent=title
    $('sourceGroups').append(heading)
    if (!canForget) {
      const help=document.createElement('p')
      help.textContent=(sources.some(p=>p.kind==='vite')?t('설정 파일에 지정한 폴더와 직접 등록한 주소·파일'):t('직접 등록한 주소·파일'))+t('의 바로가기예요. 연결을 해제해도 보관함은 유지돼요.')
      help.className='shortcutHint'
      $('sourceGroups').append(help)
    }
    for (const row of sources) {
      const line=document.createElement('div')
      line.className='sourceRow'
      const button=document.createElement('button')
      button.dataset.source=row.key
      button.innerHTML=icon(({file:'folder',url:'globe',vite:'project'})[row.kind])+'<span><b></b><small></small></span>'
      label(button,row)
      button.querySelector('small').textContent=row.location
      button.onclick=()=>choose(row.key)
      line.append(button,action(row,canForget))
      if (canForget) {
        const remove=document.createElement('button')
        remove.innerHTML=icon('close')
        remove.title=t('최근 목록에서 지우기 · 저장한 시안은 유지돼요')
        remove.setAttribute('aria-label',row.title+t(' 최근 목록에서 지우기'))
        remove.onclick=async()=>{
          try {
            await window.sian('forget',row.key)
            config.catalog=config.catalog.filter(p=>p.key!==row.key)
            fill()
            await targets(true)
          } catch (err) {report(err)}
        }
        line.append(remove)
      }
      $('sourceGroups').append(line)
    }
  }
  function fill() {
    $('sourceGroups').replaceChildren()
    group(t('최근에 연 화면'),config.catalog.filter(p=>['file','url'].includes(p.kind) && config.flags[p.key]!=='saved'),true)
    group(t('원본 바로가기'),config.catalog.filter(p=>p.kind==='vite'||config.flags[p.key]==='saved'),false)
    if (!config.detached.length) return
    const details=document.createElement('details')
    details.id='detached'
    const summary=document.createElement('summary')
    summary.textContent=t('연결 해제한 프로젝트 ')+config.detached.length+(en?'':'개')
    details.append(summary)
    for (const row of config.detached) {
      const line=document.createElement('div')
      line.className='row'
      const name=document.createElement('span')
      name.textContent=row.title
      line.append(name,action(row,true))
      details.append(line)
    }
    $('sourceGroups').append(details)
  }
  function show(err,location) {
    fill()
    if (!hasPage()) document.title=config.brand.name+' · '+config.brand.latin+t(' — 홈')
    $('sourceOptions').open=false
    targets().catch(report)
    if (location!==undefined || !err) input.value=location??''
    report(err)
    $('closeSource').hidden=!hasPage()
    dialog.classList.toggle('first',!hasPage())
    if (!dialog.open) dialog.showModal()
    input.focus({preventScroll:true})
    dialog.scrollTop=0
  }
  function relabel() {
    refreshGuide()
    labels()
    feedback.hidden=true
    const expanded=$('detached')?.open
    fill()
    if (expanded && $('detached')) $('detached').open=true
    targets(true).catch(report)
  }
  return {show,remember,selection,relabel,refresh(){if (dialog.open) targets(true).catch(report)}}
}
