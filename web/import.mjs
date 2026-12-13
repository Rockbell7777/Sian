import {t,translateTemplate,errorText} from './locale.mjs'
// Treat even locally copied scenes as untrusted. Rebuild the passive document
// under a new policy and only accept numeric positions from the packet.
const prefix='SIAN-SCENE/1\n'
const limit=64*1024*1024
const passive="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
const validNumber=n=>Number.isFinite(n)&&Math.abs(n)<1e8
const index=n=>Number.isSafeInteger(n)&&n>=0&&n<=2_000_000
const validImage=s=>/^data:image\/(?:png|jpe?g|webp|gif|svg\+xml|bmp|avif|x-icon)[;,]/i.test(s)
function check(value) {
  if (!value) throw new Error(t('시안에서 읽을 수 없는 장면이에요. 로컬 탭에서 다시 복사해 주세요.'))
}
export function isScene(text) {return /^SIAN-SCENE\/1\r?\n/.test(text)}
export async function fromSceneFile(file) {
  check(file.size<=limit)
  return file.text()
}

export function decodeScene(text) {
  check(text.length<=limit && isScene(text))
  let data
  try {data=JSON.parse(text.slice(prefix.length))} catch {check(false)}
  const {width,height,origin,snapshot:s}=data??{}
  check(typeof origin==='string' && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(origin))
  check([width,height].every(n=>Number.isSafeInteger(n)&&n>=120&&n<=8192) && width*height<=32_000_000)
  check(typeof s?.html==='string' && s.html.length<=40_000_000)
  check(Array.isArray(s.scroll) && s.scroll.length<5000 && validNumber(s.scrollX) && validNumber(s.scrollY))
  check(s.scroll.every(p=>Array.isArray(p)&&p.length===3&&index(p[0])&&validNumber(p[1])&&validNumber(p[2])))
  check(Array.isArray(s.dialogs) && s.dialogs.length<100 && s.dialogs.every(index))

  const doc=new DOMParser().parseFromString('<!doctype html><meta http-equiv="Content-Security-Policy" content="'+passive+'">'+s.html,'text/html')
  const root=doc.documentElement
  for (const el of root.querySelectorAll('meta,link,base,script,object,applet,frame,iframe,frameset,embed,portal,noscript,template,video,audio,track,source,foreignObject,animate,set,animateMotion,animateTransform')) el.remove()
  check(doc.head && doc.body && doc.body.hasAttribute('data-sian'))
  const ids=new Set()
  for (const el of [root,...root.querySelectorAll('*')]) {
    const tag=el.localName.toLowerCase()
    const field=(tag==='input'||tag==='textarea') && !el.hidden && !['password','hidden','file'].includes(el.type) &&
      !/(password|one-time-code|cc-)/i.test(el.getAttribute('autocomplete'))
    // The browser clears malformed time values when it parses the packet.
    const clock=field && el.type==='time' && el.value && el.value===el.defaultValue
    for (const attr of [...el.attributes]) {
      const name=attr.name.toLowerCase()
      if (name.startsWith('on') || ['action','formaction','ping','target','download','formtarget','srcset','srcdoc','autofocus','contenteditable','nonce','poster','autocomplete','integrity','name','is','attributionsrc'].includes(name) ||
        (name==='value' && !clock) || (name==='placeholder' && !field) ||
        (name==='src' && !(tag==='img' && validImage(attr.value))) ||
        ((name==='href'||name==='xlink:href') && !attr.value.startsWith('#') && !(tag==='image' && validImage(attr.value))) ||
        (name==='data-sian-canvas' && (tag!=='canvas'||!attr.value.startsWith('data:image/png;base64,')))) el.removeAttribute(attr.name)
    }
    if (tag==='textarea') el.textContent=''
    const id=el.getAttribute('data-sian')
    if (id!==null) {
      check(index(Number(id)) && String(Number(id))===id && !ids.has(id))
      ids.add(id)
    }
  }
  const csp=doc.createElement('meta')
  csp.httpEquiv='Content-Security-Policy'
  csp.content=passive
  doc.head.prepend(csp)
  const html='<!doctype html>'+root.outerHTML
  check(html.length<=40_000_000)
  const screen=typeof s.screen==='string' && s.screen.trim()?s.screen.trim().slice(0,80):t('가져온 장면')
  return {origin,width,height,snapshot:{screen,html,scroll:s.scroll,scrollX:s.scrollX,scrollY:s.scrollY,
    dialogs:s.dialogs,overlayScrollbars:!!s.overlayScrollbars,imported:true,
    warnings:s.warnings?.length?[t('일부 이미지나 스타일을 가져오지 못했어요.')]:[]}}
}

// An authenticated or transient state may be unreachable in the isolated
// runner. Let the user supply that state without connecting to the server.
export async function resultSource(confirm,text,row,label) {
  const dialog=document.getElementById('dialog')
  const content=document.createElement('div')
  content.textContent=text
  const tab=document.createElement('div')
  tab.className='resultImport'
  tab.innerHTML='<strong>이미 열린 탭과 비교하려면</strong><p>확장 프로그램으로 복사한 장면을 여기에 붙여넣거나(Ctrl + V) 파일을 선택하세요.</p><button type="button" class="bordered">.sian 파일 선택</button><input type="file" accept=".sian" hidden><p role="alert" hidden></p>'
  content.append(tab)
  translateTemplate(tab)
  const picker=tab.querySelector('input')
  const alert=tab.querySelector('[role=alert]')
  let scene
  const read=async text=>{
    try {
      const packet=await text
      if (!dialog.open || !tab.isConnected) return
      scene=decodeScene(packet)
      dialog.close('scene')
    } catch (err) {
      alert.hidden=false
      alert.textContent=errorText(err)
    }
  }
  const paste=event=>{
    const packet=event.clipboardData?.getData('text/plain')
    if (!isScene(packet)) return
    event.preventDefault()
    read(packet)
  }
  tab.querySelector('button').onclick=()=>picker.click()
  picker.onchange=()=>{
    if (picker.files.length) read(fromSceneFile(picker.files[0]))
    picker.value=''
  }
  dialog.addEventListener('paste',paste)
  let action
  try {action=await confirm(t('반영한 화면을 불러올까요?'),content,t('최신 원본 열기'),true)}
  finally {dialog.removeEventListener('paste',paste)}
  if (action!=='scene') return action
  const mismatch=scene.origin!==new URL(row.source.location).origin
  const size=scene.width!==row.width || scene.height!==row.height
  const prompt=label+t('의 반영본으로 아래 장면을 저장하고 비교해요.\n')+scene.snapshot.screen+' · '+scene.width+' × '+scene.height+'\n'+scene.origin+
    (mismatch?t('\n처음 주소와 다른 서버예요.'):'')+(size?t('\n원래 크기(')+row.width+' × '+row.height+t(')와 달라요.'):'')+
    t('\n\n기존 토론 대상은 그대로 유지돼요.')
  return await confirm(t('이 장면을 반영본으로 저장할까요?'),prompt,t('반영본 저장'),true)?scene:null
}
