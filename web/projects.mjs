import {t,en} from './locale.mjs'
import {icon} from './icons.mjs'
import {thumbnail,discardThumbnails} from './thumbnail.mjs'

const el=(tag,cls,text)=>{
  const n=document.createElement(tag)
  n.className=cls
  if (text) n.textContent=text
  return n
}
function group(list,field) {
  const groups=new Map()
  for (const row of list) {
    const key=row[field]
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key).push(row)
  }
  return groups
}
const count=(n,singular,ko)=>en?n+' '+singular+(n===1?'':'s'):ko+' '+n+'개'

export function projectCards(host,{rows,history,load,library,run,add,expanded,compare}) {
  discardThumbnails(host)
  host.replaceChildren()
  const projects=group(rows.filter(r=>r.project!=='sian-self'),'groupKey')
  const versions=group(history.filter(v=>v.projectVersion),'groupKey')
  let first=true
  for (const [key,items] of projects) {
    const screens=group(items.filter(r=>!r.comparisonId),'screen')
    const sets=group(items.filter(r=>r.comparisonId),'comparisonId')
    const all=versions.get(key)||[]
    const byScreen=group(all,'screen')
    const card=el('details','projectCard')
    card.dataset.project=key
    card.open=expanded?expanded.has(key):first
    first=false
    const head=el('summary','projectHead')
    head.innerHTML=icon('folder')
    const title=el('strong','',items[0].displayTitle)
    title.title=title.textContent
    const status=all.length?count(all.length,'version','버전'):t('초안만 저장')
    head.append(title,el('small','',count(screens.size+items.filter(r=>r.comparisonId).length,'screen','화면')+' · '+status))
    head.insertAdjacentHTML('beforeend',icon('down'))
    card.append(head)
    const body=el('div','projectScreens')
    for(const [id,members] of sets) {
      const row=members[0]
      const button=el('button','resumeSet')
      const image=el('b','')
      image.innerHTML=icon('project')
      button.append(image,el('span','',row.comparisonTitle),el('small','',count(members.length,'option','화면')),el('strong','',en?'Compare':'비교 열기'))
      button.dataset.group=id
      button.title=row.comparisonTitle
      button.onclick=()=>compare(id,row.id)
      body.append(button)
    }
    for (const [name,scenes] of screens) {
      const row=scenes[0],records=byScreen.get(name)||[]
      const line=el('div','projectScreen')
      const resume=el('button','resumeScene')
      resume.dataset.id=String(row.id)
      resume.title=t('이어서 편집 · ')+name
      resume.onclick=()=>load(row.id)
      const copy=el('span','resumeText')
      const label=row.baseProjectVersion?'v'+row.baseProjectVersion+(row.dirty?t('에서 수정'):''):t('초안')
      const origin=row.source?.title || row.projectTitle
      copy.append(el('b','',name),el('small','',label+' · '+origin))
      resume.append(thumbnail(records.find(v=>v.ready && v.id===row.id),row),copy,el('span','continueText',t('이어서 편집')))
      line.append(resume)
      if (row.source || row.project==='demo') {
        const latest=el('button','runSource')
        latest.innerHTML=icon('play')+'<span></span>'
        latest.querySelector('span').textContent=t('원본 실행')
        latest.title=t('최신 원본 실행 · ')+(row.source?.location||origin)
        latest.setAttribute('aria-label',latest.title)
        latest.onclick=()=>run(row)
        line.append(latest)
      }
      body.append(line)
    }
    card.append(body)
    const foot=el('div','projectFoot')
    if (items[0].projectKey!=='demo') {
      const more=el('button','addScreen',t('＋ 화면 추가'))
      more.onclick=()=>add(key)
      foot.append(more)
    }
    if (all.length) {
      const historyButton=el('button','openTimeline',t('버전 기록'))
      historyButton.insertAdjacentHTML('beforeend',icon('arrow'))
      historyButton.onclick=()=>library(all[0].id,all[0].version)
      foot.append(historyButton)
    }
    if (foot.childElementCount) card.append(foot)
    host.append(card)
  }
}
