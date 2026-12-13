import {t,en,bindLanguage,errorText,editCount} from './locale.mjs'
import { addIcons, icon } from './icons.mjs'
import {firstCopy,copySpec} from './copies.mjs'
import {beginStroke,traceStroke,createMark,startId,editName} from './drawing.mjs'
import { mount } from './freeze.mjs'
import {sourceChooser,sourceLabel} from './launcher.mjs'
import {resultSource} from './import.mjs'
import {handoff,openConnection} from './connect.mjs'
import {cleanupReport} from './cleanup.mjs'
import {createLibrary} from './library.mjs'
import {createKeys} from './keys.mjs'
import {actions,defaults,commandFor,modifierKey,matchesGesture,keyText} from './keymap.mjs'
import {layerPicker} from './layers.mjs'
import {appearanceInspector} from './inspector.mjs'
import {pushPlan} from './push.mjs'
import {createComparisons} from './comparisons.mjs'
import { scene, rect, targetAt, placePin, ghostStyle } from './scene.mjs'
import { clamp, round, move, resize, differs, dimensions, summary } from './geometry.mjs'
import {scrollTarget,scrollBy,scrollView,wheelDelta,visibleInScene,scrollbarAt} from './scroll.mjs'

const localize=bindLanguage(document.body)
addIcons()
const $ = id => document.getElementById(id)
const {body} = document
const live = $('live'), copy = $('copy'), layer = $('layer'), workspace = $('workspace')
const small = matchMedia('(max-width:840px)')
const pressed = (el,value) => el.setAttribute('aria-pressed',String(value))
const titleOf = key => key==='demo' ? t('여행 노트') : config.catalog.find(item=>item.key===key)?.title ||
  (draft?.project===key && draft.snapshot.source?.title) ||
  (key.startsWith('file-')?t('저장한 HTML'):key.startsWith('url-')?t('저장한 웹 화면'):key)
const px = n => n+'px'
let chooser,openLibrary,comparisons
let config, liveProject, liveSource, draft, board, selected, trail = []
let liveTrack={},pendingResult,opening
let editing = true, comparing = false, heldKey = null, busy = false
let scale = 1, drag, viewport, folded = small.matches, toastTimer
let originalView,scrollFrame,drawing,clipboard
let previous = [], next = [], noteSession = null, keystrokeGroup
let queue = Promise.resolve(), dirty = 0, stored = 0, saveTimer
const edits = () => draft?.edits || []
const numberOf = id => id ? t('시안 ') + String(id).padStart(2,'0') : t('새 시안')

function dismissToast() {
  clearTimeout(toastTimer)
  $('toast').hidden = true
}
function toast(text,ms=2900) {
  dismissToast()
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(dismissToast,ms)
}
function status(text,state = 'ready') {
  $('status').textContent = text
  $('status').dataset.state = state
}
function error(err) {
  console.error(err)
  toast(errorText(err),6400)
}
function modal(title,content,ok=t('확인'),canCancel=false,{focusConfirm=false}={}) {
  const dialog = $('dialog')
  const actions = content.querySelector?.('[data-dialog-actions]')
  if (actions) $('cancel').before(actions)
  $('dialogTitle').textContent = title
  $('dialogBody').replaceChildren(content)
  $('cancel').hidden = !canCancel
  $('confirm').textContent = ok
  $('confirm').className = actions ? 'bordered' : ok===t('삭제')?'danger':'primary'
  $('cancel').autofocus=ok===t('삭제')
  $('confirm').autofocus=focusConfirm && ok!==t('삭제')
  dialog.returnValue = ''
  return new Promise(resolve=>{
    dialog.onclose = () => {
      actions?.remove()
      resolve(dialog.returnValue)
    }
    dialog.showModal()
    $('dialogBody').scrollTop = 0
  })
}
$('confirm').onclick = ()=>$('dialog').close('yes')
$('cancel').onclick = $('dismiss').onclick = ()=>$('dialog').close('')

async function task(message, fn, onFailure) {
  if (busy || drag) return false
  busy = true
  $('progress').textContent = message
  $('loading').hidden = false
  $('loading').style.inset = '0'
  try {
    await flush()
    await fn()
    return true
  } catch (err) {
    if (onFailure) onFailure(err)
    else if (!draft && !liveProject) chooser.show(err)
    else error(err)
    return false
  } finally {
    busy = false
    $('loading').hidden = true
    render()
  }
}

function persist() {
  clearTimeout(saveTimer)
  // Serialize updates. The first insert assigns the id used by edits made during that insert.
  queue = queue.catch(()=>{}).then(async()=>{
    if (!draft || dirty === stored) return
    const rev = dirty
    const {id,project,width,height,snapshot,revision,edits,view} = draft
    try {
      const meta = await window.sian('save',{id,project,width,height,snapshot:id?undefined:snapshot,revision,edits,view:view??null,
        track:id?undefined:draft.track,reuseUntouched:!id && draft.reuseUntouched,preserveConflict:!!id})
      Object.assign(draft,meta)
      if (meta.conflictCopy) {
        if (liveSource?.sceneId===id) rememberLive(draft)
        identifyDraft(draft)
        toast(t('다른 창에서 같은 화면을 편집해 이 작업은 별도 초안으로 저장했어요.')+' '+draft.screen,7500)
      }
      if (!id && project===liveProject && !draft.track?.resultOf) rememberLive(draft)
      stored = rev
      if (dirty === stored) status(t('저장됨'),'saved')
      sceneName()
    } catch (err) {
      status(t('저장 실패'),'error')
      throw err
    }
  })
  return queue
}
function changed(debounce = 0) {
  dirty++
  status(t('저장 중'),'pending')
  clearTimeout(saveTimer)
  if (debounce) saveTimer=setTimeout(()=>persist().catch(error),debounce)
  else persist().catch(error)
}
async function flush() {
  if (scrollFrame) updateView()
  clearTimeout(saveTimer)
  await persist()
  if (dirty !== stored) await persist()
}
async function trackOpening(promise) {
  opening=promise
  try { await promise }
  finally { opening=null }
}
window.flushSian=async()=>{
  if (drag) endDrag()
  document.activeElement?.blur()
  // A request in an existing window can still be capturing a new page.
  // Its first save precedes the dirty counter used for subsequent edits.
  if (opening) await opening
  await comparisons?.commit()
  await flush()
}
window.addEventListener('beforeunload', e=>{
  if (dirty !== stored) persist().catch(error)
  if (comparisons?.pending()) comparisons.commit().catch(error)
  if (opening || dirty !== stored || comparisons?.pending()) { e.preventDefault(); e.returnValue = true }
})

document.addEventListener('visibilitychange',()=>{
  if (document.hidden && dirty!==stored) persist().catch(error)
})

function dockHeight() {
  if (!small.matches || folded || !editing || getComputedStyle($('main')).flexDirection!=='column') return 0
  return $('inspector').offsetHeight
}
function sizeFor(preset) {
  if (preset==='auto') {
    const w = workspace.clientWidth - 32
    const h = workspace.clientHeight + dockHeight() - 32
    return {width:Math.max(320,Math.min(3840,w)),height:Math.max(320,Math.min(2160,h))}
  }
  const [width,height] = preset.split('x').map(Number)
  return {width,height}
}
function setSize(dim) {
  viewport = {width:dim.width,height:dim.height}
  const {width,height} = viewport
  const name = width+'x'+height
  $('size').value = [...$('size').options].some(o=>o.value===name) ? name : 'auto'
  $('screenName').textContent = width < 500 ? t('모바일') : width < 950 ? t('태블릿') : t('데스크톱')
  $('resolution').textContent = width+' × '+height
  $('screenIcon').innerHTML = icon(width < 800 ? 'mobile':'desktop')
  fit()
}
function fit() {
  if (!viewport || drag) return
  const {width,height} = viewport
  const gap = workspace.clientWidth < 600 ? 14 : 42
  const visible = workspace.clientHeight
  const dock = dockHeight()
  // Keep the same apparent size as before opening the notes. Only the
  // editor's view moves. The snapshot and saved coordinates stay intact.
  const focus = dock && selected && board && visibleInScene(selected) ? rect(selected) : null
  const available = visible + (focus ? dock : 0)
  // A keyboard can shrink just the viewport height while a field is focused.
  const keepScale = focus && document.activeElement?.matches('#note, #values input') ? scale : 0
  scale = Math.max(.05, Math.min((workspace.clientWidth-gap)/width,Math.max(keepScale,(available-gap)/height),
    focus ? (visible-36)/Math.max(focus.h,1) : Infinity, 1.35))
  const limit = Math.max(0,(height*scale-visible)/2+gap/2)
  let pan = focus ? clamp((height/2-focus.y-focus.h/2)*scale,-limit,limit) : 0
  // If a nearby edge fits, include it instead of cutting off a thin strip.
  if (focus && limit-Math.abs(pan)<Math.min(limit/2,(visible-focus.h*scale)/6)) {
    pan=Math.sign(pan)*limit
  }
  Object.assign($('frameBox').style,{width:px(width*scale),height:px(height*scale),transform:'translateY('+pan+'px)'})
  for (const el of [live,copy]) {
    el.style.width = px(width)
    el.style.height = px(height)
    el.style.transform = 'scale('+scale+')'
  }
  $('zoom').textContent = Math.round(scale*100)+'%'
  $('hover').hidden = true
  if (editing && board) {selectionBox(); pins()}
}
new ResizeObserver(()=>{
  fit()
  const active=document.activeElement
  if (small.matches && !folded && active?.matches('#note, #values input, #appearance :is(input,select,textarea)')) {
    active.scrollIntoView({block:'nearest'})
  }
}).observe(workspace)
small.addEventListener('change',()=>{folded=small.matches;panel();fit()})

