import { readFile } from 'node:fs/promises'
import { fork } from 'node:child_process'
import { join } from 'node:path'
import { home, mime, projects, chromium, edgeOptions, captureOptions } from './projects.mjs'
import { prepareImages,compareChanges } from './reviews.mjs'
import {brand,connection,runtime} from './runtime.mjs'
import {availableSources,parseSource,describeSource,loadSource,localResource,editorOrigin as origin} from './sources.mjs'
import {captureDocument} from '../web/freeze.mjs'
import {importComparison} from './candidates.mjs'
import {maxCandidates} from './comparisons.mjs'
const prefix = '/__sian__/'
const editor = origin + prefix + 'index.html'
const assets = new Set(['index.html','style.css','app.mjs','icons.mjs','freeze.mjs','scene.mjs','copies.mjs','drawing.mjs','geometry.mjs','scroll.mjs','export.html','export.mjs','logo.svg'])
for (const asset of ['comparisons.mjs','comparisons.css','brief.mjs','appearance.mjs','inspector.mjs','push.mjs']) assets.add(asset)
for (const asset of ['dialogs.css','keys.css','locale.mjs','keymap.mjs','keys.mjs','launcher.mjs','sessions.mjs','layers.mjs','cleanup.mjs','thumbnail.mjs','welcome.mjs','projects.mjs','connect.mjs','sheet.mjs','library.mjs','library.css','tab/capture.mjs','import.mjs']) assets.add(asset)

// Both hosts use exactly the same resource allowlist. No cookies, arbitrary
// local paths, request bodies or network redirects go through this boundary.
export async function resource(input,method,type,current) {
  const url=new URL(input)
  if (method!=='GET' || url.username || url.password) return null
  const key=url.pathname
  const headers={'cache-control':'no-store','x-content-type-options':'nosniff'}
  if (url.origin===origin) {
    if (key.startsWith(prefix) && assets.has(key.slice(prefix.length))) {
      const body=await readFile(join(home,'web',key.slice(prefix.length)))
      return {body,headers,contentType:mime(key)}
    }
    return {status:key==='/favicon.ico'?204:404,body:''}
  }
  if (current?.origin!==url.origin) return null
  try {
    let response
    if (current.source.kind==='url') {
      const target=new URL(current.upstream)
      target.pathname=url.pathname
      target.search=url.search
      response=await localResource(target,type)
    } else response=await current.file(key)
    if (!response) return {status:key==='/favicon.ico'?204:404,body:''}
    const result={...response,headers:{...headers,...response.headers}}
    if (type==='document') {
      const csp=result.headers['content-security-policy']
      const limits="form-action 'none'; connect-src "+url.origin+" data: blob:; worker-src 'none'"
      result.headers['content-security-policy']=[csp,limits].filter(Boolean).join(', ')
    }
    return result
  } catch (err) {
    if (type==='document') current.error=err.message==='fetch failed'?
      '개발 서버에 연결할 수 없어요. 서버가 실행 중인지 주소와 포트를 확인하세요.':err.message
    return null
  }
}

export function preserveCanvas() {
  if (window.top===window) return
  const native=HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext=function(type,opts,...rest) {
    const gl=type==='webgl' || type==='webgl2'
    return native.call(this,type,gl?{...opts,preserveDrawingBuffer:true}:opts,...rest)
  }
}

export async function intercept(context,getSource=()=>null) {
  await context.setOffline(true)
  await context.route('**/*', async route => {
    const req=route.request()
    const result=await resource(req.url(),req.method(),req.resourceType(),getSource())
    return result ? route.fulfill(result) : route.abort('blockedbyclient').catch(()=>{})
  })
  await context.routeWebSocket('**/*', ws => ws.close())
  await context.addInitScript(preserveCanvas)
}

async function liveFrame(page,active) {
  if (active?.error) throw new Error(active.error)
  if (page.live) return page.live(active.origin)
  const element=await page.locator('#live').elementHandle({timeout:3000})
  const frame=await element.contentFrame()
  await element.dispose()
  if (!frame || !active || new URL(frame.url()).origin!==active.origin) {
    throw new Error('화면을 열 수 없어요. 주소와 페이지의 프레임 허용 설정을 확인하세요.')
  }
  return frame
}

async function waitForApp(page,active) {
  const frame=await liveFrame(page,active)
  try {
    await frame.evaluate(async({kind,waitHidden})=>{
      const deadline=Date.now()+12000
      for(;;) {
        const root=document.querySelector('#root, #app, #__next')
        const parent=root || document.body
        const ready=parent && (parent.innerText.trim() || parent.querySelector('img,svg,canvas,input,button,textarea,video') || parent.children.length)
        if (ready && (kind!=='vite' || parent.childElementCount || document.body.innerText.trim()) &&
            !(waitHidden && document.querySelector(waitHidden))) break
        if (Date.now()>deadline) throw Error('Not ready')
        await new Promise(resolve=>setTimeout(resolve,50))
      }
      await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3500))])
      await new Promise(resolve=>setTimeout(resolve,100))
    },{kind:active.source.kind,waitHidden:active.waitHidden})
  } catch {
    throw new Error('페이지 내용이 아직 준비되지 않았어요. 실행 모드에서 화면을 확인한 뒤 편집을 눌러 주세요.')
  }
}

