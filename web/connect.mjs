import {t,en,translateTemplate,errorText,editCount} from './locale.mjs'
import {icon} from './icons.mjs'
import {sharedLabel} from './geometry.mjs'
import {editName} from './drawing.mjs'
import {slotNote} from './scene.mjs'
import {sheetPng,comparisonPng} from './sheet.mjs'

const $=id=>document.getElementById(id)
const ref=r=>({id:r.id,version:r.version})
const heading=r=>t('시안 ')+String(r.id).padStart(2,'0')+' v'+(r.projectVersion??r.version)
const copyIcon=()=>icon('copy')
function feedback(node,message,issue=false) {
  node.classList.toggle('problem',issue)
  node.textContent=message
}
async function copyText(field,status,success=t('복사했어요. 채팅에 붙여 넣으세요.')) {
  try {
    await navigator.clipboard.writeText(field.value)
    feedback(status,success)
  } catch {
    field.focus()
    field.select()
    feedback(status,t('텍스트를 선택했어요. Ctrl+C로 복사하세요.'),true)
  }
}
function tabs(node,items,update) {
  node.replaceChildren()
  for (const [key,title] of items) {
    const b=document.createElement('button')
    b.type='button'
    b.dataset.key=key
    b.textContent=title
    b.onclick=()=>{
      for (const tab of node.children) tab.setAttribute('aria-pressed',String(tab===b))
      update(key)
    }
    node.append(b)
  }
  node.firstElementChild.click()
}

export async function openConnection(id) {
  const dialog=$('connectionDialog')
  const info=await window.sian('connection',{id})
  const active=await window.sian('discussion',{id})
  const code=$('settingsText'),status=$('settingsStatus')
  $('connectionSession').textContent=info.session
  $('connectionDir').textContent=info.dataDir
  $('connectionState').textContent=active?t('토론 대상 · ')+heading(active)+(active.shared?'':t(' · MCP 미지정')):t('토론할 버전을 먼저 준비해 주세요.')
  $('connectionClose').onclick=()=>dialog.close()
  $('settingsCopy').onclick=()=>copyText(code,status,t('복사했어요.'))
  const options={
    cli:[t('토론 버전 읽기'),t('로컬 파일을 열 수 있는 AI에게 아래 명령을 전달하세요. PowerShell에서 직접 실행해도 돼요.'),info.cli,t('명령 복사')],
    desktop:[t('ChatGPT 데스크톱'),t('설정에서 MCP 서버를 추가하세요. 이름은 sian, 방식은 STDIO예요. 아래 인수는 순서대로 추가하고 SIAN_DATA_DIR는 환경 변수에 넣은 뒤 저장하고 재시작하세요.'),'',null],
    codex:[t('Codex 설정'),t('사용자 폴더의 .codex/config.toml에 추가하세요. 이미 sian 항목이 있다면 해당 항목만 교체하세요.'),info.codex,t('설정 복사')],
    json:[t('로컬 MCP 설정'),t('Claude Desktop 등 로컬 stdio를 지원하는 앱용이에요. 설정의 mcpServers 안에 sian 항목을 추가하고 앱을 다시 시작하세요.'),info.json,t('설정 복사')]
  }
  const list=$('desktopParams')
  list.replaceChildren()
  function field(title,value) {
    const line=document.createElement('div')
    const text=document.createElement('span')
    text.textContent=title
    const field=document.createElement('input')
    field.setAttribute('aria-label',title)
    field.value=field.title=value
    field.readOnly=true
    const copy=document.createElement('button')
    copy.type='button'
    copy.setAttribute('aria-label',title+t(' 복사'))
    copy.innerHTML=copyIcon()
    copy.onclick=()=>copyText(field,status,t('복사했어요.'))
    line.append(text,field,copy)
    list.append(line)
  }
  field(t('명령'),info.entry.command)
  info.entry.args.forEach((value,i)=>field(t('인수 ')+(i+1),value))
  field('SIAN_DATA_DIR',info.dataDir)
  tabs($('settingsTabs'),[['cli','CLI'],['desktop','ChatGPT'],['codex','Codex'],['json','Claude · MCP']],key=>{
    const [title,note,data,action]=options[key]
    $('settingsTitle').textContent=title
    $('settingsHelp').textContent=note
    code.value=data
    code.hidden=$('settingsCopy').hidden=key==='desktop'
    list.hidden=key!=='desktop'
    code.rows=key==='cli'?3:9
    code.scrollTop=0
    $('settingsCopy').innerHTML=copyIcon()+(action||'')
    feedback(status,'')
  })
  dialog.showModal()
  dialog.scrollTop=0
}