function panel() {
  const switching = body.classList.contains('folded')!==folded
  body.classList.toggle('folded',folded)
  pressed($('panel'),!folded)
  $('peek').hidden = !(folded && editing && !comparing && (selected || edits().length))
  const action=selected?.isDrawing?t('메모'):en?'Edit & note':'편집·메모'
  $('peek').querySelector('span').textContent=selected?action:t('변경 목록')
  $('hint').hidden=small.matches && !!(selected || edits().length || comparing)
  $('hint').textContent=drawing && editing ? t('끌어서 그리기  ·  Shift로 각도나 비율 고정  ·  Esc로 선택 도구') : small.matches ?
    (editing ? t('요소를 눌러 끌어보세요') : t('원하는 장면에서 편집을 누르세요')) :
    (editing ? t('드래그로 이동  ·  ')+keyText(keys.pick)+t('으로 안쪽 선택  ·  ')+keyText(keys.compare)+t('로 원본 보기') : t('앱을 조작한 뒤, 원하는 장면에서 편집을 누르세요.'))
  // A tap can be followed by another pointer event before ResizeObserver fires.
  if (switching && small.matches) {
    if (!folded) $('inspector').scrollTop=0
    fit()
  }
}
function setMode(value) {
  editing = value
  body.classList.toggle('editing',value)
  pressed($('editMode'),value)
  pressed($('liveMode'),!value)
  $('share').disabled = !value
  live.inert = value
  if (small.matches) folded=true
  panel()
  fit()
}
function identify(project,entry,title,screen) {
  const source=entry || config.catalog.find(item=>item.key===project)
  // Scenes saved by 1.1–1.2 remain editable as archived copies.
  const archived=project==='sian-self'
  const label=project==='demo'?t('여행 노트'):source?.title || project
  const origin=archived?(screen||t('화면 사본')):sourceLabel(source)
  const assigned=title && title!==label && ['url','vite'].includes(source?.kind)
  $('project').value=project
  $('projectName').textContent=assigned?title:label
  $('projectOrigin').textContent=assigned?label:source?.kind==='file' && title?title:origin
  $('project').title=(source?.location || t('보관한 화면'))+(title?t('\n보관함 · ')+title:'')+t(' · 다른 화면 열기')
  document.title=config.brand.name+' · '+config.brand.latin+' — '+(assigned?title+' · ':'')+label
}
function identifyDraft(item) {
  identify(item.project,item.snapshot.source,item.projectTitle,item.screen || item.track?.screen)
  if (item.comparisonId) {
    $('projectName').textContent=item.screen
    $('projectOrigin').textContent=item.comparisonTitle
  }
}
async function waitForApp() {await window.sian('ready')}

