import {captureDocument} from './capture.mjs'

const $=id=>document.getElementById(id)
const message=key=>chrome.i18n.getMessage(key)
document.documentElement.lang=message('lang')
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent=message(el.dataset.i18n)
$('name').placeholder=message('example')
const status=text=>{$('status').textContent=text}
let packet
function encode() {
  const snapshot={...packet.snapshot,screen:$('name').value.trim() || message('imports')}
  return 'SIAN-SCENE/1\n'+JSON.stringify({...packet,snapshot})
}
$('copy').onclick=async()=>{
  try {
    await navigator.clipboard.writeText(encode())
    status(message('success'))
  } catch { status(message('failure')) }
}
$('save').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([encode()],{type:'application/octet-stream'}))
  link.download='Sian-'+Date.now()+'.sian'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  status(message('saved'))
}

try {
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  const url=new URL(tab.url)
  if (!/^https?:$/.test(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) ||
      url.username || url.password) throw new Error()
  $('host').textContent=url.host
  status(message('capturing'))
  const [frame]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:captureDocument,args:[null,{external:true}],injectImmediately:true})
  if (!frame?.result?.snapshot?.html || frame.result.origin!==url.origin) throw new Error()
  packet=frame.result
  $('name').value=packet.snapshot.screen??''
  $('copy').disabled=$('save').disabled=false
  status(packet.width+' × '+packet.height+' · '+(packet.snapshot.warnings.length?message('partial'):message('ready')))
} catch {
  status(message('blocked'))
}
