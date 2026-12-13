import {spawn} from 'node:child_process'
import {EventEmitter} from 'node:events'
import {createInterface} from 'node:readline'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {join,resolve,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {home} from './runtime.mjs'
import {editorSession,preserveCanvas,resource} from './browser.mjs'

async function executable(verify) {
  if (process.env.SIAN_EXE) return join(home,'SianView.exe')
  const {buildView}=await import('../tools/webview.mjs')
  const {start}=await import('../tools/distribution.mjs')
  const dir=start('view')
  await buildView(dir,verify)
  return join(dir,'SianView.exe')
}

// Runs only in the main document at the internal editor URL.
function bridge(editor) {
  if (window!==top || location.href!==editor) return
  const {webview}=window.chrome
  const waiting=new Map()
  let index=0
  window.sianReady=error=>webview.postMessage(JSON.stringify({ready:true,error}))
  window.sian=(method,arg)=>new Promise((resolve,reject)=>{
    const id=++index
    waiting.set(id,{resolve,reject})
    if(method==='file' || method==='files') {
      const files=Array.from(document.getElementById('filePicker').files)
      if(files.length) webview.postMessageWithAdditionalObjects('pick',files)
    }
    webview.postMessage(JSON.stringify({id,method,arg}))
  })
  webview.addEventListener('message',({data:{id,result,error}})=>{
    const call=waiting.get(id)
    if(!call) return
    waiting.delete(id)
    if (error) call.reject(new Error(error))
    else call.resolve(result)
  })
}

export async function openDesktop(options,editor) {
  const verify=options.verifyDesktop===true && !process.env.SIAN_EXE
  const program=await executable(verify)
  if(!existsSync(program)) throw Error('WebView2 호스트를 찾지 못했어요. 실행 파일을 다시 확인하세요.')
  let child
  const closed=Promise.withResolvers(),started=Promise.withResolvers()
  const page=new EventEmitter()
  const waiting=new Map()
  let lastFiles,stopping=false
  const send=(type,id,data)=>{
    if (!stopping && child.stdin.writable) child.stdin.write(type+'\t'+id+'\t'+data+'\n')
  }
  function request(type,value='',target='',timeout=35000) {
    if (stopping) return Promise.reject(Error('시안 창이 닫혔어요.'))
    const id=randomUUID()
    const {promise,resolve,reject}=Promise.withResolvers()
    const timer=setTimeout(()=>reject(Error('시안 창의 응답 시간이 초과되었어요.')),timeout)
    waiting.set(id,{resolve,reject,type,target})
    send(type,id,JSON.stringify(typeof value==='function'?value(id):value))
    return promise.finally(()=>{clearTimeout(timer);waiting.delete(id)})
  }
  const evaluate=(target,fn,arg,timeout)=>request(target===editor?'editor':'frame',id=>{
    const condition=target===editor?'location.href':'location.origin'
    return '(()=>{const reply=(result,error)=>chrome.webview.postMessage(JSON.stringify({call:"'+id+'",result,error}));'+
      'if ('+condition+'!=='+JSON.stringify(target)+')return;'+
      'Promise.resolve().then(()=>('+fn.toString()+')('+JSON.stringify(arg)+')).then(x=>reply(x),e=>reply(null,String(e.message||e)))})()'
  },target,timeout)
  const close=async()=>{
    if (!stopping) {
      send('close','0','null')
      stopping=true
      child.stdin.end()
    }
    return closed.promise
  }
  Object.assign(page,{
    url:()=>editor,
    bringToFront:()=>request('raise'),
    importFile:path=>request('import',[path]),
    openComparison:input=>evaluate(editor,value=>window.openComparison(value),input,410000),
    files:()=>{const paths=lastFiles;lastFiles=null;return paths??[]},
    evaluate:(fn,arg)=>evaluate(editor,fn,arg),
    live:target=>({evaluate:(fn,arg)=>evaluate(target,fn,arg)})
  })
  if (verify) page.test=request
  const {getSource,invoke}=editorSession(page,options)
  const root=resolve(tmpdir())
  const profile=mkdtempSync(join(root,'SianView-'))
  // This winexe owns the interactive window. SW_HIDE also hides its only form.
  child=spawn(program,[profile],{cwd:home,windowsHide:false,stdio:'pipe'})
  page.pid=child.pid
  const fail=err=>{started.reject(err);if (!stopping) {console.error(err.message);void close()}}
  child.stdin.on('error',e=>{if (!stopping) fail(e)})
  child.on('error',fail)
  child.stderr.on('data',s=>process.stderr.write(s))
  child.on('close',code=>{
    stopping=true
    for(const call of waiting.values()) call.reject(Error('시안 창이 닫혔어요.'))
    started.reject(Error('WebView2 시작 실패 ('+code+'). WebView2 Runtime을 확인하거나 open --edge를 사용하세요.'))
    page.emit('close')
    try {
      if (dirname(profile)!==root || !/^SianView-[a-z0-9]{6}$/i.test(basename(profile))) throw Error('Unexpected temp path')
      rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:80})
    }
    catch {console.warn('임시 WebView2 프로필이 아직 사용 중이에요.')}
    closed.resolve()
  })
  async function receive(line) {
    const a=line.indexOf('\t'),b=line.indexOf('\t',a+1)
    if(a<1 || b<0) return
    const type=line.slice(0,a),id=line.slice(a+1,b)
    let data
    try {data=JSON.parse(line.slice(b+1))} catch {return}
    if (type==='ready') {
      const script='('+preserveCanvas.toString()+')();('+bridge.toString()+')('+JSON.stringify(editor)+')'
      send('boot','0',JSON.stringify(script))
    } else if (type==='closing') {
      if (stopping) return
      try {
        await page.evaluate(()=>window.flushSian?.())
        await close()
      } catch {send('unsaved','0','null')}
    } else if (type==='fatal') {
      fail(Error('WebView2 · '+data+' (open --edge)'))
    } else if (type==='get'||type==='doc') {
      const response=await resource(data,'GET',type==='doc'?'document':'asset',getSource())
      const {body='',contentType,status=403,headers={}}=response?{status:200,...response}:{}
      if (contentType) headers['content-type']=contentType
      const lines=Object.entries(headers).map(([k,v])=>k+': '+v).join('\r\n')
      send('body',id,status+'\t'+JSON.stringify(lines)+'\t'+Buffer.from(body).toString('base64'))
    } else if (type==='ok'||type==='error') {
      if(type==='ok') waiting.get(id)?.resolve(data)
      else waiting.get(id)?.reject(Error(data))
    } else if (type==='file') {
      lastFiles=data
    } else if (type==='editor' || type==='frame') {
      if (!data || typeof data!=='object') return
      if (data.call) {
        const call=waiting.get(data.call)
        if (call?.type!==type || call.target!==(type==='editor'?editor:id)) return
        if(data.error) call.reject(Error(data.error))
        else call.resolve(data.result)
      } else if (type==='editor') {
        if (data.ready) {
          if (data.error) return fail(Error(data.error))
          send('loaded','0','null')
          return started.resolve()
        }
        if(!Number.isSafeInteger(data.id) || typeof data.method!=='string') return
        try {
          const result=await invoke(data.method,data.arg)
          send('reply','0',JSON.stringify({id:data.id,result}))
        } catch (err) { send('reply','0',JSON.stringify({id:data.id,error:err.message})) }
      }
    }
  }
  createInterface({input:child.stdout,crlfDelay:Infinity}).on('line',line=>receive(line).catch(fail))
  const timer=setTimeout(()=>fail(Error('WebView2 시작 시간이 초과됐어요.')),50000)
  try {
    await started.promise
    return {page,context:Object.assign(new EventEmitter(),{close})}
  } catch (err) {await close();throw err}
  finally {clearTimeout(timer)}
}