async function launch(key, toEdit=true,track={}) {
  if (!key) throw new Error(t('불러올 웹 프로젝트가 없습니다.'))
  const wasFolded=folded
  liveSource=await window.sian('project',{key,track})
  liveProject=key
  liveTrack=track
  liveSource.projectTitle=track.newTitle || track.projectTitle || liveSource.projectTitle
  identify(key,liveSource.source,liveSource.projectTitle)
  // Retain the passive document and undo stack until its replacement is ready.
  // A stopped server should not make the current proposal disappear.
  setMode(false)
  const ready = new Promise((ok,fail)=>{
    const timeout = setTimeout(()=>fail(new Error(t('앱을 불러올 수 없어요.'))),19000)
    live.onload = () => {
      if (live.contentDocument?.URL === 'about:blank') return
      clearTimeout(timeout)
      live.onload=null
      ok()
    }
  })
  live.src=liveSource.href
  try {
    await ready
    await waitForApp()
    if (toEdit) await takeScene()
    else clearDraft()
  } catch (err) {
    live.onload=null
    liveProject=null
    liveSource=null
    live.src='about:blank'
    if (draft && board) {
      identifyDraft(draft)
      setMode(true)
      folded=wasFolded
      if (comparing) compare(false)
    }
    throw err
  }
  if (liveSource.builtAt) toast(t('소스 빌드가 끝나지 않아 기존 빌드를 열었어요. 재시작을 눌러 다시 시도할 수 있어요.'),6000)
}
function clearDraft() {
  cancelAnimationFrame(scrollFrame)
  scrollFrame=null
  draft=null
  board=null
  clipboard=null
  selected=null
  drawing=null
  $('drawingTools').hidden=true
  $('draw').setAttribute('aria-expanded','false')
  layer.classList.remove('drawing')
  $('bend').hidden=true
  trail=[]
  drag=null
  previous=[]
  next=[]
  keystrokeGroup=null
  dirty=stored=0
  comparing=false
  heldKey=null
  $('flag').hidden=true
  $('hover').hidden=true
  $('measure').hidden=true
  status(t('원본 유지'))
}
function continuation(row) {
  return {projectRef:row.id,projectKey:row.projectKey,projectTitle:row.projectTitle,continuing:true}
}
function rememberLive(data) {
  liveSource.sceneId=data.id
  liveTrack=continuation(data)
}
function sourceTrack() {
  if (!draft?.id || draft.id===liveSource?.sceneId) return liveTrack
  return continuation(draft)
}
async function takeScene(manualSave=false,resultOf=null) {
  const snapshot=await window.sian('capture')
  const track=resultOf?{resultOf}:{...liveTrack,screen:liveTrack.screen||snapshot.screen}
  const reuseUntouched=!manualSave && (liveTrack.continuing || !(liveTrack.newTitle||liveTrack.projectKey||liveTrack.screen))
  const data={project:liveProject,projectTitle:liveSource.projectTitle,...viewport,snapshot,edits:[],track,reuseUntouched}
  try {
    // Finish saving before acknowledging an agent's open, even without a
    // project or screen label. A draft never publishes a discussion version.
    Object.assign(data,await window.sian('save',data))
    rememberLive(data)
  } catch (err) {
    if (manualSave) throw err
    // Keep the captured screen available for retry. The existing flush and
    // close handlers now protect it even when the user has made no edits.
    await showDraft(data)
    dirty++
    status(t('저장 실패'),'error')
    error(err)
    return data
  }
  await showDraft(data)
  return data
}
async function showDraft(value) {
  const dim = {width:value.width,height:value.height}
  config.discussion=await window.sian('discussion',{id:value.id})
  // Recreate a saved frame at its captured size, then scale the editor around it.
  clearDraft()
  setSize(dim)
  setMode(true)
  identifyDraft(value)
  const doc = await mount(copy,value.snapshot,value.view)
  draft=value
  Object.assign($('ink'),{width:value.width,height:value.height,hidden:true})
  board=scene(doc,$('ink'))
  const {scrollX,scrollY,scroll}=value.snapshot
  originalView=JSON.stringify({scrollX,scrollY,scroll:scroll.filter(([id])=>board.get(id)!==doc.scrollingElement)})
  board.paint(edits())
  doc.addEventListener('scroll',()=>{
    if (!busy && doc===copy.contentDocument && editing && board && !scrollFrame) scrollFrame=requestAnimationFrame(updateView)
  },true)
  if (value.id) status(t('저장됨'),'saved')
  if (value.snapshot.warnings.length) toast(value.snapshot.warnings.map(t).join(' '))
  if (edits().length) selected=board.get(edits()[0].id)
  render()
  layer.focus({preventScroll:true})
}
async function resume(reconnect=false) {
  if (!editing) return
  const key = draft?.project || $('project').value
  if (reconnect || key!==liveProject || (draft?.id!==liveSource?.sceneId && (draft?.external || liveSource?.external))) {
    return launch(key,false,sourceTrack())
  }
  liveTrack=sourceTrack()
  clearDraft()
  identify(liveProject,liveSource.source,liveSource.projectTitle)
  setMode(false)
  live.focus()
}
// A saved scene is self-contained. Opening it must not silently run a file
// the user removed from Recents or add that location to Recents again.
async function useSource(message,run,restart=false) {
  if (busy || drag) return false
  const key=$('project').value
  const source=draft?.snapshot.source || liveSource?.source
  const missing=!config.catalog.some(item=>item.key===key)
  if (missing) {
    if (source?.key!==key || !['file','url'].includes(source.kind)) {
      chooser.show(t('등록된 원본이 없어요. 열려는 HTML 파일이나 로컬 주소를 선택하세요.'))
      return false
    }
    const why=draft?.snapshot.imported?t('탭에서 가져온 장면이에요. 로그인 상태와 진행 중인 화면은 이어지지 않아요.'):t('최근 목록에서 지운 위치예요.')
    if (!await modal(t('원본을 다시 연결할까요?'),source.location+'\n\n'+why+t(' 현재 원본을 열고 최근 목록에 다시 추가합니다. 저장한 시안은 그대로 남아요.'),t('다시 연결'),true)) return false
  } else if (draft?.snapshot.imported) {
    if (!await modal(t('시안에서 원본을 실행할까요?'),source.location+t('\n\n가져온 장면은 보관함에 남아요. 원래 탭의 로그인과 진행 상태는 이어지지 않아요.')+
      (restart?t('\n시안의 실행 화면도 초기화돼요.'):''),t('실행'),true)) return false
  } else if (restart && !await modal(t('앱을 재시작할까요?'), t('저장한 시안은 보관함에 남고 앱의 진행 상태는 초기화돼요. 최신 로컬 소스를 다시 불러옵니다.'),t('재시작'),true)) return false
  const before=config.catalog
  return task(message,async()=>{
    if (missing) {
      const entry=await window.sian('register',source.location)
      if (entry.key!==key) throw new Error(t('저장한 원본과 위치가 달라요. 파일이나 주소를 다시 선택하세요.'))
      chooser.remember(entry)
    }
    await run(missing)
  },err=>{
    if (missing) config.catalog=before
    if (['file','url'].includes(source?.kind)) chooser.show(err,source.location)
    else error(err)
  })
}
function bind(id, fn) { $(id).addEventListener('click',fn) }
bind('liveMode',()=>{if (editing) useSource(t('실행 화면으로 돌아가요'),resume)})
bind('editMode',()=>{
  if (!editing) task(t('현재 장면을 고정하고 있어요'),()=>takeScene())
  else { if(comparing) compare(false); layer.focus() }
})
async function home(){
  if (busy || drag) return
  try {
    if (scrollFrame || dirty!==stored) await flush()
    if (!busy && !drag) chooser.show()
  } catch(err) {error(err)}
}
window.showHome=async()=>{
  if (comparisons.visible()) await comparisons.leave()
  if (!comparisons.visible() && !$('sourceDialog').open) await home()
}
bind('project',home)
bind('home',home)
bind('goBack',async()=>{
  let moved=false
  const ok=await task(t('이전 화면으로 돌아가요'),async()=>{moved=await window.sian('back')})
  if (!ok || moved || editing) return
  if (!await modal(t('첫 화면으로 돌아갈까요?'),t('앱에 이전 페이지 기록이 없어요. 다시 열면 진행 중인 게임이나 입력은 초기화될 수 있어요. 보관한 시안은 유지돼요.'),t('첫 화면으로'),true)) return
  await useSource(t('처음 화면을 열고 있어요'),()=>launch(liveProject,false,liveTrack))
})
bind('saveMoment',async()=>{
  if (editing || pendingResult) return
  if (await task(t('지금 장면을 보관하고 있어요'),()=>takeScene(true))) toast(t('보관함에 초안으로 저장했어요. 이 장면에서 바로 편집할 수 있어요.'))
})
$('size').onchange = async e=>{
  const dims = sizeFor(e.target.value)
  const previousSize=viewport
  const ok=await useSource(t('화면 크기를 맞추고 있어요'),async reconnect=>{
    const capture = editing
    if (editing) await resume(reconnect)
    setSize(dims)
    await waitForApp()
    if (capture) await takeScene()
  })
  if (!ok) setSize(previousSize)
}
bind('rebuild',()=>useSource(t('최신 코드로 화면을 준비하고 있어요'),()=>launch($('project').value,editing,sourceTrack()),true))
bind('panel',()=>{folded=!folded;panel()})
bind('closePanel',()=>{folded=true;panel()})
function startNote() {
  folded=false
  panel()
  if (selected) {
    $('note').focus({preventScroll:true})
    if (small.matches) $('note').scrollIntoView({block:'nearest'})
  }
}
bind('peek',startNote)
// A tap directly after a touch drag may be consumed as an end-of-scroll gesture.
$('peek').addEventListener('touchend',e=>{
  if (e.touches.length) return
  e.preventDefault()
  startNote()
},{passive:false})

