import {en} from './locale.mjs'
import {icon} from './icons.mjs'

const field=(tag,caption,placeholder='')=>{
  const label=document.createElement('label'),input=document.createElement(tag)
  label.textContent=caption
  label.append(input)
  input.placeholder=placeholder
  input.maxLength=tag==='input'?150:2000
  return {label,input}
}

// Nothing from a draft or a chat is inferred or copied. The user decides what
// the next conversation sees. Include the executable only on explicit copy.
export async function brief(modal,{ref,group,original,available=12}={}) {
  const info=await window.sian('connection',{id:ref})
  const section=document.createElement('section')
  section.className='designBrief'
  const compareWith=document.createElement('select')
  const pinned=original?.id && !group?await window.sian('connection',{id:original.id}):null
  compareWith.id='briefOriginal'
  if (pinned) {
    const label=document.createElement('label')
    label.textContent=en?'Compare with':'함께 비교할 원본'
    compareWith.add(new Option(en?'New alternatives only':'새 대안만 비교',''))
    compareWith.add(new Option((en?'Current draft · ':'편집 중인 사본 · ')+(original.screen||original.id),original.id))
    label.append(compareWith)
    section.append(label)
  }
  const goal=field('input',en?'Screen and goal':'화면과 목표',en?'Inventory · find an item faster':'인벤토리에서 원하는 아이템을 빨리 찾기')
  const fixed=field('textarea',en?'Required content and behavior':'꼭 유지할 정보와 기능',en?'Item counts, filters, equipment comparison':'보유 수량, 필터, 장비 비교')
  const directions=field('textarea',en?'One direction per line':'후보마다 한 줄씩 다른 방향')
  directions.input.value=en?'Show the most information at a glance\nMinimize actions for a frequent task':'한눈에 최대한 많은 정보를 보기\n자주 쓰는 조작을 최소 단계로 끝내기'
  if (available===1) directions.input.value=directions.input.value.split('\n')[0]
  const hint=document.createElement('p')
  hint.textContent=en?'Paste into a fresh chat to reduce the influence of past drafts. The request includes a local command.':'이전 대화의 영향을 줄이려면 새 채팅에 붙여 넣으세요. 입력한 조건과 이 PC에서 실행할 명령을 담아요.'
  const copy=document.createElement('button')
  copy.id='copyBrief'
  copy.className='primary'
  copy.innerHTML=icon('copy')
  copy.append(en?'Copy request':'요청문 복사')
  const output=document.createElement('textarea')
  output.hidden=output.readOnly=true
  output.rows=7
  const status=document.createElement('p')
  status.setAttribute('role','status')
  copy.onclick=async()=>{
    const plan=directions.input.value.split('\n').map(v=>v.trim()).filter(Boolean)
    if (!goal.input.value.trim()) {goal.input.focus();status.textContent=en?'Enter a goal.':'화면과 목표를 입력해 주세요.';return}
    const originalId=compareWith.value
    const limit=originalId?available-1:available
    const min=group || originalId?1:2
    if (plan.length<min || plan.length>limit) {
      directions.input.focus()
      const range=min===limit?String(min):min+'–'+limit
      status.textContent=en?'Number of options allowed here · '+range:'후보를 '+range+'개 입력해 주세요.'
      return
    }
    const target=group?' --group '+group:originalId?' --original-id '+originalId:''
    const connection=originalId?pinned:info
    const command=connection.powerShell+' compare'+target+' '+plan.map((_,i)=>'option-'+(i+1)+'.html').join(' ')+' --session '+connection.session+' --json'+connection.profile
    output.value=[
      goal.input.value.trim(),
      fixed.input.value.trim() && (en?'Keep ':'필수 조건 · ')+fixed.input.value.trim(),
      en?'Start from these requirements. Design each option independently and keep the same data. Vary the layout and interaction priorities. Write one self-contained HTML file per option in a new temporary folder. Leave source files unchanged.':
        '이 조건부터 출발해서 각 안을 독립적으로 설계해 줘. 같은 데이터로 정보 배치와 조작 순서를 다르게 해 줘. 새 임시 폴더에 안마다 독립 HTML을 만들고 원본은 그대로 둬.',
      ...plan.map((v,i)=>'option-'+(i+1)+'.html · '+v),
      en?'Run the following PowerShell command from that folder. Explain the trade-offs.':'그 폴더에서 아래 PowerShell 명령으로 시안에 함께 열고 각 안의 장단점을 알려 줘.',
      command
    ].filter(Boolean).join('\n')
    output.hidden=false
    try {
      await navigator.clipboard.writeText(output.value)
      status.textContent=en?'Copied. Paste into your coding chat.':'복사했어요. 코딩 AI 채팅에 붙여 넣으세요.'
    } catch {
      output.focus()
      output.select()
      status.textContent=en?'Press Ctrl+C to copy.':'Ctrl+C로 복사하세요.'
    }
    status.scrollIntoView({block:'nearest'})
  }
  section.append(hint,goal.label,fixed.label,directions.label,copy,output,status)
  await modal(en?'Ask for alternatives':'디자인 대안 요청문',section,en?'Close':'닫기')
}
