import {t} from './locale.mjs'
// Only the action id and the physical key combination cross the editor bridge.
// Key labels and validation are shared by the editor and local preference store.
export const groups=[
  ['select','선택과 이동','cursor'],
  ['edit','편집','pencil'],
  ['view','화면과 도구','panel'],
  ['guide','기본 조작','help']
]

export const actions=[
  {id:'pick',group:'select',name:'안쪽 요소 선택',hint:'버튼 속 글자나 아이콘을 바로 선택해요.',key:'Alt+Click',gesture:'Click'},
  {id:'up',group:'select',name:'상위 요소 선택',key:'Alt+ArrowUp'},
  {id:'down',group:'select',name:'하위 요소로 돌아가기',hint:'상위로 올라가기 전에 선택한 요소예요.',key:'Alt+ArrowDown'},
  {id:'step',group:'select',name:'10px씩 이동',key:'Shift+Arrows',gesture:'Arrows'},
  {id:'ratio',group:'select',name:'비율 유지하며 크기 조절',key:'Shift+Resize',gesture:'Resize'},
  {id:'undo',group:'edit',name:'실행 취소',key:'Ctrl+KeyZ'},
  {id:'redo',group:'edit',name:'다시 실행',key:'Ctrl+Shift+KeyZ'},
  {id:'duplicate',group:'edit',name:'선택한 요소 복제',hint:'사본을 만들어 원본과 따로 배치해요.',key:'Ctrl+KeyD'},
  {id:'note',group:'edit',name:'메모 작성',hint:'선택한 요소에 메모를 남겨요.',key:'KeyC'},
  {id:'compare',group:'edit',name:'원본 보기',hint:'키를 누르고 있는 동안 원본을 보여 줘요.',key:'Space'},
  {id:'panel',group:'view',name:'편집 패널 열기·닫기',key:'KeyP'},
  {id:'library',group:'view',name:'보관함 열기',key:'KeyB'},
  {id:'help',group:'view',name:'단축키와 조작법',key:'Ctrl+Slash'}
]

export const guide=[
  ['요소 이동','드래그','터치할 때는 요소를 먼저 한 번 누르세요.'],
  ['1px씩 이동','방향키'],
  ['크기 조절','모서리 끌기'],
  ['문구와 스타일','두 번 클릭','글자가 없는 요소와 그림은 메모를 열어요.'],
  ['같은 장면에서 복사·붙여넣기','Ctrl + C / Ctrl + V','선택한 요소나 그림을 복사해요. 다른 장면을 열면 비워요.'],
  ['복제본이나 그림 삭제','Delete / Backspace'],
  ['화면과 목록 스크롤','휠 · 가운데 버튼 끌기','터치할 때는 손가락으로 쓸어 넘기세요.'],
  ['가로로 스크롤','Shift + 휠'],
  ['한 화면씩 스크롤','Page Up · Page Down'],
  ['맨 위·아래로 이동','Home · End'],
  ['선택 해제·동작 취소','Esc'],
  ['시안 홈 열기','왼쪽 위 로고'],
  ['복사한 장면 가져오기','홈에서 Ctrl + V','로컬 장면 복사 확장에서 가져온 화면을 붙여 넣어요.'],
  ['이전 화면으로 이동','실행 → 뒤로','실행 앱에 기록이 없으면 처음부터 다시 열 수 있어요.'],
  ['장면 고정','실행 → 편집','뒤쪽 앱의 시간은 계속 흐를 수 있어요. 처음 수정할 때부터 자동으로 저장돼요.'],
  ['수정 없이 보관하기','실행 → 장면 저장','보관함에서 다시 열어 편집할 수 있어요.'],
  ['새 화면 크기로 시작','화면 크기 선택','실행 화면에서 새 시안을 만들어요. 이전 작업은 보관함에 남아요.']
]
export const defaults=Object.freeze(Object.fromEntries(actions.map(a=>[a.id,a.key])))
export const modifiers=['Ctrl','Alt','Shift']
export const arrows=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']
const labels={ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Click:'클릭',Arrows:'방향키',Resize:'모서리 끌기',Slash:'/',Comma:',',Period:'.'}
export const keyChoices=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l=>'Key'+l).concat(
  [...'0123456789'].map(n=>'Digit'+n),'Space',...arrows,'Slash','Comma','Period')

export const label=code=>t(labels[code])||code.replace(/^(Key|Digit)/,'')
export const keyText=combo=>combo.split('+').map(label).join('+')
export const extraRedo='Ctrl+KeyY'
export function modifierKey(e) {
  return [e.ctrlKey||e.metaKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':''].filter(Boolean).join('+')
}
export function fromKey(e) {
  return [modifierKey(e),e.code].filter(Boolean).join('+')
}
export function matchesGesture(e,binding) {
  return modifierKey(e)===binding.split('+')[0]
}
export function commandFor(keys,e) {
  const combo=fromKey(e)
  if (keys.redo===defaults.redo && combo===extraRedo) return 'redo'
  return actions.find(a=>!a.gesture && keys[a.id]===combo)?.id
}

function combinations(action,combo) {
  if (action.id==='step') return arrows.map(code=>combo.replace('Arrows',code))
  if (action.id==='redo' && combo===defaults.redo) return [combo,extraRedo]
  return [combo]
}

export function keyIssue(keys,id,combo) {
  const action=actions.find(a=>a.id===id)
  if (!action || typeof combo!=='string' || combo.length>32) return t('단축키를 확인해 주세요.')
  const parts=combo.split('+'),key=parts.pop()
  const mods=modifiers.filter(mod=>parts.includes(mod))
  if (action.gesture) {
    if (key!==action.gesture || mods.length!==1 || parts.length!==1) return t('보조 키를 하나 선택해 주세요.')
  } else {
    if (!keyChoices.includes(key) || mods.join('+')!==parts.join('+') || parts.length!==mods.length) {
      return t('영문, 숫자, 방향키, Space 또는 / , . 키를 사용하세요.')
    }
    if (!mods.length && arrows.includes(key)) return t('방향키는 1px 이동에 쓰여요. 보조 키를 함께 눌러 주세요.')
    // Leave clipboard, tab, window and navigation shortcuts to the host.
    if (mods.includes('Ctrl') && !mods.includes('Alt') &&
        (/^Digit/.test(key) || /^Key[ACFGHJLNOPQRSTUVWX]$/.test(key) || key==='KeyD' && id!=='duplicate' || key==='Space') ||
        mods.includes('Alt') && !mods.includes('Ctrl') &&
        (/^Digit/.test(key) || ['Space','KeyD','KeyE','KeyF'].includes(key))) {
      return t('브라우저나 시스템에서 쓰는 조합이에요. 다른 키를 골라 주세요.')
    }
  }
  const needed=combinations(action,combo)
  const other=actions.find(a=>a.id!==id && combinations(a,keys[a.id]).some(k=>needed.includes(k)))
  return other?'‘'+t(other.name)+t('’에 쓰고 있어요. 다른 키를 골라 주세요.'):''
}
