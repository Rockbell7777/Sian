#!/usr/bin/env node
import {basename} from 'node:path'
import {capabilities,guide,openLabels,knownProject} from './lib/guide.mjs'
import {inspect,formatResult} from './lib/inspect.mjs'
import { mkdir } from 'node:fs/promises'
import {existsSync} from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createConnection, createServer } from 'node:net'
import { parseArgs } from 'node:util'
import { once } from 'node:events'
import { projects } from './lib/projects.mjs'
import { parseSource,sceneFile } from './lib/sources.mjs'
import { runtime,connection,version,brand } from './lib/runtime.mjs'
import { openWindow, offerSceneFile, renderReview, launchWithReply } from './lib/browser.mjs'
import { storage, sessionKey } from './lib/store.mjs'
import {comparisonInput} from './lib/candidates.mjs'

let opts,verb,project,session,dataDir,track,comparison
function argumentsFor(args) {
  if(args.length===1 && ['--version','-v'].includes(args[0])) args=['version']
  return parseArgs({args,allowPositionals:true,options:{
  guide:{type:'boolean'},capabilities:{type:'boolean'},'new-project':{type:'string'},screen:{type:'string'},
  name:{type:'string'},label:{type:'string',multiple:true},original:{type:'string'},'original-id':{type:'string'},
  group:{type:'string'},size:{type:'string'},
  edge:{type:'boolean'},session:{type:'string'}, id:{type:'string'}, json:{type:'boolean'},
  version:{type:'string'},from:{type:'string'},draft:{type:'boolean'},
  project:{type:'string'},'project-version':{type:'string'},'from-project-version':{type:'string'},
    format:{type:'string'},'data-dir':{type:'string'},help:{type:'boolean',short:'h'}
  }})
}
const name = key=>projects().find(p=>p.key===key)?.title || key
const entry=process.env.SIAN_EXE?'.\\'+basename(process.env.SIAN_EXE):'node review.mjs'
const usage = `${brand.name} ${version} · ${brand.tagline}
  node review.mjs open [demo|주소|HTML·.sian 경로]  편집창 열기 또는 기존 창 활성화
  node review.mjs open <경로> --screen "장면 이름" [--project 키 | --new-project 이름] --json
  node review.mjs compare A.html B.html C.html [--original 원본.html | --original-id 번호] [--name 묶음] [--size 1280x800] --json
  node review.mjs compare --group 묶음ID [추가후보.html] --json    비교 묶음 열기 또는 추가
  node review.mjs --guide                     AI와 시작하기 / Local agent instructions
  node review.mjs --capabilities              지원 입력과 명령 예시 (JSON)
  node review.mjs sources [--id 번호]          열 수 있는 화면 또는 저장 당시의 원본 위치
  node review.mjs list                        현재 세션의 시안 목록
  node review.mjs history [--id 번호]         버전과 이전 버전, 현재 토론 대상(*)
  node review.mjs history --project 키         한 프로젝트의 모든 화면과 버전
  node review.mjs read --project 키 --project-version V   보관함의 v번호로 조회
  node review.mjs diff --project 키 --project-version V --from-project-version X
  node review.mjs read [--id N --version V]   지정 또는 현재 토론 버전과 비교 이미지
  node review.mjs diff [--id N --version V --from X]  두 버전의 변경 비교
  node review.mjs info [--id 번호]            이미지 없이 토론 버전의 메모와 수치 읽기
  node review.mjs mcp                         선택한 토론 버전만 제공하는 stdio 서버
  node review.mjs connect [--format codex|json|stdio]   이 세션의 연결 설정 출력
  node review.mjs version                     버전 확인
  초안은 read, info에 --draft를 붙여 별도로 조회합니다.

공통  --session 이름  (기본 web)    --json  (기계 판독용 출력)
별도 보관함  --data-dir 폴더  (MCP는 SIAN_DATA_DIR 환경 변수 사용)`
  .replaceAll('node review.mjs',()=>entry)