function info(el=selected) {
  if (!el) return null
  return edits().find(e=>e.id===Number(el.dataset.sian)) || board.describe(el)
}
function cssBox(box,el) {
  Object.assign(el.style,{left:px(box.x*scale),top:px(box.y*scale),width:px(box.w*scale),height:px(box.h*scale)})
}
function selectionBox() {
  const outline = $('selection')
  const ghost = $('ghost')
  outline.hidden = !selected || comparing || !visibleInScene(selected)
  const edit = !outline.hidden && edits().find(e=>e.id===Number(selected.dataset.sian))
  $('bend').hidden=!edit || edit.drawing?.kind!=='curve'
  if (!$('bend').hidden) {
    const [x,y]=selected.points[2]
    Object.assign($('bend').style,{left:px(x*scale),top:px(y*scale)})
  }
  ghost.hidden = !edit || !!edit.copyOf || !!edit.drawing || !differs({...edit,note:'',appearance:undefined})
  if (outline.hidden) return
  const box=rect(selected)
  if (!ghost.hidden) {
    cssBox(edit.box,ghost)
    const occupied=edits().filter(e=>e.id!==edit.id).map(e=>board.get(e.id)).filter(el=>el && visibleInScene(el)).map(rect)
    Object.assign(ghost.style,ghostStyle(edit.box,box,scale,occupied))
  }
  cssBox(box,outline)
  if (drag && !drag.bar && !drag.scrollers) {
    const measure = $('measure')
    measure.hidden=false
    measure.textContent = drag.side ? Math.round(box.w)+' × '+Math.round(box.h) :
      'X '+Math.round(box.x)+'   Y '+Math.round(box.y)
    measure.style.top = box.y+box.h+45/scale>viewport.height ? '-33px' : 'calc(100% + 10px)'
  }
  for (const key of ['x','y','w','h']) {
    if (document.activeElement !== $(key)) $(key).value = Math.round(box[key])
  }
}
function choose(el,keepTrail=false,fromPointer=false) {
  if (el && drawing) selectTool('select')
  selected = el
  if (!keepTrail) trail=[]
  $('hover').hidden=true
  if (selected && !small.matches && folded) {folded=false;panel()}
  layer.focus({preventScroll:true})
  render(fromPointer)
}
function pins() {
  const host=$('pins')
  host.replaceChildren()
  if (comparing || !board) return
  const placed=[]
  for (const [index, change] of edits().entries()) {
    const el=board.get(change.id)
    if (!el) continue
    const r=rect(el)
    if (!visibleInScene(el,r)) continue
    const pos=placePin(el,r,viewport.width,viewport.height,placed,scale)
    const pin=document.createElement('button')
    pin.className='pin'
    pin.textContent=index+1
    pin.title=editName(change) + (change.note ? '\n'+change.note : '')
    pin.style.left=px(pos.x)
    pin.style.top=px(pos.y)
    pin.onpointerdown=e=>e.stopPropagation()
    pin.onclick=()=>{
      choose(el)
      if (small.matches) {folded=false;panel()}
    }
    host.append(pin)
  }
}
function listEdits() {
  $('count').textContent=edits().length
  $('noChanges').hidden=!!edits().length
  $('clear').hidden=!edits().length
  $('clear').disabled=!edits().length || comparing
  const host=$('entries')
  host.replaceChildren()
  edits().forEach((e,index)=>{
    const btn=document.createElement('button')
    btn.className='entry'
    btn.innerHTML='<b></b><span><strong></strong><small></small><em></em></span>'
    btn.querySelector('b').textContent=index+1
    btn.querySelector('strong').textContent=editName(e)
    const target=board.get(e.id)
    btn.querySelector('small').textContent=summary(e,target && !comparing ? rect(target) : undefined)
    btn.querySelector('em').textContent=e.note
    btn.querySelector('em').hidden=!e.note
    pressed(btn,selected===board.get(e.id))
    btn.onclick=()=>{
      if (comparing) compare(false)
      const el=board.get(e.id)
      if (el && !visibleInScene(el)) {
        el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
        updateView()
      }
      choose(el)
      if (small.matches) {folded=true;panel()}
    }
    host.append(btn)
  })
}
function sceneName(rows) {
  if (rows) {
    const row=draft?.id && rows.find(r=>r.id===draft.id)
    if (row && (row.projectTitle!==draft.projectTitle || row.screen!==draft.screen)) {
      if (liveSource?.sceneId===draft.id) {
        liveSource.projectTitle=row.projectTitle
        liveTrack.projectTitle=row.projectTitle
      }
      draft.projectTitle=row.projectTitle
      draft.screen=row.screen
      identifyDraft(draft)
    }
    chooser.refresh()
  }
  const stamp = editing ? draft?.snapshot.builtAt : liveSource?.builtAt
  $('sceneName').textContent=(editing?numberOf(draft?.id):t('실행 중')) + (stamp?t(' · 기존 빌드'):'')
  const pinned=config?.discussion
  const linked=pinned && pinned.id===draft?.id
  const versions=$('history')
  versions.hidden=!draft?.base
  const pin=pinned?.projectVersion??pinned?.version
  const base=draft?.baseProjectVersion?'v'+draft.baseProjectVersion:t('자동 보관')
  const current=base+(draft?.dirty?t(' 기반 초안'):'')
  versions.querySelector('span').textContent=!linked ? current
    : draft.base!==pinned.version ? current+t(' · 토론 v')+pin
    : draft.dirty ? t('토론 ')+base+t(' · 초안 수정 중') : base+t(' · 토론 중')
  versions.title=t('버전 기록 열기')+(linked?t(' · 토론 대상은 v')+pin:'')
  $('library').title=t('시안 보관함')+(pinned?t(' · 토론 중 ')+numberOf(pinned.id)+' v'+pin:'')
  $('sceneName').title=stamp?t('기존 빌드 · ')+new Date(stamp).toLocaleString(en?'en-US':'ko-KR'):t('로컬 소스로 만든 화면')
}
function render(fromPointer=false) {
  comparisons?.sync()
  sceneName()
  const archived=draft?.project==='sian-self'
  $('rebuild').hidden=archived
  $('liveMode').disabled=archived
  $('size').disabled=archived || !!pendingResult
  $('resultBar').hidden=!pendingResult
  $('editMode').disabled=!!pendingResult
  $('saveMoment').hidden=!!pendingResult
  $('undo').disabled=!previous.length || comparing
  $('redo').disabled=!next.length || comparing
  $('share').disabled=!editing || !board || comparing
  $('share').lastChild.textContent=draft?.comparisonId?(en?'Review one':'이 안만 토론'):t('토론 준비')
  $('draw').disabled=!board || comparing
  $('drawingTools').inert=comparing
  layer.classList.toggle('drawing',!!drawing && !comparing)
  $('compare').disabled=!board
  $('compare').querySelector('span').textContent=comparing?(en?'Draft':'시안'):t('원본')
  $('compare').title=compareTitle()
  pressed($('compare'),comparing)
  $('details').hidden=!selected
  $('empty').hidden=!!selected
  if (!selected) layers.update(null)
  $('details').inert=comparing
  if (selected && board) {
    const e=info()
    if (!comparing) look.update(board,e)
    $('selectedName').textContent=editName(e)
    $('deleteMark').hidden=!e.drawing && !e.copyOf
    $('deleteMark').lastChild.textContent=e.drawing?t('그림 삭제'):t('복제본 삭제')
    $('up').hidden=!!e.drawing || !!e.copyOf
    if (e.drawing) {
      $('inkColor').value=e.drawing.color
      $('inkWidth').value=e.drawing.width
    }
    $('selectedName').title=e.name+'\n'+e.selector
    layers.update(selected)
    $('down').hidden=!trail.length
    $('restore').hidden=!!e.copyOf || !!e.drawing || !differs({...e,note:''})
    $('restore').disabled=$('restore').hidden || comparing
    if (document.activeElement!==$('note') || $('note').value!==e.note) $('note').value=e.note
  }
  listEdits()
  panel()
  // Keep the view stationary under the pointer and during original comparison.
  if (fromPointer || comparing) {selectionBox();pins()}
  else fit()
}

function historyEntry() {
  return {edits:edits().slice(), id:selected ? Number(selected.dataset.sian):null}
}
function push(entry) {
  previous.push(entry)
  if (previous.length>80) previous.shift()
  next=[]
}
function updateItem(e) {
  const i=edits().findIndex(item=>item.id===e.id)
  if (!differs(e)) {
    if (i>=0) draft.edits.splice(i,1)
  } else if (i<0) draft.edits.push(e)
  else draft.edits[i]=e
}
function changeTo(e,storeHistory=true,ms=0) {
  if (!board || comparing || !selected || !e) return
  if (storeHistory) push(historyEntry())
  updateItem(e)
  board.paint(edits())
  render()
  changed(ms)
}
const look=appearanceInspector({current:()=>!comparing && selected?info():null,apply:changeTo,choose})
function place(change,plan) {
  updateItem(change)
  board.paint(edits())
  if (!plan) return
  const moved=plan(rect(selected))
  if (!moved) return false
  for (const item of moved) updateItem(item)
  if (moved.length) board.paint(edits())
  return true
}
function positionTo(change,save=true,ms=0) {
  if (save) push(historyEntry())
  const plan=$('pushNearby').checked && pushPlan(selected,board,viewport,edits().slice())
  const resolved=place(change,plan)
  render()
  changed(ms)
  if (resolved===false) noRoom()
}
function noRoom() {toast(en?'No space to push nearby items. Only your edit was applied.':'밀어낼 공간이 부족해 선택한 요소만 조정했어요.')}
function goBack(source,dest) {
  if (!source.length || comparing || drag || !draft || busy) return
  dest.push(historyEntry())
  const state=source.pop()
  draft.edits=board.rebase(state.edits)
  keystrokeGroup=null
  choose(board.get(state.id))
  changed()
}
bind('undo',()=>goBack(previous,next))
bind('redo',()=>goBack(next,previous))
bind('clear',()=>{
  if (!edits().length || comparing) return
  push(historyEntry())
  draft.edits=[]
  board.reset()
  choose(null)
  changed()
  toast(t('모든 변경을 초기화했어요. 실행 취소로 되돌릴 수 있어요.'))
})
bind('restore',()=>{
  const {appearance,...item}=info()
  changeTo({...item,dx:0,dy:0,sx:1,sy:1})
})
const layers=layerPicker({
  select:(node,descendants)=>{
    if (!visibleInScene(node)) {
      node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
      updateView()
    }
    trail=descendants
    choose(node,true)
  },
  preview:node=>{
    $('hover').hidden=!node || node===selected || comparing
    if (!$('hover').hidden) cssBox(rect(node),$('hover'))
  }
})
function up() {
  const p=layers.parent()
  if (!p) return
  trail.push(selected)
  choose(p,true)
}
bind('up',up)
function down(){if(trail.length) choose(trail.pop(),true)}
bind('down',down)
$('note').addEventListener('focus',()=>{noteSession=null})
$('note').addEventListener('input',()=>{
  const e=info()
  if (!e || comparing) return
  if (noteSession!==e.id) {
    push(historyEntry())
    noteSession=e.id
  }
  updateItem({...e,note:$('note').value})
  $('undo').disabled=false
  $('redo').disabled=true
  pins()
  listEdits()
  changed(220)
})
$('note').addEventListener('blur',()=>{
  noteSession=null
  if(dirty!==stored) persist().catch(error)
})
for (const key of ['x','y','w','h']) {
  const input=$(key)
  input.onkeydown=e=>{ if (e.key==='Enter') input.blur() }
  input.onchange=()=>{
    const value=input.valueAsNumber
    if (Number.isFinite(value) && selected && !comparing) {
      const box=rect(selected)
      const delta=value-box[key]
      if (Math.abs(delta)>.01) positionTo(key==='x'||key==='y' ?
        move(info(),key==='x'?delta:0,key==='y'?delta:0,viewport.width,viewport.height,box) :
        resize(info(),'se',key==='w'?delta:0,key==='h'?delta:0,false,box))
    }
    input.blur()
    selectionBox()
  }
}
function compare(show) {
  if (!draft || drag) return
  comparing=show
  if (!show) heldKey=null
  $('hover').hidden=true
  $('flag').hidden=!show
  layer.style.cursor=show?'default':''
  if (show) board.reset()
  else board.paint(edits())
  render()
}
bind('compare',()=>compare(!comparing))

