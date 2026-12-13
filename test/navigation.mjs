import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {home} from '../lib/runtime.mjs'
import {withBrowser} from './harness.mjs'

await withBrowser('navigation',async({launch,store,step,save,dir,profile,session})=>{
  const paths=[]
  for (const project of ['오전 일정','오후 일정']) {
    const folder=join(dir,project)
    await mkdir(folder)
    const file=join(folder,'index.html')
    await writeFile(file,'<!doctype html><html lang="ko"><meta charset="utf-8"><style>body{margin:40px;height:2000px}button{padding:12px 24px}</style><h1>'+project+'</h1><button>일정 추가</button></html>')
    paths.push(file)
  }
  const cli=(...args)=>JSON.parse(execFileSync(process.execPath,[join(home,'review.mjs'),...args,'--session',session,'--json'],{
    cwd:dir,env:{...process.env,SIAN_DATA_DIR:profile},windowsHide:true,encoding:'utf8',timeout:15000
  }))
  const {page,click,frame,loc,ready,drag,point,saved,share}=await launch()
  const submit=async value=>{
    await loc('sourceInput').fill(value)
    await loc('sourceInput').press('Enter')
  }
  const open=async file=>{
    await submit(file)
    await loc('sourceDialog').waitFor({state:'hidden'})
    await ready()
    assert.ok((await loc('project').getAttribute('title')).startsWith(file))
  }
  const drop=async files=>{
    const cdp=await page.context().newCDPSession(page)
    const field=await loc('sourceInput').boundingBox()
    const payload={x:field.x+15,y:field.y+12,data:{items:[],files,dragOperationsMask:1}}
    try {
      for (const type of ['dragEnter','dragOver','drop']) {
        await cdp.send('Input.dispatchDragEvent',{...payload,type})
        if (type==='dragOver') await page.locator('#sourceDialog.dropping').waitFor()
      }
    } finally {await cdp.detach()}
  }
  await drop(paths)
  await loc('chooseOriginal').waitFor()
  assert.equal(await page.locator('.boardSetup input').count(),3)
  await click('cancel')
  assert.equal(store.list().length,0)
  assert.equal(store.sources().length,0)
  await drop([paths[0]])
  await loc('sourceDialog').waitFor({state:'hidden'})
  await ready()
  assert.ok((await loc('project').getAttribute('title')).startsWith(paths[0]))
  step('one HTML file opens by drop, cancelling a multi-file drop leaves the library unchanged')
  const first=await point('button')
  await drag(first,44,8)
  await loc('note').fill('여기 괜찮을까요?')
  await loc('note').blur()
  const original=await saved()
  const discussion=await share()
  await click('confirm')
  await click('project')
  await submit(join(dir,'missing.html'))
  await loc('sourceError').waitFor()
  assert.match(await loc('sourceError').textContent(),/HTML/)
  assert.equal(await loc('sourceInput').inputValue(),join(dir,'missing.html'))
  assert.equal(await page.locator('.sourceRow').count(),1)
  await click('closeSource')
  assert.equal((await point('button')).left,first.left+44)
  assert.equal(await loc('note').inputValue(),'여기 괜찮을까요?')
  step('missing file leaves the editor intact and offers to correct the path')

  const server=createServer((req,res)=>{
    if (req.url==='/invalid') {res.writeHead(404,{'Content-Type':'text/plain'});return res.end('Not found')}
    if (req.url==='/primary.mjs') {
      res.writeHead(200,{'Content-Type':'text/javascript'})
      return res.end('import {message} from "./parts.mjs"; document.querySelector("main").innerHTML="<button>"+message+"</button>"')
    }
    if (req.url==='/parts.mjs') {res.writeHead(200,{'Content-Type':'text/javascript'});return res.end('export const message="다시 연결"')}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    res.end('<!doctype html><html><body><main id="app"></main><script type="module" src="/primary.mjs"></script></body></html>')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const address='http://127.0.0.1:'+server.address().port
    await click('project')
    await submit(address+'/invalid')
    await loc('sourceError').waitFor({timeout:22000})
    assert.match(await loc('sourceError').textContent(),/404/)
    assert.equal(await loc('sourceInput').inputValue(),address+'/invalid')
    await click('closeSource')
    assert.equal((await point('button')).left,first.left+44)
    assert.equal(await loc('note').inputValue(),'여기 괜찮을까요?')
    assert.deepEqual(store.get().edits,original.edits)
    await click('undo')
    assert.equal((await saved()).edits[0].note,'')
    await click('redo')
    assert.deepEqual((await saved()).edits,original.edits)
    assert.equal(store.currentDiscussion().version,discussion.version)
    step('a rejected server path preserves selection, undo, redo, the saved scene and the discussion')
    await click('project')
    await open(address+'/valid')
    await frame.getByText('다시 연결',{exact:true}).waitFor()
    assert.equal(await frame.locator('script').count(),0)
    step('recovery with a local page composed of multiple ES modules')
  } finally {
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
  await click('project')
  await open(paths[1])
  await drag(await point('button'),10,10)
  const newer=await saved()
  assert.ok(newer.id!==original.id)
  await click('project')
  const recent=page.locator('.sourceRow').filter({hasText:'오전 일정'})
  await recent.locator('button[aria-label$="지우기"]').click()
  await recent.waitFor({state:'detached'})
  await click('closeSource')
  assert.equal(store.sources().length,2)
  const fromCli=cli('sources','--id',String(original.id))
  assert.equal(fromCli[0].location,paths[0])
  assert.equal(fromCli[0].registered,false)
  assert.equal(cli('sources','--id',String(newer.id))[0].registered,true)
  assert.equal(cli('list').find(x=>x.id===original.id).title,'index.html')
  const info=cli('info')
  assert.ok(!JSON.stringify(info).includes('오전 일정'))
  assert.deepEqual(info.source,{kind:'file',title:'index.html'})
  assert.equal(info.changes[0].final.x,first.left+44)
  assert.ok(!JSON.stringify(cli('list')).includes('오전 일정'))
  assert.ok(!cli('sources').some(p=>p.location===paths[0]))
  await click('library')
  const automatic=store.list(undefined,{withSources:true}).filter(r=>r.source?.kind==='url')
  assert.equal(automatic.length,1)
  assert.match(automatic[0].source.location,/\/valid$/)
  assert.equal(automatic[0].count,0)
  assert.equal(automatic[0].versions,0)
  assert.equal(await page.locator('.draftRow').count(),3)
  await loc('archiveSearch').fill('오전 일정')
  assert.equal(await page.locator('.draftRow').count(),1)
  assert.ok((await page.locator('.draftRow').textContent()).includes('index.html'))
  await page.locator('.draftRow .thumbnail img').waitFor()
  assert.ok(await page.locator('.draftRow .thumbnail img').evaluate(img=>img.naturalWidth>0 && img.naturalWidth<=152))
  assert.ok(await page.locator('.showVersions').evaluate(b=>parseFloat(getComputedStyle(b).borderWidth)>0))
  await save('01-search')
  await page.locator('.showVersions').click()
  assert.equal(await loc('archiveTitle').textContent(),'오전 일정 · 버전 기록')
  await click('archiveBack')
  await page.locator('.draftRow').click()
  await ready()
  await frame.getByText('오전 일정',{exact:true}).waitFor()
  assert.equal(await loc('note').inputValue(),'여기 괜찮을까요?')
  assert.ok((await readFile(paths[0],'utf8')).includes('오전 일정'))
  step('same filename, different sources, private local lookup and restored scene after removing a recent item')
  await loc('size').selectOption('390x844')
  await loc('dialog[open]').waitFor()
  assert.ok((await loc('dialogBody').textContent()).includes(paths[0]))
  await click('cancel')
  await page.waitForFunction(()=>document.getElementById('size').value==='1280x800')
  assert.equal(await loc('note').inputValue(),'여기 괜찮을까요?')
  assert.equal(cli('sources','--id',String(original.id))[0].registered,false)
  await click('liveMode')
  assert.equal(await loc('confirm').textContent(),'다시 연결')
  await save('02-reconnect')
  await click('confirm')
  await page.frameLocator('#live').getByText('오전 일정',{exact:true}).waitFor()
  await loc('loading').waitFor({state:'hidden'})
  assert.equal(cli('sources','--id',String(original.id))[0].registered,true)
  assert.equal(store.currentDiscussion().id,discussion.id)
  assert.equal(store.get(original.id).edits[0].note,'여기 괜찮을까요?')
  step('removed locations only reconnect by explicit choice, cancel keeps the original size, draft and pin')
})