async function focusOrListen(onFocus) {
  const root=process.platform==='win32'?dataDir.toLowerCase():dataDir
  const id = createHash('sha256').update(root+'|'+session).digest('hex').slice(0,20)
  const endpoint = process.platform === 'win32' ? '\\\\.\\pipe\\sian-'+id : join(dataDir,'window-'+id+'.sock')
  const server = createServer(socket=>{
    socket.setTimeout(4000,()=>socket.destroy())
    socket.on('error',()=>{})
    let request='',handled=false
    socket.setEncoding('utf8')
    socket.on('data',chunk=>{
      if (handled) return
      request+=chunk
      if (request.length>65536) return socket.destroy()
      if (!request.includes('\n')) return
      handled=true
      socket.setTimeout(50000)
      let p=request.split('\n')[0].trim(),labels,batch
      const structured=p.startsWith('{')
      try {
        if (structured) {
          const value=JSON.parse(p)
          if (typeof value.input!=='string') throw Error()
          p=value.input
          if (value.comparison) {
            if (p || value.track) throw Error()
            batch=comparisonInput(value.comparison)
            socket.setTimeout(420000)
          }
          labels=openLabels(p,value.track)
        }
        if (p && !projects().some(row=>row.key===p) && !sceneFile(p)) parseSource(p)
      } catch {return socket.end('invalid')}
      onFocus(p,labels,structured,batch).then(info=>socket.end(structured?JSON.stringify({ok:true,...info}):'ok'),err=>socket.end(batch?JSON.stringify({error:err.message}):'busy'))
    })
  })
  server.listen(endpoint)
  try {await once(server,'listening');return server}
  catch(err) {if(err.code!=='EADDRINUSE')throw err}
  const client = createConnection(endpoint)
  client.setTimeout(comparison?425000:52000,()=>client.destroy(new Error('열린 창이 응답하지 않아요.')))
  await once(client,'connect')
  const structured=comparison || track || opts.values.json || (!project && opts.values.session)
  client.write((structured?JSON.stringify({input:project||'',track,comparison}):project||'')+'\n')
  let reply=''
  for await (const chunk of client) reply+=chunk.toString()
  const info=reply.startsWith('{')?JSON.parse(reply):null
  if (info?.error) throw Error(info.error)
  if (!info?.ok && reply!=='ok') throw new Error('기존 창에서 열린 대화상자나 진행 중인 작업을 확인해 주세요.')
  opened('focused',info)
  return null
}

function opened(status,info) {
  if (opts.values.json) process.send?.({ok:true,status,session,...info})
  else console.log(status==='focused'?'기존 시안 창을 활성화했어요.':'시안 창을 열었습니다. 세션 '+session)
}
async function open() {
  if (verb==='compare') {
    const v=opts.values
    comparison=comparisonInput({files:opts.positionals.slice(1),name:v.name,labels:v.label,original:v.original,
      originalId:v['original-id'],size:v.size,group:v.group,project:v.project,newTitle:v['new-project']})
    project=undefined
  } else track=openLabels(project,{newTitle:opts.values['new-project'],projectKey:opts.values.project,screen:opts.values.screen})
  const scene=sceneFile(project)
  if (project && !projects().some(p=>p.key===project)) project=scene||parseSource(project).location
  await mkdir(dataDir,{recursive:true})
  let active, store
  const ready=Promise.withResolvers()
  const state=async()=>({...await active.page.evaluate(()=>window.sianWindow()),windowPid:active.page.pid})
  const showBatch=batch=>active.page.openComparison?active.page.openComparison(batch):active.page.evaluate(value=>window.openComparison(value),batch)
  const pipe=await focusOrListen(async (key,labels,structured,batch)=>{
    if (!await ready.promise) throw new Error('창을 열 수 없어요.')
    await active.page.bringToFront()
    if (batch) return {...await showBatch(batch),windowPid:active.page.pid}
    if (sceneFile(key)) await offerSceneFile(active.page,key)
    else if (key) await active.page.evaluate(({key,track})=>window.showProject(key,track),{key,track:knownProject(store,labels)})
    else if (structured) await active.page.evaluate(()=>window.resumeProject())
    return state()
  })
  if (!pipe) return
  try {
    store=storage(dataDir,session)
    active=await openWindow({store,session,track:knownProject(store,track),edge:opts.values.edge,startProject:scene?undefined:project,
      comparing:!!comparison,showHome:!project && !opts.values.session && !opts.values.json})
    if (scene) await offerSceneFile(active.page,scene)
    const result=comparison?{...await showBatch(comparison),windowPid:active.page.pid}:opts.values.json?await state():null
    if (result && project && !scene && result.mode==='home') {
      const message=await active.page.evaluate(()=>document.getElementById('sourceError').textContent)
      throw new Error(message || '원본을 열 수 없어요.')
    }
    ready.resolve(true)
    const close = ()=>active.context.close().catch(()=>{})
    process.once('SIGINT',close)
    process.once('SIGTERM',close)
    opened('opened',result)
    await Promise.race([once(active.page,'close'),once(active.context,'close')])
  } finally {
    ready.resolve(false)
    pipe.close()
    await active?.context.close().catch(()=>{})
    store?.close()
  }
}

