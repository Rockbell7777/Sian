import {t,en,errorText} from './locale.mjs'
import {thumbnail,discardThumbnails} from './thumbnail.mjs'
import {cleanupDialog} from './cleanup.mjs'
import {readLibrary,cleanupGroups} from './sessions.mjs'
import {editName} from './drawing.mjs'
import {icon} from './icons.mjs'
import {summary,round,movementParts} from './geometry.mjs'
import {appearanceLabel} from './appearance.mjs'
import {sourceLabel} from './launcher.mjs'

const $=id=>document.getElementById(id)
const make=(tag,text='',cls='')=>{
  const el=document.createElement(tag)
  if (text) el.textContent=text
  if (cls) el.className=cls
  return el
}
const date=stamp=>new Date(stamp).toLocaleString(en?'en-US':'ko-KR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
function sizeText(bytes) {
  const units=['B','KB','MB','GB','TB']
  let unit=0
  while (bytes>=1000 && unit<units.length-1) {bytes/=1000;unit++}
  return Number(bytes.toFixed(unit && bytes<100?1:0))+' '+units[unit]
}
const sizeOf=(scenes,versions)=>sizeText(scenes.reduce((n,s)=>n+s.sceneBytes,0)+versions.reduce((n,v)=>n+v.imageBytes,0))
const ref=row=>({id:row.id,version:row.version})
const tokenOf=r=>r.kind==='backup'?'backup-'+r.id+'-'+r.version:String(r.projectVersion)
const versionName=r=>r.kind==='backup'?t('자동 보관'):'v'+r.projectVersion
const versionCount=records=>records.filter(r=>r.kind!=='backup').length
const countText=(n,name)=>n+' '+name+(n===1?'':'s')
function recordSummary(scenes,records) {
  const versions=versionCount(records),backups=records.length-versions
  if (en) return countText(scenes.length,'scene')+' · '+countText(versions,'version')+(backups?' · '+countText(backups,'backup'):'')
  return '시안 '+scenes.length+'개 · 버전 '+versions+'개'+(backups?' · 자동 보관 '+backups+'개':'')
}
const views={original:'원본',draft:'배치',marked:'번호 표시'}
const locationText=e=>{
  if (!e) return t('원본')
  const parts=movementParts(e,'px')
  if (e.appearance) parts.push(appearanceLabel(e.appearance,en,true))
  if (e.copyOf) parts.unshift(t('복제본'))
  if (e.annotation) parts.unshift(t('선 굵기')+' '+(e.annotation.width??e.width)+' px · '+(e.annotation.color??e.color))
  if(e.sx!==1 || e.sy!==1) parts.push(t('가로 ')+round(e.sx*100)+t('% · 세로 ')+round(e.sy*100)+'%')
  if (e.note.trim()) parts.push('“'+e.note.trim()+'”')
  return parts.join(' · ')||t('원본')
}

function zoom(image) {
  const large=$('zoomImage'),dialog=$('enlarged')
  const group=$('zoomVersions'),tiles=[...$('pictures').children]
  const paired=tiles.length===2
  group.hidden=$('zoomHint').hidden=!paired
  group.replaceChildren()
  function display(img) {
    if (!img) return
    if (img.naturalWidth) {
      large.width=img.naturalWidth
      large.height=img.naturalHeight
    }
    large.src=img.src
    large.alt=$('imageTitle').textContent=img.alt
    for (const [i,button] of [...group.children].entries()) {
      button.setAttribute('aria-pressed',String(tiles[i].contains(img)))
    }
  }
  const sync=()=>tiles.forEach((tile,i)=>{group.children[i].disabled=!tile.querySelector('img')})
  let observer
  if (paired) {
    tiles.forEach((tile,i)=>{
      const button=make('button',tile.dataset.label)
      button.setAttribute('aria-keyshortcuts',i?'ArrowRight':'ArrowLeft')
      button.onclick=()=>display(tile.querySelector('img'))
      group.append(button)
    })
    sync()
    if (group.querySelector('button:disabled')) {
      observer=new MutationObserver(sync)
      observer.observe($('pictures'),{childList:true,subtree:true})
    }
    dialog.onkeydown=e=>{
      if (!['ArrowLeft','ArrowRight'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const button=group.children[Number(e.key==='ArrowRight')]
      if (!button.disabled) {
        button.click()
        button.focus({preventScroll:true})
      }
    }
  }
  display(image)
  large.classList.remove('full')
  $('toggleZoom').textContent=t('실제 크기')
  $('toggleZoom').onclick=()=>{
    const full=large.classList.toggle('full')
    $('toggleZoom').textContent=full?t('화면에 맞춤'):t('실제 크기')
  }
  $('closeImage').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    observer?.disconnect()
    dialog.onkeydown=null
    group.replaceChildren()
    for (const attr of ['src','width','height']) large.removeAttribute(attr)
  }
  dialog.showModal()
}

function changes(data,from,to,implementation) {
  const box=$('versionNotes')
  box.replaceChildren()
  if (data.differentScenes) {
    const heading=make('h3',implementation?from+t('과 ')+to:from+' → '+to+t(' · 서로 다른 장면'))
    box.append(heading)
    const proposalOnly=implementation && !data.after.length
    if (proposalOnly) {
      if (data.before.length) heading.append(make('small',t(' · 배치와 메모 ')+data.before.length+(en?'':'건')))
      else box.append(make('p',t('저장된 배치 변경이나 메모가 없어요. 이미지를 눌러 두 화면을 크게 비교해 보세요.'),'guide'))
    }
    for (const [title,list] of [[from,data.before],[to,data.after]]) {
      if (!list.length && implementation) continue
      if (!proposalOnly) box.append(make('h4',title+t(' · 배치와 메모 ')+list.length+(en?'':'건')))
      for (const e of list) {
        const row=make('div','','versionEntry')
        row.append(make('b',String(e.index)),make('strong',editName(e)),make('p',locationText(e)))
        box.append(row)
      }
    }
    return
  }
  if (data.changes) {
    box.append(make('h3',from+' → '+to+t(' · 달라진 요소 ')+data.changes.length+(en?'':'개')))
    if (data.viewChanged) box.append(make('p',t('스크롤 위치가 달라졌어요.'),'guide'))
    if (!data.viewChanged && !data.changes.length) box.append(make('p',t('두 버전의 배치와 메모가 같아요.'),'guide'))
    for (const c of data.changes) {
      const row=make('div','','diffEntry')
      const label=({added:t('추가'),removed:en?'Removed':'삭제',changed:t('변경')})[c.type]
      row.append(make('strong',editName({...c,annotation:(c.after??c.before)?.annotation})),make('span',label))
      for(const [version,value] of [[from,c.before],[to,c.after]]) {
        row.append(make('small',version),make('p',locationText(value)))
      }
      box.append(row)
    }
    return
  }
  box.append(make('h3',t('변경 사항 ')+data.edits.length+(en?'':'건')))
  if (!data.edits.length) box.append(make('p',t('배치 변경 없이 남긴 장면이에요.'),'guide'))
  data.edits.forEach((e,i)=>{
    const row=make('div','','versionEntry')
    const description=summary(e,e.final,true)
    row.append(make('b',String(i+1)),make('strong',editName(e)))
    row.append(make('small',(e.visible?'':t('화면 밖 · '))+description))
    if (e.note.trim()) row.append(make('p',e.note))
    box.append(row)
  })
}

export function createLibrary({config,numberOf,titleOf,current,load,notify,confirm,send,removed,result}) {
  const dialog=$('archive'),back=$('archiveBack'),query=$('archiveSearch')
  let rows=[],history=[],scene,item,view,serial=0,lock=false
  const source=r=>r.source||rows.find(row=>row.id===r.id)?.source||config.catalog.find(p=>p.key===r.project)
  const name=r=>{
    const src=source(r)
    const hint=src && ['file','url'].includes(src.kind) ? ' · '+sourceLabel(src) : ''
    return numberOf(r.id)+' · '+(src?.title || titleOf(r.project))+hint
  }
  const sceneHistory=id=>history.filter(v=>v.id===id).sort((a,b)=>b.version-a.version)
  function message(text='',error=false) {
    const msg=$('archiveMessage')
    msg.classList.toggle('problem',error)
    msg.textContent=text
    msg.hidden=!text
  }
  function run(fn,focus) {
    return async event=>{
      event?.preventDefault()
      if (lock) return
      lock=true
      dialog.inert=true
      message()
      try {await fn()}
      catch (err) {message(errorText(err),true)}
      finally {dialog.inert=false;lock=false}
      if (dialog.open) focus?.focus()
    }
  }
  const autoTitle=record=>record.kind==='backup'?t('복원 전 초안'):
    record.firstLabel?record.firstLabel+(record.count>1?' +'+(record.count-1):''):t('원본 장면')
  async function refresh() {
    ;({rows,history}=await readLibrary())
    const active=rows.find(row=>row.id===current())?.cleanupRef??0
    const pins=new Set(rows.filter(row=>row.cleanupRef===active && row.pinned).map(row=>row.id))
    config.discussion=history.find(record=>record.pinned && pins.has(record.id))
    if (en) {
      for (const record of history) {
        if (record.autoTitle) record.title=autoTitle(record)
      }
    }
    notify(rows)
  }
  const projectHistory=key=>history.filter(v=>v.groupKey===key)
  const visibleVersions=()=>projectHistory(scene.groupKey).filter(v=>(!keepFilter() || v.kept) && (!$('filterScreen').value || v.screen===$('filterScreen').value))
  function manageButton(row,project) {
    const button=make('button','','manageItem')
    button.innerHTML=icon('more')
    button.title=(project?t('프로젝트'):en?'Scene':'시안')+t(' 관리 · 이름 변경과 기록 삭제')
    button.setAttribute('aria-label',(project?row.displayTitle:numberOf(row.id))+t(' 관리'))
    button.dataset.manage=project?'project':'scene'
    button.onclick=()=>manage(row,project)
    return button
  }
  function manage(row,project) {
    const sheet=$('manage'),field=$('manageName')
    const group=rows.filter(r=>r.groupKey===row.groupKey)
    $('manageTitle').textContent=project?t('프로젝트 관리'):numberOf(row.id)+t(' 관리')
    $('manageInfo').textContent=project?recordSummary(group,projectHistory(row.groupKey)):
      t('화면 이름이 같으면 버전 기록에서 함께 볼 수 있어요.')
    const records=project?projectHistory(row.groupKey):sceneHistory(row.id)
    const count=records.filter(v=>v.kept).length
    $('manageUsage').textContent=t('장면과 이미지 ')+sizeOf(project?group:[row],records)+
      (count?t(' · 계속 보관 ')+count+t('개를 해제한 후 삭제할 수 있어요.'):'')
    field.value=project?row.projectTitle:row.screen
    field.setAttribute('aria-label',project?t('프로젝트 이름'):t('화면 이름'))
    $('closeManage').onclick=()=>sheet.close()
    $('manageForm').onsubmit=run(async()=>{
      sheet.close()
      await window.sian(project?'nameProject':'nameScreen',{id:row.id,projectKey:row.projectKey,name:field.value})
      await refresh()
      list()
    })
    const remove=$('removeRecords')
    remove.disabled=count>0
    remove.replaceChildren()
    remove.innerHTML=icon('trash')
    remove.append(project?t('프로젝트의 모든 기록 삭제'):t('이 시안과 하위 기록 삭제'))
    remove.onclick=run(async()=>{
      sheet.close()
      await erase(project?'project':'scene',row)
    })
    sheet.showModal()
    field.select()
  }
  async function erase(mode,row,version) {
    const all=mode==='project'
    const group=rows.filter(r=>all?r.groupKey===row.groupKey:r.id===row.id)
    const expected=group.map(r=>[r.id,r.revision,r.lastNumber,r.versions,r.pinned]).sort((a,b)=>a[0]-b[0])
    const records=all?projectHistory(row.groupKey):sceneHistory(row.id)
    const title=version?numberOf(row.id)+' · '+versionName(version):all?row.displayTitle+t('의 모든 기록'):numberOf(row.id)
    const what=version?t('이 기록과 저장된 비교 이미지가 삭제돼요. 현재 초안과 다른 버전은 남아요.'):
      recordSummary(group,records)+t('를 삭제해요. 프로젝트 연결은 유지돼요.')
    const revoke=group.some(s=>s.pinned && (!version || s.pinned===version.version))
    if (!await confirm(title+t(' 삭제'),what+(revoke?t(' 토론 지정과 MCP 읽기도 해제돼요.'):'')+
      t('\n\n되돌릴 수 없어요. 원본 파일, 별도 백업과 이미 전달한 사본은 그대로 남아요.'),t('삭제'),true)) return
    const outcome=await window.sian('remove',{mode,id:row.id,projectKey:row.projectKey,version:version?.version,expected})
    await refresh()
    await removed(outcome,rows,version)
    if (version && projectHistory(row.groupKey).length) timeline(row.id)
    else list()
    message(outcome.pending?t('보관함에서 삭제했어요. 사용 중이거나 이동된 미리보기 파일은 남아 있을 수 있어요.'):t('선택한 기록을 삭제했어요.'),!!outcome.pending)
  }
  function results() {
    const q=query.value.toLowerCase().trim()
    const groups=new Map()
    const kept=history.filter(v=>v.kept)
    const only=$('keptOnly')
    only.hidden=!kept.length
    only.querySelector('span').textContent=en?'Kept':'계속 보관'
    only.querySelector('b').textContent=kept.length
    if (!kept.length) only.setAttribute('aria-pressed','false')
    const filter=only.getAttribute('aria-pressed')==='true'
    const marked=new Set(kept.map(v=>v.id))
    $('usage').hidden=!rows.length
    $('usage').querySelector('summary').textContent=t('보관함 전체 · ')+sizeOf(rows,history)
    let found=0
    for (const row of rows) {
      if (filter && !marked.has(row.id)) continue
      if (q && ![name(row),row.projectTitle,row.screen,source(row)?.location||'','#'+row.id,
        ...sceneHistory(row.id).map(v=>versionName(v)+' '+v.title)].some(x=>x.toLowerCase().includes(q))) continue
      if (!groups.has(row.groupKey)) groups.set(row.groupKey,[])
      groups.get(row.groupKey).push(row)
      found++
    }
    const list=$('sceneList')
    discardThumbnails(list)
    list.replaceChildren()
    $('rowCount').textContent=en?countText(groups.size,'project')+' · '+countText(found,'scene'):
      groups.size+'개 프로젝트 · 시안 '+found+'개'
    for (const [key,group] of groups) {
      const top=make('div','','projectRow')
      const records=projectHistory(key)
      const versions=versionCount(records)
      const title=make('strong',group[0].displayTitle)
      title.title=title.textContent
      top.append(title)
      if (records.length) {
        const btn=make('button','','showVersions bordered')
        btn.dataset.id=group[0].id
        btn.innerHTML=icon('history')+(versions?(en?countText(versions,'version'):'버전 '+versions+'개'):t('자동 보관'))
        btn.title=title.textContent+t(' 전체 기록 보기')
        const target=filter?records.find(v=>v.kept && group.some(r=>r.id===v.id)):records[0]
        btn.onclick=()=>timeline(target.id,target.version,filter)
        top.append(btn)
      } else top.append(make('small',t('초안만 저장')))
      top.append(manageButton(group[0],true))
      list.append(top)
      for (const row of group) {
        const container=make('div','','sceneRow')
        const button=make('button','','draftRow'+(current()===row.id?' active':''))
        button.dataset.id=row.id
        const origin=source(row)?.location
        button.title=t('이어서 편집 · ')+name(row)+(origin?'\n'+origin:'')
        button.innerHTML='<span><b></b><small></small></span>'
        const sample=records.find(v=>v.id===row.id && v.ready && (!filter||v.kept))
        button.prepend(thumbnail(sample,row))
        const screen=row.screen!==source(row)?.title?' · '+row.screen:''
        button.querySelector('b').textContent=numberOf(row.id)+screen+(source(row)?.kind==='file'?' · '+source(row).title:'')
        const state=row.base?(row.baseProjectVersion?'v'+row.baseProjectVersion:t('자동 보관'))+(row.dirty?t('에서 수정'):''):t('초안')
        button.querySelector('small').textContent=state+' · '+(en?countText(row.count,'edit'):row.count+'건')+' · '+row.width+' × '+row.height+' · '+date(row.updated)
        button.onclick=()=>{dialog.close();load(row.id)}
        container.append(button,manageButton(row,false))
        list.append(container)
      }
    }
    if (!found) list.append(make('p',rows.length?t('조건에 맞는 시안이 없어요.'):t('아직 저장된 시안이 없어요.'),'emptyList'))
  }
  function list() {
    ++serial
    scene=item=null
    message()
    dialog.classList.remove('detail')
    back.hidden=$('versionView').hidden=true
    $('libraryView').hidden=false
    $('archiveTitle').textContent=t('시안 보관함')
    $('archiveTitle').removeAttribute('title')
    const pinned=config.discussion
    const currentPin=$('currentPin')
    currentPin.hidden=!pinned
    if (pinned) {
      const project=rows.find(row=>row.id===pinned.id)
      currentPin.querySelector('strong').textContent=project.displayTitle+' v'+pinned.projectVersion+' · '+pinned.screen+' · '+pinned.title
      currentPin.onclick=()=>timeline(pinned.id,pinned.version)
    }
    results()
  }
  const keepFilter=()=>$('keptHistory').getAttribute('aria-pressed')==='true'
  function filterFor(version,kept) {
    const all=projectHistory(version.groupKey)
    const only=$('keptHistory')
    only.hidden=!all.some(v=>v.kept)
    only.setAttribute('aria-pressed',String(kept && !only.hidden))
    const filter=$('filterScreen')
    const screens=[...new Set(all.filter(v=>!keepFilter()||v.kept).map(v=>v.screen))]
    const existing=filter.value
    filter.replaceChildren(new Option(t('모든 화면'),''),...screens.map(s=>new Option(s,s)))
    if (existing===version.screen && screens.includes(existing) && screens.length>1) filter.value=existing
    $('screenFilter').hidden=screens.length<2 && only.hidden
    filter.disabled=screens.length<2
    if (filter.disabled && screens.length) filter.selectedIndex=1
  }
  function pairs(v) {
    if (!v.projectVersion) return []
    return projectHistory(v.groupKey).filter(other=>other.projectVersion &&
      (other.resultOf===v.projectVersion || v.resultOf===other.projectVersion))
  }
  function showLinks() {
    const links=$('versionLinks')
    links.replaceChildren()
    const related=pairs(item)
    links.hidden=!related.length
    for (const other of related) {
      const [proposal,outcome]=item.resultOf===other.projectVersion?[other,item]:[item,other]
      const button=make('button')
      button.append(make('span',versionName(proposal)+t(' 제안')))
      button.insertAdjacentHTML('beforeend',icon('arrow'))
      button.append(make('span',versionName(outcome)+t(' 반영본')))
      button.title=t('제안과 반영본 비교')
      button.onclick=()=>{
        filterFor(outcome,false)
        if ($('filterScreen').value!==proposal.screen) $('filterScreen').value=''
        select(outcome)
      }
      links.append(button)
    }
  }
  function rail() {
    const versions=$('versions')
    discardThumbnails(versions)
    versions.replaceChildren()
    const related=pairs(item)
    for(const v of visibleVersions()){
      const b=make('button')
      b.dataset.version=tokenOf(v)
      b.dataset.id=v.id
      b.setAttribute('aria-pressed',String(item===v))
      b.classList.toggle('linked',related.includes(v))
      const line=make('span','','versionLine')
      line.append(make('b',versionName(v)))
      if (v.kept) {
        const mark=make('span','','keptMark')
        mark.innerHTML=icon('bookmark')
        mark.title=t('계속 보관')
        line.firstElementChild.append(mark)
      }
      if(v.pinned) line.append(make('em',t('토론 중')))
      if(v.base && v.id===current()) line.append(make('em',t('편집 기준'),'base'))
      if(v.resultOf && !v.pinned) line.append(make('em','v'+v.resultOf+t(' 반영'),'base'))
      const cell=make('span','','versionCell')
      const info=make('span','','versionText')
      info.append(make('small',v.screen,'screenTag'),make('strong',v.title))
      cell.append(thumbnail(v),info)
      b.append(line,cell)
      b.title=versionName(v)+' · '+v.screen+' · '+v.title+' · '+date(v.created)+(v.kept?t(' · 계속 보관'):'')
      b.setAttribute('aria-label',b.title+(v.pinned?t(' · 토론 중'):''))
      b.onclick=()=>select(v)
      versions.append(b)
    }
    versions.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function header() {
    $('renameForm').hidden=true
    document.querySelector('.versionName').hidden=false
    $('versionName').textContent=versionName(item)+' · '+item.title
    $('versionName').title=item.title
    const origin=item.resultOf?' · v'+item.resultOf+t(' 반영'):item.parentProjectVersion?' · v'+item.parentProjectVersion+t('에서 시작'):''
    const meta=$('versionMeta'),stamp=make('time',date(item.created))
    stamp.dateTime=item.created
    const info=item.screen+origin+' · '+numberOf(item.id)+' · '+scene.width+' × '+scene.height
    const dirty=item.base && scene.dirty?t(' · 초안에 추가 변경 있음'):''
    meta.replaceChildren(make('span',info),' ',stamp,dirty)
    meta.title=info+' · '+stamp.textContent+dirty
    showLinks()
    const backup=item.kind==='backup'
    $('keepVersion').setAttribute('aria-pressed',String(item.kept))
    $('keepVersion').title=item.kept?t('계속 보관 해제'):t('삭제되지 않도록 계속 보관')
    $('deleteVersion').disabled=item.kept
    $('deleteVersion').title=item.kept?t('보관을 해제한 후 삭제하세요.'):t('이 버전만 삭제')
    $('startResult').hidden=backup || scene.project==='sian-self'
    $('changePin').hidden=backup
    $('backupHelp').hidden=!backup
    $('changePin').textContent=item.pinned?t('지정 해제'):t('토론 지정')
    $('changePin').className=item.pinned?'bordered':'primary'
    $('changePin').title=item.pinned?t('이 시안의 MCP 읽기와 토론 지정을 해제해요.'):t('이 시안에 연결한 MCP가 이 버전의 메모와 이미지를 읽을 수 있어요.')
    $('pinHelp').hidden=!item.pinned || backup
    $('pinHelp').textContent=item.shared?t('전달 방법'):t('MCP 허용')
  }
  function show() {
    const token=++serial
    const from=visibleVersions().find(v=>tokenOf(v)===$('compareFrom').value)
    const selected=item
    const implementation=!!selected.resultOf && from?.projectVersion===selected.resultOf
    const caption=record=>{
      const name=versionName(record)
      if (!implementation) return name
      if (record===selected || record.resultOf) return name+t(' 반영본')
      return name+(record.count?t(' 제안'):t(' 원본'))
    }
    const pane=$('pictures')
    for (const b of $('viewChooser').children) b.setAttribute('aria-pressed',String(b.dataset.view===view))
    pane.classList.toggle('paired',!!from)
    pane.replaceChildren()
    $('versionScroll').scrollTop=0
    $('versionNotes').replaceChildren()
    for (const record of from?[from,selected]:[selected]) {
      const tile=make('button',t('이미지를 불러오는 중…'),'previewTile')
      const viewLabel=versionName(record)+' · '+t(views[view])
      tile.title=viewLabel+t(' 크게 보기')+(from?t(' · 확대해서 버전 전환'):'')
      tile.dataset.version=tokenOf(record)
      tile.dataset.label=versionName(record)
      tile.disabled=true
      pane.append(tile)
      window.sian('preview',{...ref(record),view}).then(url=>{
        if (token!==serial) return
        if (!record.ready) {
          record.ready=true
          const slot=$('versions').querySelector('[data-version="'+tokenOf(record)+'"] .thumbnail')
          slot?.replaceWith(thumbnail(record))
        }
        const img=make('img')
        img.alt=viewLabel
        img.src=url
        tile.replaceChildren(img)
        if(from) tile.append(make('span',caption(record)))
        tile.onclick=()=>zoom(img)
        tile.disabled=false
      }).catch(err=>{
        if (token!==serial) return
        tile.textContent=t('이미지 다시 불러오기')
        tile.disabled=false
        tile.onclick=()=>{message();show()}
        message(errorText(err),true)
      })
    }
    const read=from?window.sian('compare',{id:selected.id,fromId:from.id,from:from.version,to:selected.version}):window.sian('notes',ref(selected))
    read.then(value=>{if(token===serial) changes(value,from&&caption(from),caption(selected),implementation)})
      .catch(err=>{if (token===serial) message(errorText(err),true)})
  }
  function select(version) {
    if (!version) return
    item=version
    scene=rows.find(row=>row.id===item.id)
    message()
    rail()
    header()
    const from=$('compareFrom')
    from.replaceChildren(new Option(t('선택 안 함'),''))
    const all=visibleVersions()
    for (const v of all) if(v!==item) {
      const label=versionName(v)+' · '+v.screen+' · '+v.title
      from.add(new Option(label.length>35?label.slice(0,34)+'…':label,tokenOf(v)))
    }
    if (item.resultOf && all.some(v=>v.projectVersion===item.resultOf)) from.value=String(item.resultOf)
    $('diffLabel').hidden=all.length<2
    show()
  }
  function timeline(id,version,kept=false) {
    scene=rows.find(r=>r.id===id)
    if (!scene) return list()
    const all=projectHistory(scene.groupKey)
    if (!all.length) return list()
    dialog.classList.add('detail')
    back.hidden=$('versionView').hidden=false
    $('libraryView').hidden=true
    $('archiveTitle').textContent=scene.displayTitle+t(' · 버전 기록')
    $('archiveTitle').title=scene.displayTitle
    const target=all.find(v=>v.id===id && v.version===(version??scene.base)) || all[0]
    $('filterScreen').value=''
    filterFor(target,kept && target.kept)
    view='marked'
    select(target)
    back.focus({preventScroll:true})
  }
  $('filterScreen').onchange=()=>{
    const filtered=visibleVersions()
    select(filtered.includes(item)?item:filtered[0])
  }
  $('keptHistory').onclick=()=>{
    const next=keepFilter()?item:item.kept?item:projectHistory(scene.groupKey).find(v=>v.kept)
    filterFor(next,!keepFilter())
    select(next)
  }
  $('keptOnly').onclick=()=>{
    const button=$('keptOnly')
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'))
    results()
  }
  $('keepVersion').onclick=run(async()=>{
    const target=item
    target.kept=await window.sian('keep',{...ref(target),enabled:!target.kept})
    filterFor(target,keepFilter())
    if (keepFilter() && !target.kept) {
      const next=visibleVersions()[0]||projectHistory(scene.groupKey).find(v=>v.kept)
      filterFor(next,true)
      select(next)
    } else select(target)
    message(target.kept?t('계속 보관해요. 보관을 해제하기 전까지 삭제할 수 없어요.'):t('보관을 해제했어요. 기록은 그대로예요.'))
  })
  $('deleteVersion').onclick=run(()=>erase('version',scene,item))
  $('startResult').onclick=run(()=>result(scene,item))
  $('compareFrom').onchange=show
  $('viewChooser').onclick=e=>{
    if(e.target.dataset.view) {view=e.target.dataset.view;show()}
  }
  $('rename').onclick=()=>{
    const input=$('versionLabel')
    document.querySelector('.versionName').hidden=true
    $('renameForm').hidden=false
    input.value=item.title
    input.select()
  }
  $('cancelRename').onclick=header
  $('renameForm').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();header()}}
  $('renameForm').onsubmit=run(async()=>{
    const title=$('versionLabel').value
    const renamed=await window.sian('rename',{...ref(item),title})
    if (en && !title.trim()) renamed.title=autoTitle(item)
    Object.assign(item,renamed)
    if (config.discussion?.id===item.id && item.pinned) Object.assign(config.discussion,renamed)
    rail()
    header()
    notify()
  })
  $('branch').onclick=run(async()=>{
    const text=scene.dirty?t('현재 초안도 별도 버전으로 보관해요. 다시 돌아올 수 있어요.'):t('이 버전을 바탕으로 초안을 이어서 편집해요.')
    const target=ref(item)
    if (!(await confirm(versionName(item)+t('에서 편집할까요?'),text+t('\n토론 대상은 그대로 유지돼요.'),t('이어서 편집'),true))) return
    const {backup}=await window.sian('restore',{...target,revision:scene.revision})
    dialog.close()
    await load(target.id,backup)
  })
  $('changePin').onclick=run(async()=>{
    const target=ref(item),pin=!item.pinned
    if (pin) {
      const prompt=t('이 시안에 연결한 MCP가 이 버전의 이미지와 메모를 읽을 수 있어요. 해당 연결의 토론 대상만 바뀌고 초안은 유지돼요.')
      if (!await confirm(versionName(item)+t('을 토론할까요?'),prompt,t('토론 지정'),true)) return
      await window.sian('pin',target)
    } else await window.sian('unpin',target)
    await refresh()
    timeline(target.id,target.version)
    message(pin?t('현재 토론 대상으로 지정했어요.'):t('토론 지정을 해제하고 이 버전의 MCP 읽기를 중지했어요.'))
  })
  $('pinHelp').onclick=run(async()=>{
    const target=ref(item)
    if (!item.shared) {
      if (!await confirm(t('이 버전을 MCP에 연결할까요?'),t('연결한 MCP에서 이 버전의 메모와 이미지를 읽을 수 있어요.'),t('연결'),true)) return
      await window.sian('pin',target)
    }
    await window.sian('prepare',target)
    await send(item)
    await refresh()
    timeline(target.id,target.version)
  })
  const cleanup=cleanupDialog({sizeText,confirm,refresh:async text=>{await refresh();list();message(text)}})
  $('cleanup').onclick=()=>cleanup(cleanupGroups(rows,current())).catch(err=>message(errorText(err),true))
  $('archiveClose').onclick=()=>dialog.close()
  // Opening a version can create its first set of preview images. Read their
  // sizes again when returning to the library, including changes in other windows.
  back.onclick=run(async()=>{await refresh();list()},query)
  query.oninput=results
  dialog.onclose=()=>{
    ++serial
    discardThumbnails(dialog)
    $('pictures').replaceChildren()
    $('versionNotes').replaceChildren()
    notify()
  }
  return async (id,version)=>{
    await refresh()
    query.value=''
    $('keptOnly').setAttribute('aria-pressed','false')
    $('usage').open=false
    list()
    dialog.showModal()
    if (id) timeline(id,version)
  }
}