function selectTool(kind) {
  if (drag) endDrag(true)
  drawing=kind==='select'?null:kind
  for (const b of $('drawingTools').querySelectorAll('[data-tool]')) pressed(b,b.dataset.tool===kind)
  layer.classList.toggle('drawing',!!drawing && !comparing)
  clearHover()
  layer.style.cursor=''
  if (drawing && selected) choose(null)
  if (drawing && small.matches) folded=true
  layer.focus({preventScroll:true})
  panel()
}
function toolsVisible(open) {
  $('draw').setAttribute('aria-expanded',String(open))
  $('drawingTools').hidden=!open
  selectTool(open && !selected?.isDrawing?'arrow':'select')
}
bind('draw',()=>toolsVisible($('drawingTools').hidden))
bind('endDraw',()=>toolsVisible(false))
for (const b of $('drawingTools').querySelectorAll('[data-tool]')) b.onclick=()=>selectTool(b.dataset.tool)
const strokeStyle=()=>({color:$('inkColor').value,width:Number($('inkWidth').value)})
for (const input of [$('inkColor'),$('inkWidth')]) input.onchange=()=>{
  if (!drawing && selected?.isDrawing && !comparing) {
    const e=info()
    changeTo({...e,drawing:{...e.drawing,...strokeStyle()}})
  }
  layer.focus({preventScroll:true})
}
function copyElement() {
  if (!selected || drag || comparing) return
  const e=info()
  if (!e.drawing && board.get(e.copyOf??e.id).querySelectorAll('*').length>700) {
    toast(t('조금 더 작은 그룹을 복제해 주세요.'))
    return
  }
  return {item:copySpec(selected,e,rect(selected)),count:0}
}
function unusedId(drawing) {
  let id
  do {
    const n=crypto.getRandomValues(new Uint32Array(1))[0]
    id=drawing?startId+n:firstCopy+n%(startId-firstCopy)
  } while (board.get(id))
  return id
}
function pasteElement(source) {
  if (!source || drag || comparing || !draft) return
  const e=source.item
  const id=unusedId(!!e.drawing)
  const {width,height}=viewport
  const {x,y,w,h}=dimensions(e)
  // Keep repeated copies reachable, including next to the right or bottom edge.
  const occupied=new Set(edits().map(item=>{
    const p=dimensions(item)
    return Math.round(p.x)+','+Math.round(p.y)
  }))
  const sign=(p,size,limit)=>p+size+20<=limit || p<20 ? 1 : -1
  const sx=sign(x,w,width),sy=sign(y,h,height)
  let mark
  const place=(dx,dy)=>{
    mark=move({...e,id},dx,dy,width,height)
    const b=dimensions(mark)
    return !occupied.has(Math.round(b.x)+','+Math.round(b.y))
  }
  for (let i=0;i<18;i++) {
    const d=20*(1+(source.count+i)%18)
    if (place(sx*d,sy*d) || place(sx*d,0) || place(0,sy*d) || place(-sx*d,-sy*d)) break
  }
  if (edits().length>=500 || JSON.stringify([...edits(),mark]).length>2_000_000) return toast(t('시안의 변경 항목이 너무 많습니다.'))
  const entry=historyEntry()
  const updated=[...edits(),mark]
  board.paint(updated)
  push(entry)
  source.count++
  draft.edits=updated
  choose(board.get(mark.id))
  changed()
}
bind('duplicate',()=>pasteElement(copyElement()))
function removeAddedItem() {
  if (!(selected?.isDrawing || selected?.isCopy) || drag || comparing) return
  push(historyEntry())
  draft.edits=edits().filter(e=>e.id!==info().id)
  board.paint(edits())
  choose(null)
  changed()
}
bind('deleteMark',removeAddedItem)
function drawTo(e) {
  const {x,y}=point(e)
  traceStroke(drag.stroke,clamp(x,0,viewport.width),clamp(y,0,viewport.height),e.shiftKey)
  board.ink.redraw(edits(),drag.stroke)
}
function finishDrawing(op,cancel) {
  const {points,kind}=op.stroke
  const [[x,y]]=points
  const distance=Math.max(...points.map(([u,v])=>Math.hypot(u-x,v-y)))
  if (cancel || distance*scale<2 || (['rect','ellipse'].includes(kind) && (points[1][0]===x || points[1][1]===y))) {
    board.ink.redraw(edits())
    return
  }
  const id=unusedId(true)
  const mark=createMark(op.stroke,id)
  if (edits().length>=500 || JSON.stringify([...edits(),mark]).length>2_000_000) {
    board.ink.redraw(edits())
    return toast(t('시안의 변경 항목이 너무 많습니다.'))
  }
  push(historyEntry())
  draft.edits.push(mark)
  board.paint(edits())
  if (kind!=='pen') selectTool('select')
  choose(kind==='pen'?null:board.get(id))
  changed()
}