try {
  opts=argumentsFor(process.argv.slice(2))
  ;[verb='open',project] = opts.positionals
  if (opts.positionals.length===1 && /\.(?:html?|sian)$/i.test(verb)) {project=verb;verb='open'}
  session=sessionKey(opts.values.session??'web')
  dataDir=runtime({...process.env,SIAN_DATA_DIR:opts.values['data-dir']??process.env.SIAN_DATA_DIR}).dataDir
  if(verb!=='compare' && opts.positionals.length>(verb==='open'?2:1)) throw new Error('불필요한 인수가 있어요. --help로 명령을 확인하세요.')
  if(verb!=='compare' && ['name','label','original','original-id','size','group'].some(k=>k in opts.values)) throw Error('비교 옵션은 compare 명령에서만 쓸 수 있어요.')
  if(verb==='compare' && Object.keys(opts.values).some(k=>!['name','label','original','original-id','size','group','session','json','edge','project','new-project','data-dir','help'].includes(k))) throw Error('compare 옵션을 확인하세요.')
  if(verb!=='connect' && opts.values.format) throw new Error('--format은 connect에서만 사용할 수 있어요.')
  if(opts.values.capabilities || verb==='capabilities' || (opts.values.help || verb==='help' || opts.values.guide || verb==='guide') && opts.values.json)
    console.log(JSON.stringify(capabilities(session),null,2))
  else if(opts.values.guide || verb==='guide') {
    const info=connection(session,{...runtime(),dataDir})
    console.log(guide(session,info.powerShell,info.profile))
  }
  else if(opts.values.help || verb==='help') console.log(usage)
  else if(verb==='sources') {
    const {availableSources,describeSource}=await import('./lib/sources.mjs')
    const db=existsSync(join(dataDir,'review.sqlite')) ? storage(dataDir,session,{readOnly:true}) : null
    try {
      const list=availableSources(db,projects())
      let items
      if (opts.values.id!==undefined) {
        const id=Number(opts.values.id)
        if (!/^[1-9]\d*$/.test(opts.values.id) || !Number.isSafeInteger(id)) throw new Error('시안 번호가 올바르지 않아요.')
        const [row]=db?.list(id,{withSources:true})??[]
        if (!row || row.id!==id) throw new Error('이 세션에 해당 시안이 없어요.')
        const src=row.source || db.get(id)?.snapshot?.source
        if (!src) throw new Error('이전 시안에 원본 위치 기록이 없어요. sources에서 현재 열 수 있는 화면을 확인하세요.')
        const current=list.get(row.project)
        items=[{id,session,...describeSource(src),registered:!!current && describeSource(current).location===src.location}]
      } else items=[...list.values()].map(describeSource)
      console.log(opts.values.json ? JSON.stringify(items,null,2) : items.map(p=>p.title+' · '+p.kind+' · '+p.location).join('\n'))
    } finally {db?.close()}
  }
  else if(verb==='version') console.log(opts.values.json ? JSON.stringify({version}) : version)
  else if(verb==='mcp') {
    if(Object.keys(opts.values).some(k=>k!=='session')) throw new Error('mcp에는 --session만 쓸 수 있어요.')
    const {startMcp}=await import('./lib/mcp.mjs')
    startMcp({session,dataDir})
  }
  else if(verb==='connect') {
    const {json,codex,entry}=connection(session,{...runtime(),dataDir})
    const format=opts.values.format??'json'
    if(!['json','codex','stdio'].includes(format)) throw new Error('연결 설정 형식은 json, codex, stdio 중에서 선택하세요.')
    console.log(format==='codex'?codex:format==='stdio'?JSON.stringify(entry,null,2):json)
  }
  else if(verb==='open' || verb==='compare') {
    if (opts.values.json && !process.send) console.log(JSON.stringify(await launchWithReply(process.argv.slice(2))))
    else await open()
  }
  else if(['list','history','read','info','diff'].includes(verb)) {
    const result=await inspect({verb,options:opts.values,session,dataDir,render:renderReview})
    console.log(opts.values.json ? JSON.stringify(result,null,2) : formatResult(verb,result,name))
  }
  else throw new Error(usage)
} catch(err) {
  if (opts?.values.json && process.connected) process.send({error:err.message})
  else console.error(err.message)
  process.exitCode=1
}
