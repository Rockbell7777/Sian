import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {withBrowser} from './harness.mjs'
import {describeReview} from '../lib/reviews.mjs'

await withBrowser('nested',async({launch,step,dir,store})=>{
  const input=join(dir,'nested.html')
  await writeFile(input,`<!doctype html><html lang="ko"><meta charset="utf-8">
    <style>
      body {margin:0;height:1800px}
      #panel {position:absolute;left:120px;top:125px;width:400px;height:160px;background:#ddeefa}
      button,a {display:grid;place-items:center;width:100px;height:40px;position:absolute;left:40px;top:40px}
      a {left:250px;color:black}
      a[href]:any-link {background:rgb(12, 36, 72);color:white}
    </style>
    <section id="panel" aria-label="메뉴">
      <button id="save">저장</button>
      <a id="link" href="/settings?example=PRIVATE_URL" target="_blank" ping="/ping" download><span>환경설정</span></a>
    </section></html>`)
  const {page,click,loc,frame,point,ready,saved,share,drag}=await launch({startProject:input})
  await ready()
  async function field(id,n) {
    await loc(id).fill(String(n))
    await loc(id).press('Enter')
    return saved()
  }
  const original={x:160,y:165,w:100,h:40}
  const close=(a,b)=>assert.ok(Math.abs(a-b)<.25,a+' differs from '+b)
  await drag(await point('#panel'),130,50)
  await saved()
  await field('w',600)
  const before=await point('#save')
  close(before.left,310)
  close(before.top,215)
  await drag(before,45,17)
  const moved=await saved()
  assert.deepEqual(moved.edits[1].box,original)
  await field('w',180)
  assert.equal(await loc('w').inputValue(),'180')
  await field('x',355)
  const after=await saved()
  assert.deepEqual(after.edits[1].box,original)
  close(after.edits[1].sx,1.2)
  close(after.edits[1].dx,45)
  close(after.edits[1].dy,17)
  await click('undo')
  await saved()
  await click('redo')
  await saved()
  assert.equal(await loc('w').inputValue(),'180')
  assert.match(await page.locator('#entries button small').nth(1).textContent(),/180 × 40/)
  await click('compare')
  const start=await point('#save')
  close(start.left,original.x)
  close(start.top,original.y)
  await click('compare')
  const ref=await share()
  const {record,bounds}=store.details(ref.id,ref.version)
  const change=describeReview(record,bounds).changes[1]
  assert.deepEqual(change.original,original)
  assert.deepEqual(change.final,{x:355,y:232,w:180,h:40})
  await click('confirm')
  step('moving and scaling a panel preserves the original coordinates and absolute resize of a child in undo and exports')

  const link=frame.locator('#link')
  assert.equal(await link.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(12, 36, 72)')
  const snapshot=store.get().snapshot
  assert.doesNotMatch(snapshot.html,/PRIVATE_URL|ping="|target="_blank"| download\b/)
  await drag(await point('#link span'),10,15)
  const edited=await saved()
  assert.equal(edited.edits[2].selector,'#link')
  assert.deepEqual(edited.edits[2].box,{x:370,y:165,w:100,h:40})
  assert.equal(edited.edits[2].dx,10)
  step('passive links retain styling and select as a unit without retaining their destinations')
})