function point(e) {
  const r=layer.getBoundingClientRect()
  return {x:(e.clientX-r.left)/scale,y:(e.clientY-r.top)/scale}
}
function updateView() {
  cancelAnimationFrame(scrollFrame)
  scrollFrame=null
  if (!board || !editing || !draft) return
  const current=scrollView(copy.contentDocument)
  const view=JSON.stringify(current)===originalView?null:current
  if (JSON.stringify(view)===JSON.stringify(draft.view??null)) return
  draft.view=view
  draft.edits=board.rebase(edits(),comparing)
  $('hover').hidden=true
  selectionBox()
  pins()
  if (draft.id || dirty) changed(180)
}
function scrollScene(target,dx,dy) {
  if (scrollBy(target,dx,dy) && !scrollFrame) scrollFrame=requestAnimationFrame(updateView)
}
layer.addEventListener('wheel',e=>{
  if (!editing || !board || busy || drag || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  const {x,y}=point(e)
  const target=scrollTarget(copy.contentDocument,x,y)
  scrollScene(target,...wheelDelta(e,target.y[0]?.clientHeight||viewport.height))
},{passive:false})
// Holding the precision modifier should reveal the inner hit target even
// when the pointer has stopped moving. Hover and click share one hit test.
let lastMouse
function hitAt(x,y,e) {
  const precise=matchesGesture(e,keys.pick)
  const hit=(!precise && board.ink.hit(x,y,scale)) || targetAt(copy.contentDocument,x,y,precise)
  const keepParent=!!trail.length && !precise && !hit?.isDrawing && selected?.contains(hit)
  return {element:keepParent?selected:hit,keepParent}
}
function hoverAt(x,y,e) {
  if (drawing) return
  if (scrollbarAt(copy.contentDocument,x,y)) {
    $('hover').hidden=true
    layer.style.cursor='default'
    return
  }
  const {element}=hitAt(x,y,e)
  $('hover').hidden=!element || selected===element
  if (element && element!==selected) cssBox(rect(element),$('hover'))
  layer.style.cursor=element?'move':'default'
}
function refreshHover(e) {
  if (!lastMouse || e.repeat || !['Control','Meta','Alt','Shift'].includes(e.key) ||
      !editing || !board || busy || comparing || drag || document.querySelector('dialog[open]')) return
  if (document.elementFromPoint(lastMouse.clientX,lastMouse.clientY)!==layer) return
  const {x,y}=point(lastMouse)
  hoverAt(x,y,e)
}
document.addEventListener('keydown',refreshHover)
document.addEventListener('keyup',refreshHover)
layer.addEventListener('pointerdown',e=>{
  if (!editing || !board || busy || drag || !e.isPrimary || ![0,1].includes(e.button)) return
  if (e.target.closest('button')) return
  if (scrollFrame) updateView()
  const side=e.target.id==='bend'?'bend':e.target.dataset.side
  const {x,y}=point(e)
  const bar=!side && e.button===0 && e.pointerType!=='touch' && scrollbarAt(copy.contentDocument,x,y)
  if (bar) {
    e.preventDefault()
    $('hover').hidden=true
    layer.focus({preventScroll:true})
    const {node,key,step}=bar
    node[key]+=step
    drag={bar,x,y,start:node[key],pointerId:e.pointerId}
    layer.setPointerCapture(e.pointerId)
    return
  }
  if (drawing && !comparing && e.button===0) {
    e.preventDefault()
    layer.focus({preventScroll:true})
    drag={stroke:beginStroke(copy.contentDocument,{kind:drawing,...strokeStyle()},x,y),pointerId:e.pointerId}
    layer.setPointerCapture(e.pointerId)
    return
  }
  const {element:el,keepParent}=side?{element:selected}:hitAt(x,y,e)
  e.preventDefault()
  if (e.button===1 || (!side && e.pointerType==='touch' && (comparing || el!==selected || !selected))) {
    const scrollers=scrollTarget(copy.contentDocument,x,y)
    if (scrollers.x.length || scrollers.y.length) {
      drag={scrollers,x,y,el,pointerId:e.pointerId,moved:false,tap:e.button===0&&!comparing}
      layer.setPointerCapture(e.pointerId)
      return
    }
  }
  if (comparing || e.button===1) return
  if (!side) choose(el,keepParent,true)
  if (!el) return
  drag={x,y,side,original:info(),box:rect(el),start:historyEntry(),pointerId:e.pointerId,moved:false}
  if ($('pushNearby').checked) drag.plan=pushPlan(el,board,viewport,drag.start.edits)
  layer.setPointerCapture(e.pointerId)
})
layer.addEventListener('pointermove',e=>{
  if (!editing || !board || busy || !e.isPrimary) return
  const {x,y}=point(e)
  if (drag?.stroke && drag.pointerId===e.pointerId) return drawTo(e)
  if (drag?.bar && drag.pointerId===e.pointerId) {
    const {node,key,axis,factor}=drag.bar
    node[key]=drag.start+(axis==='x'?x-drag.x:y-drag.y)*factor
    if (!scrollFrame) scrollFrame=requestAnimationFrame(updateView)
    return
  }
  if (drag?.scrollers && drag.pointerId===e.pointerId) {
    const dx=drag.x-x,dy=drag.y-y
    if (!drag.moved && Math.hypot(dx,dy)*scale<5) return
    drag.moved=true
    layer.classList.add('scrolling')
    scrollScene(drag.scrollers,dx,dy)
    drag.x=x
    drag.y=y
    return
  }
  if (comparing) return
  if (!drag) {
    if (e.pointerType==='mouse') lastMouse={clientX:e.clientX,clientY:e.clientY}
    if (e.target===layer) hoverAt(x,y,e)
    else $('hover').hidden=true
    return
  }
  if (drag.pointerId!==e.pointerId) return
  const dx=x-drag.x, dy=y-drag.y
  if (!drag.moved && Math.hypot(dx,dy)*scale < 2) return
  drag.moved=true
  layer.classList.add('dragging')
  if (drag.side==='bend') {
    const {points,item}=selected
    const stroke={...item.drawing,points:[points[0],points[1],[round(x),round(y)]]}
    // Coordinates are now relative to the current scroll position.
    stroke.scroll=drag.original.drawing.scroll.map(([id])=>{
      const node=id===null?copy.contentDocument.scrollingElement:board.get(id)
      return [id,node?.scrollLeft??0,node?.scrollTop??0]
    })
    updateItem({...createMark(stroke,item.id),note:item.note})
    board.paint(edits())
    selectionBox()
    return
  }
  const change=drag.side ? resize(drag.original,drag.side,dx,dy,matchesGesture(e,keys.ratio),drag.box) :
    move(drag.original,Math.round(dx),Math.round(dy),viewport.width,viewport.height,drag.box)
  if (drag.plan) draft.edits=drag.start.edits.slice()
  drag.blocked=place(change,drag.plan)===false
  selectionBox()
})
function endDrag(cancel=false) {
  if (!drag) return
  const op=drag
  drag=null
  layer.classList.remove('dragging','scrolling')
  $('measure').hidden=true
  if (layer.hasPointerCapture(op.pointerId)) layer.releasePointerCapture(op.pointerId)
  if (op.stroke) return finishDrawing(op,cancel)
  if (op.bar || op.scrollers) {
    if (scrollFrame || op.bar) updateView()
    if (!cancel && !op.moved && op.tap) choose(op.el,false,true)
    return
  }
  if (op.moved) {
    if (cancel) {draft.edits=op.start.edits;board.paint(edits())}
    else if (JSON.stringify(op.start.edits)!==JSON.stringify(edits())) {
      push(op.start)
      changed()
      if (op.blocked) noRoom()
    }
  }
  render()
}
layer.addEventListener('pointerup',e=>{
  if (drag?.pointerId!==e.pointerId) return
  if (drag.stroke) drawTo(e)
  endDrag()
})
layer.addEventListener('pointercancel',()=>endDrag(true))
layer.addEventListener('lostpointercapture',()=>endDrag(true))
function clearHover(){lastMouse=null;$('hover').hidden=true}
layer.addEventListener('pointerleave',clearHover)
layer.addEventListener('dblclick',e=>{
  if (!selected || comparing || drag || busy || e.target.closest('button,[data-side]')) return
  if (selected.isDrawing || ($('textField').hidden && $('innerText').hidden)) return startNote()
  folded=false
  panel()
  look.start()
})

async function refreshRemoved(result,rows,version) {
  const refresh=data=>{
    if (!data?.id) return data
    const row=rows.find(r=>r.id===data.id)
    if (!row) return null
    // Do not advance an editor revision that was changed by a different writer.
    return Object.assign(data,{base:row.base,baseProjectVersion:row.baseProjectVersion,dirty:row.dirty})
  }
  if (pendingResult && (result.removed.includes(pendingResult.id) ||
      (pendingResult.id===version?.id && pendingResult.version===version.version))) pendingResult=null
  if (result.removed.includes(liveTrack.projectRef)) {
    // Don't let an orphaned reference send later captures to the wrong owner.
    if (liveSource?.external) {
      liveProject=liveSource=null
      live.src='about:blank'
    }
    liveTrack={}
  }
  if ((draft?.id && !refresh(draft)) || (!draft && !liveProject)) {
    clearDraft()
    copy.removeAttribute('srcdoc')
    if (liveProject) {identify(liveProject,liveSource.source,liveSource.projectTitle);setMode(false)}
    else if (!$('sourceDialog').open) {
      $('archive').addEventListener('close',()=>{
        if (!draft && !liveProject && !busy) chooser.show()
      },{once:true})
    }
  }
  render()
}
async function startResult(row,proposal) {
  const source=row.source || config.catalog.find(p=>p.key===row.project)
  if (!source || source.kind==='self') throw new Error(t('이 화면의 원본을 다시 열 수 없어요.'))
  const reconnect=!config.catalog.some(p=>p.key===row.project)
  if (reconnect && !['file','url'].includes(source.kind)) throw new Error(t('홈에서 프로젝트를 다시 연결해 주세요.'))
  const label='v'+proposal.projectVersion+' · '+proposal.screen
  const text=(reconnect?t('다시 연결할 원본\n')+source.location+'\n\n':'')+
    t('최신 원본을 새로 열어요. 진행 중인 실행 화면은 초기화돼요. 같은 장면까지 이동해 반영본을 저장하면 ')+label+t('과 나란히 볼 수 있어요. 토론 대상은 그대로 유지돼요.')
  const choice=row.source?.kind==='url'?await resultSource(modal,text,row,label):
    await modal(t('반영한 화면을 불러올까요?'),text,t('불러오기'),true)
  if (!choice) return
  dismissToast()
  $('archive').close()
  $('sourceDialog').close()
  const resultOf={id:proposal.id,version:proposal.version}
  if (typeof choice==='object') {
    if (await importScene(choice,{resultOf})) await library(draft.id).catch(error)
    return
  }
  const original=viewport,before=config.catalog
  await task(t('최신 화면을 불러오고 있어요'),async()=>{
    if (reconnect) {
      const p=await window.sian('register',source.location)
      if (p.key!==row.project) throw new Error(t('원래 주소와 일치하지 않아요.'))
      chooser.remember(p)
    }
    setSize(row)
    await launch(row.project,false,continuation(row))
    pendingResult=resultOf
    $('resultTarget').textContent=label
  },err=>{
    config.catalog=before
    setSize(original)
    if (draft) error(err)
    else chooser.show(err,source.location)
  })
}
bind('cancelResult',()=>{pendingResult=null;render()})
bind('saveResult',async()=>{
  if (!pendingResult || editing) return
  const ok=await task(t('반영 결과를 따로 저장하고 있어요'),async()=>{
    await takeScene(true,pendingResult)
    pendingResult=null
  })
  if (ok) await library(draft.id).catch(error)
})

async function library(id,version) {
  if (busy || drag || $('archive').open) return
  await flush()
  await openLibrary(id,version)
}
async function loadDraft(id,backup) {
  $('sourceDialog').close()
  return task(t('시안을 불러오고 있어요'),async()=>{
    const data=await window.sian('load',id)
    pendingResult=null
    await showDraft(data)
    await window.sian('focus',data.id)
    if (backup) toast(t('이전 초안은 버전 기록의 자동 보관 항목에서 다시 열 수 있어요.'))
  })
}
async function share() {
  if (!board || comparing || busy) return
  if (draft.comparisonId && !await modal(en?'Review this design only?':'이 안만 토론할까요?',
    en?'This replaces the current review and excludes comparison notes. To share several designs and their notes, go back to Compare.':
      '현재 토론 대상을 이 화면 하나로 바꿔요. 다른 안과 비교 메모까지 전달하려면 ‘비교로’에서 토론 준비를 눌러 주세요.',
    en?'Review one':'이 안만 토론',true)) return
  if (!draft.id) changed()
  let prepared
  await task(t('토론용 버전을 저장하고 있어요'),async()=>{
    prepared=await window.sian('publish',{id:draft.id,revision:draft.revision})
    config.discussion={...prepared,shared:true}
    draft.base=prepared.version
    draft.baseProjectVersion=prepared.projectVersion
    draft.dirty=false
    $('progress').textContent='v'+prepared.projectVersion+t(' 저장 완료 · 비교 이미지를 만들고 있어요')
    prepared=await window.sian('prepare',{id:draft.id,version:prepared.version})
  })
  if (!prepared) return
  const caption=titleOf(draft.project)+' · '+numberOf(draft.id)+' v'+prepared.projectVersion+' · '+editCount(edits().length)
  if (!prepared.ready) return modal(t('버전을 저장했어요'),caption+t('\n이미지를 완성하지 못했어요. 토론 준비를 다시 누르면 이 버전으로 재시도해요.'))
  await sendVersion(prepared)
}
async function sendVersion(prepared) {
  if (prepared.comparison) config.discussion=await window.sian('discussion',{id:prepared.id})
  await modal(t('같이 볼 준비가 됐어요'),await handoff({
    item:prepared,title:prepared.comparison?.title||titleOf(prepared.project),connect:()=>showConnection(prepared.id),
    unpin:async({id,version})=>{
      await window.sian('unpin',{id,version})
      if (config.discussion?.id===id) config.discussion=null
      sceneName()
      toast(t('토론 지정을 해제했어요. 저장한 버전은 보관함에 남아요.'))
    }
  }),t('닫기'))
}
bind('library',()=>library().catch(error))
bind('history',()=>library(draft?.id).catch(error))
bind('share',()=>share().catch(error))
let keys=defaults,openKeys
function setKeys(next) {
  keys=next
  for (const a of actions) {
    const button=$(a.id)
    if (button && !a.gesture) {
      button.title=t(a.name)+' ('+keyText(keys[a.id])+')'
      button.setAttribute('aria-keyshortcuts',keys[a.id].split('+').map(code=>
        code==='Ctrl'?'Control':code.replace(/^(Key|Digit)/,'')).join('+'))
    }
  }
  $('startKeys').title=$('help').title
  $('startKeys').setAttribute('aria-keyshortcuts',$('help').getAttribute('aria-keyshortcuts'))
  $('compare').title=compareTitle()
  panel()
}
function compareTitle() {
  return comparing?t('시안 보기'):t('원본 보기 (')+keyText(keys.compare)+t(' 키를 누르고 있는 동안)')
}
function showKeys() {
  if (busy || drag || !openKeys) return
  releaseCompare()
  openKeys()
}
bind('help',showKeys)
bind('startKeys',showKeys)

document.addEventListener('keydown',e=>{
  if ($('layersMenu').matches(':popover-open') || busy || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]:not(#sourceDialog):not(#archive)')) return
  const command=commandFor(keys,e)
  const typing=e.target.closest('input,textarea,select,[contenteditable]')
  const inMenu=$('sourceDialog').open || $('archive').open
  // The home address field is autofocused. Only explicit Ctrl chords can
  // open utilities there. Never intercept note or numeric field input.
  if (typing && !(typing.id==='sourceInput' && e.ctrlKey)) return
  if (!drag && command==='help') {
    e.preventDefault()
    if (!e.repeat) showKeys()
    return
  }
  if (inMenu || !editing || !board) return
  if (e.key==='Escape') {
    if (drag) endDrag(true)
    else if (comparing) compare(false)
    else if (drawing) selectTool('select')
    else if (!$('drawingTools').hidden) toolsVisible(false)
    else if (small.matches && !folded) {folded=true;panel()}
    else choose(null)
    return
  }
  if (drag) return
  if (['PageUp','PageDown','Home','End'].includes(e.key) && !modifierKey(e)) {
    e.preventDefault()
    const p=selected && visibleInScene(selected)?rect(selected):{x:0,y:0,w:viewport.width,h:viewport.height}
    const target=scrollTarget(copy.contentDocument,p.x+p.w/2,p.y+p.h/2)
    const amount=(target.y[0]?.clientHeight||viewport.height)*.88
    scrollScene(target,0,({PageUp:-amount,PageDown:amount,Home:-1e8,End:1e8})[e.key])
    return
  }
  if (command && e.code==='Space' && e.target.closest('button') && !modifierKey(e)) return
  if (command==='compare') {
    e.preventDefault()
    if (!e.repeat && !comparing) {heldKey=e.code;compare(true)}
    return
  }
  if (comparing) return
  if (modifierKey(e)==='Ctrl' && (e.code==='KeyC' || e.code==='KeyV')) {
    if (e.code==='KeyC' && selected && !window.getSelection()?.toString()) {
      e.preventDefault()
      clipboard=copyElement()
      if (clipboard) toast(t('이 장면에 붙여넣을 수 있어요.'),1600)
    } else if (e.code==='KeyV' && clipboard) {
      e.preventDefault()
      if (!e.repeat) pasteElement(clipboard)
    }
    return
  }
  if (command) {
    e.preventDefault()
    if (command==='undo') goBack(previous,next)
    else if (command==='redo') goBack(next,previous)
    else if (!e.repeat) {
      if (command==='panel' || command==='library') $(command).click()
      else if (selected && command==='up') up()
      else if (selected && command==='down') down()
      else if (selected && command==='duplicate') pasteElement(copyElement())
      else if (selected && command==='note') startNote()
    }
    return
  }
  if (!selected) return
  if ((selected.isDrawing || selected.isCopy) && ['Delete','Backspace'].includes(e.key) && !modifierKey(e)) {
    e.preventDefault()
    return removeAddedItem()
  }
  const offsets={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowRight:[1,0],ArrowLeft:[-1,0]}
  const d=offsets[e.key]
  const fast=matchesGesture(e,keys.step)
  if (!d || (modifierKey(e) && !fast)) return
  e.preventDefault()
  const step=fast?10:1
  const item=info()
  const change=move(item,d[0]*step,d[1]*step,viewport.width,viewport.height,rect(selected))
  positionTo(change,!e.repeat || keystrokeGroup!==item.id,100)
  keystrokeGroup=item.id
})
function releaseCompare() {
  if (heldKey) compare(false)
}
window.addEventListener('keyup',e=>{
  if (e.code===heldKey || (heldKey && keys.compare.split('+').slice(0,-1).includes(e.key==='Control'?'Ctrl':e.key))) releaseCompare()
})
window.addEventListener('blur',()=>{clearHover();releaseCompare();endDrag(true)})
function currentScene() {
  return editing?draft?.id:liveTrack?.projectRef
}
function showConnection(id=currentScene()) {
  return openConnection(id).catch(error)
}
bind('connect',()=>showConnection())
async function importScene({origin,width,height,snapshot},track) {
  return task(t('가져온 장면을 보관하고 있어요'),async()=>{
    const entry=await window.sian('register',origin)
    if (entry.kind!=='url') throw new Error(t('로컬 서버에서 복사한 장면만 열 수 있어요.'))
    snapshot.source=entry
    const data={project:entry.key,width,height,snapshot,edits:[],track:{...track,screen:track.screen||snapshot.screen}}
    Object.assign(data,await window.sian('save',data))
    pendingResult=null
    await showDraft(data)
    if (!track.resultOf && !snapshot.warnings.length) toast(t('장면을 보관함에 저장했어요. 이 사본에서 요소를 옮기고 메모하세요.'))
  },err=>chooser.show(err))
}
async function openSource(entry,track={},toEdit=true,onFailure) {
  const before=config.catalog
  const key=chooser.remember(entry)
  const ok=await task(entry.title+t(' 화면을 준비하고 있어요'),async()=>{
    await launch(key,toEdit,track)
    pendingResult=null
  },err=>{
    config.catalog=before
    if (onFailure) onFailure(err)
    else chooser.show(err)
  })
  if (!ok) config.catalog=before
  return ok
}
window.sianWindow=()=>({mode:$('dialog').open?'confirm':comparisons?.visible()?'compare':$('sourceDialog').open?'home':editing?'edit':'run',
  // This reply travels over the launching agent's pipe, never another owner's.
  ...(draft?.id && !draft.external && !comparisons?.visible()?{id:draft.id,projectKey:draft.projectKey,screen:draft.screen}:{})})
window.openComparison=async request=>{
  if (opening || busy || drag || document.querySelector('dialog[open]:not(#sourceDialog):not(#comparison)')) throw new Error(t('현재 작업을 마치고 다시 열어 주세요.'))
  const promise=comparisons.open(request)
  await trackOpening(promise)
  return promise
}
async function openProject(input,track) {
  const entry=await window.sian('register',input)
  if (comparisons.visible()) {
    await comparisons.leave()
    if (comparisons.visible()) throw new Error(t('현재 작업을 마치고 다시 열어 주세요.'))
  }
  $('sourceDialog').close()
  if (track || (editing?draft?.external:liveSource?.external) || entry.key!==$('project').value || (!draft&&!liveProject)) {
    if (!await openSource(entry,track)) throw new Error(t('원본을 열 수 없어요.'))
  }
}
function checkOpening() {
  if (opening || busy || drag || document.querySelector('dialog[open]:not(#sourceDialog):not(#comparison)')) throw new Error(t('현재 작업을 마치고 다시 열어 주세요.'))
}
window.showProject = async (input,track)=>{
  checkOpening()
  if (!input) throw new Error(t('불러올 웹 프로젝트가 없습니다.'))
  await trackOpening(openProject(input,track))
}
// An explicit CLI resume targets the launching connection. A double-click
// without arguments only brings the existing window forward.
async function resumeProject() {
  const source=$('sourceDialog')
  if ((draft && !draft.external) || (!editing && liveSource && !liveSource.external)) {
    if (source.open) source.close()
    return
  }
  const id=await window.sian('resume')
  if (id) {
    if (!await loadDraft(id)) throw new Error(t('원본을 열 수 없어요.'))
  } else if (!source.open) await home()
}
window.resumeProject=async()=>{
  if (comparisons.visible()) return
  checkOpening()
  await trackOpening(resumeProject())
}
async function init() {
  config=await window.sian('init')
  const language=$('language')
  function setLocale(value) {
    config.language=language.value=value
    localize(value)
    document.querySelector('#home span').textContent=en?config.brand.latin:config.brand.name
    setKeys(keys)
    if (!chooser) return
    dismissToast()
    if (draft) identifyDraft(draft)
    else if (liveSource) identify(liveProject,liveSource.source,liveSource.projectTitle)
    chooser.relabel()
    setSize(viewport)
    const state=$('status').dataset.state
    status(t(({saved:'저장됨',error:'저장 실패',pending:'저장 중'})[state]||'원본 유지'),state)
    render()
  }
  keys=config.keymap
  setLocale(config.language)
  language.onchange=async()=>{
    language.disabled=true
    try {setLocale(await window.sian('language',language.value))}
    catch (err) {language.value=config.language;error(err)}
    finally {language.disabled=false}
  }
  openKeys=createKeys({initial:keys,update:setKeys})
  openLibrary=createLibrary({config,numberOf,titleOf,current:()=>draft?.id,load:loadDraft,
    notify:sceneName,confirm:modal,send:sendVersion,removed:refreshRemoved,result:startResult})
  comparisons=createComparisons({modal,flush,load:loadDraft,run:openSource,home,selection:()=>chooser.selection(),toast,send:sendVersion,
    hasPage:()=>!!(draft||liveProject),canOpen:()=>!busy && !drag,
    current:()=>editing?draft:liveTrack?.comparisonId?{id:liveTrack.projectRef,comparisonId:liveTrack.comparisonId}:null,
    refresh:async()=>{
      if (draft?.id) {
        const value=await window.sian('load',draft.id).catch(()=>null)
        if (value && draft.revision!==value.revision) await showDraft(value)
        else if (value) {
          Object.assign(draft,value)
          config.discussion=await window.sian('discussion',{id:value.id})
          identifyDraft(draft)
        }
      } else if (liveSource) identify(liveProject,liveSource.source,liveSource.projectTitle)
      render()
    }})
  chooser=sourceChooser({config,comparisons,open:openSource,load:loadDraft,library:(id,v)=>library(id,v).catch(error),
    currentScene,connect:()=>showConnection(),
    confirm:modal,importScene,hasPage:()=>!!(draft || liveProject)})
  if (innerWidth<690) $('size').value='390x844'
  setSize(sizeFor($('size').value))
  panel()
  await task(t('첫 화면을 준비하고 있어요'),async()=>{
    if (config.comparing) {chooser.show();return}
    if (config.comparison && !config.startProject && !config.showHome) {
      await comparisons.resume(config.comparison)
      if (!comparisons.visible()) chooser.show()
      return
    }
    if (config.active && !config.startProject && !config.showHome) {
      const active=await window.sian('load',config.active)
      if (active) {await showDraft(active);return}
    }
    if (config.startProject) await trackOpening(launch(config.startProject,true,config.track))
    else chooser.show()
  })
  const report=cleanupReport(config.cleanup)
  if (report) toast(report,5600)
}
init().then(()=>window.sianReady?.()).catch(err=>{$('loading').hidden=true;error(err);window.sianReady?.(err.message)})