export function requestText(kind,record,info) {
  const code=heading(record)
  const end=t('배치와 메모를 검토하고 장단점부터 얘기해 주세요. 원본 코드는 그대로 두세요.')
  if (kind==='mcp') return code+t(' 검토를 부탁해요. sian_review(id=')+record.id+', version='+record.version+t(')와 sian_image로 원본과 번호 표시 화면을 확인해 주세요. ')+end
  if (kind==='cli') return code+t(' 검토를 부탁해요. 다음 PowerShell 명령으로 시안을 읽고, 결과의 files에 있는 이미지를 열어 주세요.\n')+
    info.cli+' --id '+record.id+(record.projectVersion && record.projectVersion!==record.version ?
      ' --project-version '+record.projectVersion:' --version '+record.version)+'\n'+end
  const list=record.edits.map((e,i)=>{
    const details=sharedLabel(e)
    return (i+1)+'. '+editName(e)+(details?' · '+details:'')+slotNote(e,record.edits)+
      (e.visible===false?t(' · 화면 밖'):'')+(e.note.trim()?'\n   '+e.note.trim():'')
  })
  if (record.edits.some(e=>e.drawing)) list.push(t('직접 그린 선과 도형은 편집용 표시예요. 실제 화면에는 추가하지 마세요.'))
  return [code+' · '+record.width+' × '+record.height,...list,'',end].join('\n').trim()
}