// Chromium already asked the user to choose this file. Resolve only that
// File object's path so its relative CSS and images can be served locally.
async function selectedFiles(page) {
  if (page.live) return page.files().map(parseSource)
  const client=await page.context().newCDPSession(page)
  try {
    const expression='document.getElementById("filePicker").files'
    const {result:{value:n}}=await client.send('Runtime.evaluate',{expression:expression+'.length'})
    if (!n || n>maxCandidates) throw Error('한 번에 HTML 파일을 12개까지 열 수 있어요.')
    const sources=[]
    for(let i=0;i<n;i++) {
      const {result}=await client.send('Runtime.evaluate',{expression:expression+'['+i+']'})
      if (!result.objectId) throw new Error('선택한 파일이 없어요.')
      const {path}=await client.send('DOM.getFileInfo',{objectId:result.objectId})
      sources.push(parseSource(path))
    }
    return sources
  } finally {await client.detach()}
}

// The CLI uses the single-window handshake and the window outlives its caller.
export async function launchWithReply(args) {
  const child=fork(join(home,'review.mjs'),args,{
    execArgv:[],stdio:['ignore','ignore','ignore','ipc'],windowsHide:true,detached:true
  })
  try {
    const result=await new Promise((resolve,reject)=>{
      child.once('message',resolve)
      child.once('error',reject)
      child.once('exit',()=>reject(Error('시안 창에서 응답을 받지 못했어요.')))
    })
    if (result.error) throw Error(result.error)
    return result
  } finally {
    if (child.connected) child.disconnect()
    child.unref()
  }
}

