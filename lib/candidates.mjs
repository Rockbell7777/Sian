import {basename} from 'node:path'
import {comparisonName,maxCandidates} from './comparisons.mjs'
import {parseSource,loadSource} from './sources.mjs'
import {chromium,captureOptions} from './projects.mjs'
import {captureDocument} from '../web/freeze.mjs'

// Resolve paths in the caller's cwd. Re-validate the same small request shape
// on receipt in an existing window. No HTML or actions travel over the pipe.
export function comparisonInput({files=[],labels=[],name,original,originalId,project,newTitle,group,size}) {
  if (!Array.isArray(files) || !Array.isArray(labels) || files.length>maxCandidates ||
      (labels.length && labels.length!==files.length)) throw Error('파일마다 이름을 하나씩 지정하세요.')
  if (group!==undefined && (typeof group!=='string' || !/^[0-9a-f-]{36}$/.test(group) ||
      [original,originalId,name,newTitle,project,size].some(v=>v!==undefined))) throw Error('기존 묶음에는 후보 파일만 추가할 수 있어요.')
  if (project!==undefined && newTitle!==undefined) throw Error('--project와 --new-project 중 하나만 지정하세요.')
  if (originalId!==undefined && (original!==undefined || !/^[1-9]\d*$/.test(String(originalId)) ||
      !Number.isSafeInteger(Number(originalId)) || size!==undefined)) throw Error('기존 원본 장면의 번호를 확인해 주세요.')
  const count=files.length+Number(original!==undefined || originalId!==undefined)
  if (count>maxCandidates || (!group && count<2)) throw Error('한 묶음에 화면을 2~12개 넣어 주세요.')
  if (size!==undefined) {
    if (typeof size!=='string' || !/^\d{3,4}x\d{3,4}$/.test(size) ||
        !size.split('x').every(n=>Number(n)>=120 && Number(n)<=4096)) throw Error('화면 크기는 1280x800처럼 입력하세요. 한 변은 120~4096px입니다.')
  }
  const label=v=>v===undefined?undefined:comparisonName(v)
  return {group,files:files.map(file=>parseSource(file).location),labels:labels.map(comparisonName),
    name:label(name),original:original===undefined?undefined:parseSource(original).location,
    originalId:originalId===undefined?undefined:Number(originalId),project:label(project),newTitle:label(newTitle),size}
}

function screenName(source,index,english) {
  const path=source.kind==='file'?source.title:basename(new URL(source.location).pathname)
  const name=path.replace(/\.html?$/i,'').trim().slice(0,80)
  return name || (english?'Option ':'후보 ')+(index+1)
}

// Use the same intercepted frame as a normal open. Keep cookies, local
// storage, scripts and assets isolated across candidates, even on one origin.
export async function importComparison(owner,input,{intercept,waitForApp,editor}) {
  const request=comparisonInput(input)
  const {files,name,labels,original,originalId,group,project,newTitle,size}=request
  const prior=group && owner.comparison(group)
  const proposal=input.asResult && prior?owner.currentDiscussion():null
  if (input.asResult && (!proposal || proposal.comparison?.id!==group || files.length!==1)) throw Error('먼저 이 묶음에서 토론 준비를 눌러 주세요.')
  if (input.asResult && input.prepared && (input.prepared.id!==proposal.id || input.prepared.version!==proposal.version)) {
    throw Error('토론 대상이 바뀌었어요. 묶음을 다시 열어 주세요.')
  }
  if (prior && !files.length) return owner.focusComparison(group)
  if (prior && prior.items.length+files.length>maxCandidates) throw Error('한 묶음에 화면을 2~12개 넣어 주세요.')
  if (project && !owner.workspaces().some(row=>row.key===project)) throw Error('이 세션에서 선택한 프로젝트를 찾지 못했어요.')
  const active=prior?.items[0] || (originalId && owner.list(originalId)[0])
  if (originalId && !active) throw Error('기존 원본 장면의 번호를 확인해 주세요.')
  const [w,h]=(size||'1280x800').split('x').map(Number)
  const {width,height}=active||{width:w,height:h}
  const inputs=files.map((path,i)=>({path,label:labels[i]}))
  if (original) inputs.unshift({path:original,original:true})
  const english=owner.language()==='en'
  const browser=await chromium().launch(captureOptions())
  const candidates=[]
  let bytes=0
  try {
    for (const [i,item] of inputs.entries()) {
      const source=parseSource(item.path)
      const current=await loadSource(source)
      const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',locale:english?'en-US':'ko-KR',acceptDownloads:false})
      try {
        await intercept(context,()=>current)
        const page=await context.newPage()
        page.on('popup',p=>p.close().catch(()=>{}))
        await page.goto(new URL('export.html',editor).href,{timeout:10000})
        await page.evaluate(href=>{
          const frame=document.querySelector('iframe')
          frame.id='live'
          frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms')
          frame.referrerPolicy='no-referrer'
          frame.src=href
        },current.href)
        const frame=await (await page.locator('#live').elementHandle()).contentFrame()
        await frame.waitForURL(url=>url.origin===current.origin,{timeout:17000})
        await waitForApp(page,current)
        const snapshot=await frame.evaluate(captureDocument)
        if (!snapshot?.html || snapshot.html.length>40_000_000 || (bytes+=Buffer.byteLength(JSON.stringify(snapshot)))>100_000_000) {
          throw Error('비교할 장면이 너무 커요. 이미지나 후보 수를 줄여 주세요.')
        }
        candidates.push({project:source.key,width,height,snapshot:{...snapshot,source:current.source},
          screen:item.label||screenName(source,i,english),original:item.original})
      } catch (err) {
        throw Error(source.title+' · '+(current.error||err.message.split('\n')[0]))
      } finally {await context.close()}
    }
  } finally {await browser.close()}
  const resultOf=proposal?{id:proposal.id,version:proposal.version}:undefined
  return owner.addComparison({title:name || (english?'Design comparison':'디자인 비교'),group,revision:prior?.revision,resultOf,
    candidates,originalId,track:{projectKey:project,newTitle}})
}