function groupRequest(kind,records,info,title) {
  const lines=[title]
  for (const record of records) {
    const version=t('시안 ')+String(record.id).padStart(2,'0')+' v'+record.version
    lines.push(record.comparisonLabel+' · '+version+(en?' · Project v':' · 프로젝트 v')+record.projectVersion)
    if (record.candidateNote) lines.push(record.candidateNote)
    if (kind==='paste') lines.push(...record.edits.map((e,i)=>[String(i+1)+'.',editName(e),sharedLabel(e),e.note].filter(Boolean).join(' ')))
  }
  if (kind==='cli') lines.push('',info.cli,en?'Read comparison.items and open each set of files.':'comparison.items의 각 후보별 files와 changes를 확인해 주세요.')
  if (kind==='mcp') lines.push('',en?'Call sian_review({}), then sian_review and sian_image for each listed id and version.':'sian_review({})의 comparison.items에 있는 각 id와 version으로 sian_review와 sian_image를 호출해 주세요.')
  if (kind!=='paste') lines.push(en?'If the selected scene IDs and versions have changed, ask me to confirm the selection first.':'선택한 시안 번호와 버전이 위 목록과 다르면 먼저 어떤 안을 검토할지 물어봐 주세요.')
  lines.push(t('배치와 메모를 검토하고 장단점부터 얘기해 주세요. 원본 코드는 그대로 두세요.'))
  return lines.join('\n')
}
export async function handoff({item,title,connect,unpin}) {
  const [info,record]=await Promise.all([window.sian('connection',ref(item)),window.sian('notes',ref(item))])
  const group=item.comparison
  const records=group && await Promise.all(group.items.map(async c=>({
    ...await window.sian('notes',ref(c)),candidateNote:c.note,
    comparisonLabel:(c.role==='base'?(en?'Base':'기본안'):(en?'Reference':'참고안'))+' · '+c.screen
  })))
  const el=document.createElement('section')
  el.className='handoff'
  el.innerHTML='<div class="prepared">'+icon('saved')+'<strong></strong><span></span></div>'+
    '<p class="disclose">이 PC에 저장했어요. 연결한 MCP는 지정한 한 버전만 읽을 수 있어요. 채팅 전송은 직접 해 주세요.</p>'+
    '<div class="tabs" id="sendTabs" role="group" aria-label="전달 방법"></div><p class="sendTip"></p>'+
    '<label class="requestField"><textarea class="copyField" id="requestText" aria-label="복사할 검토 요청" readonly></textarea></label>'+
    '<div class="copyActions"><button id="copySheet" class="primary">'+icon('copy')+'한 장으로 복사</button>'+
    '<button id="copyRequest" class="bordered">'+copyIcon()+'<span>요청 복사</span></button>'+
    '<button id="copyImage" class="bordered">'+icon('picture')+'번호 이미지 복사</button></div>'+
    '<div class="feedback" role="status"></div><div class="shareLinks" data-dialog-actions><button id="setup">'+icon('link')+'AI 연결 방법</button>'+
    '<button id="unpinNow">토론 지정 해제</button></div>'
  translateTemplate(el)
  const get=q=>el.querySelector(q)
  const text=get('textarea'),status=get('.feedback'),picture=get('#copyImage'),sheet=get('#copySheet')
  get('strong').textContent=heading(record)
  get('.prepared span').textContent=title+' · '+editCount(record.edits.length)
  if (group) {
    get('strong').textContent=title
    get('.prepared span').textContent=en?records.length+' designs':'선택한 화면 '+records.length+'개'
    get('.disclose').textContent=en?'Only selected versions and notes are available to connected MCP clients. Paste the request into your chat.':'연결한 MCP에는 선택한 버전과 메모만 공유돼요. 아래 내용을 기존 대화에 붙여 넣으세요.'
  }
  get('#setup').onclick=()=>connect().catch(err=>feedback(status,errorText(err),true))
  get('#unpinNow').onclick=async()=>{
    try {await unpin(item);$('dialog').close()} catch(err) {feedback(status,errorText(err),true)}
  }
  get('#copyRequest').onclick=()=>copyText(text,status)
  const tips={
    mcp:t('MCP를 연결했다면 아래 요청만 채팅에 붙여 넣으세요.'),
    cli:t('이 PC에서 AI가 저장된 시안을 읽는 명령이에요. 실행 경로가 포함돼요.'),
    paste:t('화면과 메모를 복사해 ChatGPT, Gemini, Claude 등 AI 채팅창에 붙여 넣으세요.')
  }
  const pref=sessionStorage.getItem('handoff')
  tabs(get('#sendTabs'),[['paste','Chat'],['cli','CLI'],['mcp','MCP']],kind=>{
    sessionStorage.setItem('handoff',kind)
    text.value=group?groupRequest(kind,records,info,title):requestText(kind,record,info)
    text.scrollTop=0
    get('.sendTip').textContent=tips[kind]
    get('#copyRequest span').textContent=kind==='cli'?t('명령문 복사'):t('요청 복사')
    picture.hidden=sheet.hidden=kind!=='paste'
    get('#copyRequest').className=sheet.hidden?'primary':'bordered'
    feedback(status,'')
  })
  if (pref==='mcp'||pref==='cli') get('#sendTabs [data-key='+pref+']').click()
  async function copyImage(combined) {
    picture.disabled=sheet.disabled=true
    const image=group?comparisonPng(records,combined,r=>window.sian('preview',{...ref(r),view:'marked'})):
      window.sian('preview',{...ref(item),view:'marked'}).then(async url=>
      combined ? sheetPng(url,record) : (await fetch(url)).blob())
    feedback(status,t('이미지를 준비하고 있어요.'))
    try {
      // Call write while the click still grants user activation. The clipboard
      // item resolves when the complete PNG is available, even on slower PCs.
      await navigator.clipboard.write([new ClipboardItem({'image/png':image})])
      feedback(status,combined?t('한 장으로 복사했어요. 채팅에 붙여 넣으세요.'):t('번호 이미지를 복사했어요. 채팅에 붙여 넣으세요.'))
    } catch {
      try {await image} catch (err) {
        feedback(status,err instanceof RangeError?err.message:t('이미지를 만들지 못했어요. 요청 복사를 이용하세요.'),true)
        return
      }
      feedback(status,t('이미지 복사가 차단됐어요. 보관함에서 이 버전의 이미지를 열어 주세요.'),true)
    } finally {picture.disabled=sheet.disabled=false}
  }
  picture.onclick=()=>copyImage(false)
  sheet.onclick=()=>copyImage(true)
  return el
}
