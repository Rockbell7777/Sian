import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {openWindow,offerSceneFile} from '../lib/browser.mjs'
import {storage} from '../lib/store.mjs'
import {home} from '../lib/runtime.mjs'
import {checkIcon} from './window-icons.mjs'
import {windowIcon} from '../tools/webview.mjs'
import {prototype} from './candidate-fixture.mjs'

assert.equal(process.platform,'win32')
const run=new Date().toISOString().replace(/[-:.]/g,'')+'-desktop'
const dir=join(home,'.temp','visual-review',run)
if (existsSync(join(home,'.git'))) execFileSync('git',['check-ignore','-q','--',join(dir,'check.png')],{cwd:home})
mkdirSync(dir,{recursive:true})
const report={run,steps:[],captures:[],errors:[],closed:false}
const step=title=>{report.steps.push(title);console.log('OK',title)}
const session='desktop'
const store=storage(join(dir,'data'),session)
function requestClose(pid) {
  const status=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
    "$p=Get-Process -Id $env:SIAN_VERIFY_WINDOW -ErrorAction Stop",
    "if ($p.Name -ne 'SianView' -or !$p.Path.StartsWith($env:SIAN_VERIFY_ROOT) -or !$p.CloseMainWindow()) {exit 1}"
  ].join('\n')],{env:{...process.env,SIAN_VERIFY_WINDOW:String(pid),SIAN_VERIFY_ROOT:join(home,'.temp','view-')},windowsHide:true,timeout:6000})
  assert.equal(status.status,0,status.stderr?.toString())
}
console.log(dir)
let app
async function capture(name) {
  const png=Buffer.from(await app.page.test('testCapture'),'base64')
  assert.equal(png.toString('ascii',1,4),'PNG')
  const viewport={width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
  writeFileSync(join(dir,name+'.png'),png)
  report.captures.push({name,viewport,bytes:png.length})
}
try {
  store.setKey({id:'up',binding:'Alt+ArrowLeft'})
  store.setKey({id:'down',binding:'Alt+ArrowRight'})
  app=await openWindow({store,session,verifyDesktop:true,catalog:[]})
  const {page}=app
  checkIcon(page.pid,windowIcon)
  step('both source window icons match the shared Sian logo')
  const wait=async(fn)=>{
    for(let i=0;i<125;i++) {
      if(await page.evaluate(fn))return
      await delay(100)
    }
    throw Error('Timeout: '+fn.toString())
  }
  const center=selector=>page.evaluate(sel=>{
    const f=document.querySelector('#copy'),el=f.contentDocument.querySelector(sel)
    const r=el.getBoundingClientRect(),p=f.getBoundingClientRect(),s=p.width/f.clientWidth
    return {x:p.x+(r.x+r.width/2)*s,y:p.y+(r.y+r.height/2)*s}
  },selector)
  const press=async(code,key,n,modifiers)=>{
    for(const type of ['rawKeyDown','keyUp']) await page.test('testKey',{type,code,key,modifiers,windowsVirtualKeyCode:n})
  }
  const click=async p=>{
    for(const type of ['mousePressed','mouseReleased']) await page.test('testMouse',{type,...p,button:'left',clickCount:1})
  }
  await wait(()=>document.getElementById('quickStart').open)
  await capture('01-desktop')
  const source=join(dir,'내 여행.html')
  const html='<!doctype html><meta charset=utf-8><title>여행 계획</title><style>body{margin:0;background:#f2f5fa;font:18px Segoe UI,sans-serif;padding:56px;color:#21324e}main{padding:40px;border-radius:18px;background:white}h1{margin:0 0 20px}section{padding:24px;background:#e4f5f0}button{padding:15px 24px;border-radius:10px;background:#116d5d;color:white;font:inherit;border:0}</style><main><h1>여행 계획</h1><section aria-label="일정 관리"><button id="add">일정 추가</button></section></main>'
  writeFileSync(source,html)
  await page.evaluate(p=>window.showProject(p,{newTitle:'우리 여행',screen:'여행 계획'}),source)
  const level=()=>page.evaluate(()=>document.getElementById('level').textContent)
  await click(await center('#add'))
  await wait(()=>document.getElementById('selectedName').textContent==='일정 추가')
  const last=await level()
  await press('ArrowLeft','ArrowLeft',37,1)
  assert.notEqual(await level(),last)
  await press('ArrowRight','ArrowRight',39,1)
  assert.equal(await level(),last)
  await press('KeyD','d',68,2)
  await wait(()=>document.getElementById('level').textContent==='복제본')
  for(let i=0;i<13;i++) await press('ArrowRight','ArrowRight',39,8)
  await page.evaluate(()=>window.flushSian())
  assert.equal(store.get().edits[0].dx,150)
  await capture('02-desktop')
  await press('KeyC','c',67,2)
  await press('KeyV','v',86,2)
  await wait(()=>document.querySelectorAll('#entries .entry').length===2)
  await page.evaluate(()=>window.flushSian())
  const [one,two]=store.get().edits
  assert.equal(one.copyOf,two.copyOf)
  assert.notEqual(one.id,two.id)
  await press('KeyZ','z',90,2)
  await wait(()=>document.querySelectorAll('#entries .entry').length===1)
  await page.evaluate(()=>window.flushSian())
  assert.deepEqual(store.get().edits,[one])
  step('WebView2 pointer, Alt left/right selection, Ctrl+D, Ctrl+C/V and undo through Chromium input')
  await page.evaluate(()=>document.getElementById('share').click())
  await wait(()=>document.getElementById('dialog').open)
  assert.ok(store.currentDiscussion()?.ready)
  await capture('03-desktop')
  await page.evaluate(()=>document.getElementById('confirm').click())
  const scene=join(dir,'여행.sian')
  writeFileSync(scene,'SIAN-SCENE/1\n'+JSON.stringify({origin:'http://localhost:4321',width:960,height:640,
    snapshot:{html:'<!doctype html><html><head></head><body data-sian="1">local</body></html>',screen:'장면',scroll:[],scrollX:0,scrollY:0,dialogs:[]}}))
  await offerSceneFile(page,scene)
  await wait(()=>document.title.includes('장면 가져오기'))
  await page.evaluate(()=>document.getElementById('cancel').click())
  await wait(()=>document.getElementById('sourceDialog').open && !document.getElementById('dialog').open)
  const pin=store.currentDiscussion()
  const other=storage(store.dataDir,'trip-map')
  try {
    const ref=other.save({...store.get(),id:undefined,edits:[],track:{newTitle:'우리 여행',screen:'제주 지도와 일정'}})
    await page.evaluate(()=>{document.getElementById('closeSource').click();return window.showHome()})
    await wait(()=>document.querySelectorAll('.projectCard').length===2)
    await capture('04-home')
    const openScene=async(selector,id)=>{
      const position=await page.evaluate(({selector,id})=>{
        const button=document.querySelector(selector+'[data-id="'+id+'"]')
        const details=button.closest('details')
        if (details) details.open=true
        button.scrollIntoView({block:'center'})
        const r=button.getBoundingClientRect()
        return {x:r.left+r.width/2,y:r.top+r.height/2}
      },{selector,id})
      await click(position)
      await wait(()=>!document.querySelector('dialog[open]') && document.getElementById('loading').hidden)
    }
    await openScene('.resumeScene',ref.id)
    assert.equal(await page.evaluate(()=>document.getElementById('projectOrigin').textContent),'우리 여행')
    assert.equal(await page.evaluate(()=>window.sianWindow().id),undefined)
    await capture('05-continued')
    await click(await center('#add'))
    await press('ArrowRight','ArrowRight',39,0)
    await page.evaluate(()=>window.flushSian())
    assert.equal(other.get(ref.id).edits[0].dx,1)
    assert.deepEqual(store.get().edits,[one])
    assert.ok(!other.currentDiscussion())
    await page.evaluate(()=>document.getElementById('library').click())
    await wait(()=>document.querySelectorAll('.draftRow').length===2)
    await capture('06-library')
    await openScene('.draftRow',pin.id)
    assert.equal(await page.evaluate(()=>window.sianWindow().id),pin.id)
    assert.deepEqual(store.currentDiscussion(),pin)
    assert.equal(other.list().length,1)
    assert.deepEqual(other.history(),[])
    step('same WebView2 window opens the exact AI draft, saves an edit and returns to the original review')
  } finally {other.close()}
  assert.equal(store.list().length,1)
  step('real WebView2 render and confirmed import path, cancel retains the original scene')
  const options=['현재','정보 중심','아이템 중심','조작 중심'].map((title,i)=>{
    const path=join(dir,title+'.html')
    writeFileSync(path,prototype(i))
    return path
  })
  await page.evaluate(()=>window.showHome())
  await page.test('import',options)
  await wait(()=>document.querySelector('#dialog[open] .boardSetup')!==null)
  await page.evaluate(()=>{
    const select=document.getElementById('chooseOriginal')
    select.value='0'
    select.dispatchEvent(new Event('change'))
    document.querySelector('.boardSetup input').value='가방 디자인 탐색'
    document.getElementById('confirm').click()
  })
  await wait(()=>document.querySelectorAll('#gallery [data-ready]').length===4)
  const group=store.activeComparison()
  const imported=store.comparison(group)
  assert.deepEqual(imported.items.map(row=>row.screen),['원본','정보 중심','아이템 중심','조작 중심'])
  await page.evaluate(()=>{
    const tiles=document.querySelectorAll('.tileTarget')
    tiles[1].click()
    document.getElementById('includeReference').click()
    tiles[2].click()
    document.getElementById('setBase').click()
    const field=document.getElementById('candidateNote')
    field.value='큰 아이템 그림을 유지하고 정렬 메뉴는 A안처럼 바꿔 주세요.'
    field.dispatchEvent(new Event('input',{bubbles:true}))
    return window.flushSian()
  })
  assert.equal(store.comparison(group).items[2].role,'base')
  assert.deepEqual(store.currentDiscussion(),pin)
  await capture('07-board')
  await press('ArrowRight','ArrowRight',39,0)
  await wait(()=>document.querySelector('.optionTile.active strong').textContent==='조작 중심')
  await page.evaluate(()=>document.getElementById('editCandidate').click())
  await wait(()=>!document.querySelector('dialog[open]') && document.getElementById('loading').hidden && !!document.querySelector('#copy').contentDocument?.getElementById('use'))
  await click(await center('#use'))
  await page.evaluate(()=>{
    document.getElementById('appearance').open=true
    for(const [id,value] of [['elementText','바로 사용'],['backgroundColor','#76e5c0'],['color','#152838']]) {
      const field=document.getElementById(id)
      field.value=value
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    return window.flushSian()
  })
  assert.equal(store.get(imported.items[3].id).edits[0].appearance.text[0].value,'바로 사용')
  await capture('08-style')
  await page.evaluate(()=>document.getElementById('openBoard').click())
  await wait(()=>document.querySelectorAll('#gallery [data-ready]').length===4)
  await page.evaluate(()=>document.getElementById('leaveBoard').click())
  await wait(()=>!document.querySelector('dialog[open]') && !document.getElementById('comparison').inert)
  step('WebView2 multi-file chooser, four independent previews, keyboard navigation, text and color editing, saved list')
  const closed=once(page,'close')
  await page.evaluate(()=>{
    const field=document.getElementById('note')
    field.focus()
    field.value='창을 닫아도 이 문장은 남아야 해요.'
    field.dispatchEvent(new Event('input',{bubbles:true}))
  })
  requestClose(page.pid)
  assert.ok(await Promise.race([closed.then(()=>true),delay(8000,false,{ref:false})]))
  assert.equal(store.get().edits[0].note,'창을 닫아도 이 문장은 남아야 해요.')
  step('closing the specific test window saves the in-progress memo')
} catch(err) {
  if(app) await capture('failure').catch(()=>{})
  report.errors.push(err.message)
  throw err
} finally {
  await app?.context.close()
  report.closed=true
  store.close()
  writeFileSync(join(dir,'capture.json'),JSON.stringify(report,null,2))
}