export function editorSession(page,{store,startProject,catalog=projects(),track,showHome=false,comparing=false}) {
  let current
  // Only this trusted, top-frame editor can look up a different owner.
  // Resolve it per request so a slow preview can't switch the next write.
  const scene=(id,key)=>store.forScene(id,key)
  const destination=track=>track?.resultOf?scene(track.resultOf.id,track.projectKey):
    track?.projectRef!==undefined?scene(track.projectRef,track.projectKey):store
  const related=id=>id===undefined?store:scene(id)
  const pending=new Map()
  function prepare({id,version}) {
    const key=id+'-'+version
    if (!pending.has(key)) pending.set(key,prepareImages(scene(id),{id,version},renderReview).finally(()=>pending.delete(key)))
    return pending.get(key)
  }
  const sources=availableSources(store,catalog)
  function shortcuts() {
    const flags=store.sourceFlags()
    return {flags,detached:catalog.filter(p=>p.kind==='vite' && flags[p.key]==='detached').map(describeSource)}
  }
  const editingState=(owner,data)=>{
    if (!data) return data
    const [row]=owner.list(data.id)
    const {scope,...draft}=data
    return {...draft,...row,external:owner!==store}
  }
  const register=p=>{sources.set(p.key,p);return describeSource(p)}
  const registerInput=input=>sources.has(input)?describeSource(sources.get(input)):register(parseSource(input))
  const initial=startProject && registerInput(startProject).key
  let cleanup
  try {cleanup=store.cleanupOnOpen()} catch {cleanup={failed:true}}
  async function invoke(method,arg={}) {
    switch(method) {
      case 'init': return {
        comparing,comparison:store.activeComparison(),
        showHome:showHome && !initial && store.hasOtherProjects(),brand,catalog:[...sources.values()].map(describeSource),startProject:initial,...shortcuts(),
        track,cleanup,welcome:store.welcome(),desktop:!!page.live,active:store.currentId(),discussion:store.currentDiscussion(),keymap:store.keymap(),language:store.language()
      }
      case 'dismissWelcome': return store.dismissWelcome()
      case 'keymap': return store.keymap()
      case 'setKey': return store.setKey(arg)
      case 'connection': {
        const owner=related(arg.id)
        return {...connection(owner.scope,{...runtime(),dataDir:store.dataDir}),session:owner.scope}
      }
      case 'register': return registerInput(arg)
      case 'file': return register((await selectedFiles(page))[0])
      case 'files': return (await selectedFiles(page)).map(describeSource)
      case 'importComparison': {
        const owner=related(arg.ref)
        return importComparison(owner,arg,{intercept,waitForApp,editor})
      }
      case 'comparison': return related(arg.ref).focusComparison(arg.group)
      case 'closeComparison': return related(arg.ref).closeComparison(arg.group)
      case 'updateComparison': return related(arg.ref).updateComparison(arg)
      case 'duplicateCandidate': return scene(arg.id).addComparison({group:arg.group,revision:arg.revision,copyId:arg.id})
      case 'checkpoint': return scene(arg.id).checkpoint(arg.id,arg.revision,arg.title)
      case 'publishComparison': return related(arg.ref).publishComparison(arg)
      case 'comparisonInfo': return related(arg.ref).comparison(arg.group)
      case 'shortcut': {
        const preset=catalog.find(p=>p.key===arg.key && p.kind==='vite')
        const p=preset||sources.get(arg.key)
        if (!p || typeof arg.connected!=='boolean') throw new Error('연결할 프로젝트를 확인해 주세요.')
        if (preset) {
          store.flagSource(p.key,arg.connected?null:'detached')
          if (arg.connected) register(p)
          else sources.delete(p.key)
        } else if (['file','url'].includes(p.kind) && store.sources().some(s=>s.key===p.key)) {
          store.flagSource(p.key,arg.connected?'saved':null)
        } else throw new Error('먼저 원본을 열어 주세요.')
        return {...shortcuts(),source:describeSource(p)}
      }
      case 'forget': {
        if (!['url','file'].includes(sources.get(arg)?.kind)) throw new Error('이 항목은 목록에서 지울 수 없어요.')
        store.forget(arg)
        sources.delete(arg)
        return
      }
      case 'project': {
        const p=sources.get(typeof arg==='string'?arg:arg.key)
        const owner=destination(arg.track)
        if (!p) throw new Error('원본을 다시 연결해 주세요. 저장한 시안은 계속 볼 수 있어요.')
        current=await loadSource(p)
        if (p.kind==='demo' && store.language()==='en') {
          current.href+='?lang=en'
          current.source.title='Travel journal'
          current.source.location='Built-in example'
        }
        current.waitHidden=p.waitHidden
        return {key:p.key,builtAt:current.builtAt,buildError:current.buildError,href:current.href,source:current.source,
          projectTitle:owner.workspaceFor(current.source),external:owner!==store}
      }
      case 'ready': {
        await waitForApp(page,current)
        if (['url','file'].includes(current.source.kind)) store.remember(current.source)
        return
      }
      case 'back': {
        const target=await liveFrame(page,current)
        return target.evaluate(async()=>{
          // Only walk the active frame's same-origin history. A game may
          // implement its own navigation without browser history at all.
          if (!window.navigation?.canGoBack) return false
          const prev=navigation.entries()[navigation.currentEntry.index-1]
          if (!prev?.url || new URL(prev.url).origin!==location.origin) return false
          const move=navigation.back()
          move.finished.catch(()=>{})
          return Promise.race([move.committed.then(()=>true,()=>false),new Promise(r=>setTimeout(()=>r(false),1800))])
        }).catch(err=>{
          if (err.message.includes('Execution context was destroyed')) return true
          throw err
        })
      }
      case 'capture': {
        const target=await liveFrame(page,current)
        const snapshot=await target.evaluate(captureDocument)
        if (typeof snapshot?.html!=='string' || snapshot.html.length>40_000_000) {
          throw new Error('편집할 장면이 너무 커요. 화면 크기나 이미지 용량을 줄여 주세요.')
        }
        return {...snapshot,builtAt:current.builtAt,source:current.source}
      }
      case 'save': {
        if (!sources.has(arg.project) && !arg.id && current?.source.key!==arg.project) {
          throw new Error('지원하지 않는 프로젝트예요.')
        }
        const preset=arg.track?.projectKey && sources.get(arg.track.projectKey)
        if (arg.track) arg.track.preset=preset?.kind==='vite'?preset.title:undefined
        const owner=arg.id===undefined?destination(arg.track):scene(arg.id)
        return editingState(owner,owner.save(arg))
      }
      case 'library': return store.editorIndex(arg.knownRevision)
      case 'resume': return store.currentId()??null
      case 'workspaces': return {
        titles:Object.fromEntries([...sources].map(([key,p])=>[key,store.workspaceFor(describeSource(p))]))
      }
      case 'workspaceFor': return store.workspaceFor(parseSource(arg))
      case 'nameScreen': return scene(arg.id).nameScreen(arg.id,arg.name)
      case 'nameProject': return scene(arg.id,arg.projectKey).nameProject(arg.projectKey,arg.name)
      case 'remove': return scene(arg.id,arg.projectKey).remove(arg)
      case 'load': {
        const owner=scene(arg)
        return editingState(owner,owner.get(arg))
      }
      case 'focus': return scene(arg).focus(arg)
      case 'discussion': return related(arg.id).currentDiscussion()
      case 'retention': return related(arg.id).retention()
      case 'planCleanup': return related(arg.id).planCleanup(arg)
      case 'applyCleanup': return related(arg.id).applyCleanup(arg)
      case 'keep': return scene(arg.id).keep(arg.id,arg.version,arg.enabled)
      case 'language': return store.setLanguage(arg)
      case 'publish': return scene(arg.id).publish(arg.id,arg.revision,arg.title)
      case 'pin': return scene(arg.id).repin(arg.id,arg.version)
      case 'unpin': return scene(arg.id).unpin(arg.id,arg.version)
      case 'rename': return scene(arg.id).rename(arg.id,arg.version,arg.title)
      case 'restore': return scene(arg.id).restore(arg.id,arg.version,arg.revision)
      case 'prepare': return prepare(arg)
      case 'notes': {
        const {record,bounds}=scene(arg.id).details(arg.id,arg.version,true)
        return {...record,edits:record.edits.map((entry,i)=>({...entry,final:bounds?.[i],visible:bounds?.[i]?.visible!==false}))}
      }
      case 'thumbnail': {
        const image=scene(arg.id).picture(arg.id,arg.version,'draft',8_000_000)
        return image?.png?'data:image/png;base64,'+Buffer.from(image.png).toString('base64'):null
      }
      case 'preview': {
        await prepare(arg)
        const image=scene(arg.id).picture(arg.id,arg.version,arg.view)
        if (!image?.png) throw new Error('이미지를 열지 못했어요. 다시 시도해 주세요.')
        return 'data:image/png;base64,'+Buffer.from(image.png).toString('base64')
      }
      case 'compare': {
        const owner=scene(arg.id)
        const read=(id,n)=>owner.review(id,n,{allowBackup:true,withSnapshot:false})
        return compareChanges(read(arg.fromId??arg.id,arg.from),read(arg.id,arg.to))
      }
      default: throw new Error('잘못된 요청입니다.')
    }
  }
  return {getSource:()=>current,invoke}
}

export async function bindEditor(context,page,options) {
  const {getSource,invoke}=editorSession(page,options)
  await intercept(context,getSource)
  await page.exposeBinding('sian', async ({frame},method,arg)=>{
    if (frame!==page.mainFrame() || frame.url()!==editor) throw new Error('검토 창에서만 사용할 수 있어요.')
    return invoke(method,arg)
  })
  page.on('popup', popup=>popup.close().catch(()=>{}))
  await page.goto(editor)
}

export async function offerSceneFile(page,path) {
  if (page.url()!==editor || !await page.evaluate(async()=>{
    if (document.querySelector('dialog[open]:not(#sourceDialog):not(#comparison)') || !document.getElementById('loading').hidden) return false
    if (!document.getElementById('sourceDialog').open) await window.showHome()
    return document.getElementById('sourceDialog').open
  })) throw new Error('현재 작업을 마치고 장면 파일을 다시 여세요.')
  // Follow exactly the same decoding, confirmation and cancellation path
  // as a file chosen in the home dialog. Never create a draft on launch.
  if (page.importFile) return page.importFile(path)
  await page.locator('#sourceDialog[open] #filePicker').setInputFiles(path,{timeout:5000})
}

export async function openWindow(options) {
  if (process.platform==='win32' && !options.edge) {
    const {openDesktop}=await import('./desktop.mjs')
    return openDesktop(options,editor)
  }
  const context = await chromium().launchPersistentContext('',{
    ...edgeOptions(), headless:false, viewport:null, serviceWorkers:'block',
    locale:'ko-KR', acceptDownloads:false,
    args:['--app=about:blank','--window-size=1520,990','--no-first-run','--disable-session-crashed-bubble'],
    ignoreDefaultArgs:['about:blank','--enable-automation']
  })
  try {
    const page = context.pages()[0] || await context.waitForEvent('page',{timeout:10000})
    await bindEditor(context,page,options)
    await page.waitForFunction(()=>document.querySelector('#loading')?.hidden || document.querySelector('dialog[open]'),undefined,{timeout:45000})
    return {context,page}
  } catch (err) {
    await context.close().catch(()=>{})
    throw err
  }
}

export async function renderReview(record, capture) {
  const browser = await chromium().launch(captureOptions(record.snapshot))
  try {
    const context = await browser.newContext({
      viewport:{width:record.width,height:record.height}, deviceScaleFactor:1, serviceWorkers:'block', locale:'ko-KR'
    })
    await intercept(context)
    const page = await context.newPage()
    await page.goto(origin + prefix + 'export.html')
    await page.evaluate(data => window.showReview(data),record)
    const png = () => page.screenshot({type:'png',timeout:12000})
    await capture('original',await png())
    const actual = await page.evaluate(()=>window.editReview())
    await capture('draft',await png())
    await page.evaluate(()=>window.markReview())
    await capture('marked',await png())
    return actual
  } finally { await browser.close() }
}
