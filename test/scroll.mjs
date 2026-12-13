import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {withBrowser} from './harness.mjs'

await withBrowser('scroll',async({launch,step,dir,store})=>{
  const input=join(dir,'scroll.html')
  const html=`<!doctype html><html lang="ko"><meta charset="utf-8">
    <style>
    * {box-sizing:border-box}
    body {margin:0; height:2600px}
    #pin {display:block;width:100px;height:42px;margin-left:auto}
    section {margin:18px; border:2px solid #555; width:380px; overflow:auto}
    #vertical {height:240px;scroll-snap-type:y mandatory}
    article {height:240px;scroll-snap-align:start;background:#e1e9ec}
    button {display:block; margin-left:auto; height:36px}
    #horizontal {display:flex; height:148px;scroll-snap-type:x mandatory}
    #horizontal div {flex:none;width:320px;scroll-snap-align:start}
    #locked {height:105px;overscroll-behavior-y:contain}
    #locked div {height:240px}
    </style>
    <button id="pin">오른쪽 끝</button>
    <section id="vertical"><article>가</article><article><button id="middle">두 번째</button></article><article>다</article><article>라</article></section>
    <section id="horizontal"><div>A</div><div>B</div><div>C</div></section>
    <section id="locked"><div>스크롤 유지</div></section>
    </html>`
  await writeFile(input,html)
  const {page,click,frame,point,ready,saved,share,drag,loc}=await launch({startProject:input})
  await ready()
  const live=page.frameLocator('#live')
  const scroll=selector=>frame.locator(selector).evaluate(el=>({x:el.scrollLeft,y:el.scrollTop}))
  const wait=async (selector,key,value)=>page.waitForFunction(([selector,key,value])=>{
    const el=document.querySelector('#copy').contentDocument.querySelector(selector)
    return Math.abs(el[key]-value)<=1
  },[selector,key,value],{timeout:3000})
  const wheel=async (selector,x,y)=>{
    const p=await point(selector)
    await page.mouse.move(p.x,p.y)
    await page.mouse.wheel(x,y)
  }
  const before=await point('#pin')
  const actual=await live.locator('#pin').evaluate(el=>el.getBoundingClientRect().left)
  assert.ok(Math.abs(before.left-actual)<.1)
  await drag(before,-17,0)
  await saved()
  await wheel('#vertical',0,65)
  await wait('#vertical','scrollTop',65)
  await wheel('#horizontal',87,0)
  await wait('#horizontal','scrollLeft',87)
  await page.keyboard.down('Shift')
  try {await wheel('#horizontal',0,33)} finally {await page.keyboard.up('Shift')}
  await wait('#horizontal','scrollLeft',120)
  await wheel('#locked',0,400)
  await wait('#locked','scrollTop',139)
  await wheel('#locked',0,80)
  await page.waitForTimeout(120)
  assert.equal((await scroll('html')).y,0)
  assert.equal(await live.locator('#vertical').evaluate(el=>el.scrollTop),0)
  step('scroll-snap regions accept small vertical and horizontal deltas, Shift wheel and overscroll containment')
  await wheel('#vertical',0,130)
  await wait('#vertical','scrollTop',195)
  const middle=await point('#middle')
  await drag(middle,-28,10)
  await saved()
  const v=await share()
  const cached=store.images(v.id,v.version)
  const moved=await point('#middle')
  const width=await frame.locator('html').evaluate(el=>el.clientWidth)
  assert.ok(Math.abs(cached.bounds[0].x-(before.left-17))<.2,JSON.stringify([before,cached.bounds[0]]))
  assert.ok(Math.abs(cached.bounds[1].x-moved.left)<.2)
  assert.ok(Math.abs(cached.bounds[1].y-moved.top)<.2)
  assert.equal(Buffer.from(cached.images.marked).readUInt32BE(16),1280)
  await click('confirm')
  step('original, editor and exported bounds match at the right edges, root gutter '+(1280-width)+'px')
  const p=await point('#vertical')
  await page.mouse.move(p.x,p.y)
  await page.mouse.down({button:'middle'})
  await page.mouse.move(p.x,p.y-50*p.scale,{steps:5})
  await page.mouse.up({button:'middle'})
  await wait('#vertical','scrollTop',245)
  assert.equal(await loc('count').textContent(),'2')
  await wheel('#vertical',0,1300)
  await wait('#vertical','scrollTop',724)
  await wheel('#vertical',0,86)
  await wait('html','scrollTop',86)
  await page.keyboard.press('Home')
  await wait('html','scrollTop',0)
  assert.equal((await scroll('#vertical')).y,724)
  await page.locator('#entries button').nth(1).click()
  await loc('selection').waitFor({state:'visible'})
  const recovered=await point('#middle')
  assert.ok(recovered.y>0)
  await page.keyboard.press('Control+z')
  await saved()
  await page.keyboard.press('Control+y')
  const after=await saved()
  assert.equal(after.edits.length,2)
  assert.equal(after.edits[1].dx,-28)
  assert.equal(store.currentDiscussion().version,v.version)
  assert.equal(await live.locator('html').evaluate(el=>el.scrollTop),0)
  step('middle drag, scroll chaining, keyboard, locating off-screen edits and undo after a scroll')

  const fresh=await launch({startProject:input})
  await fresh.ready()
  async function dragThumb(selector,axis) {
    const pos=await fresh.loc('copy').evaluate((f,{selector,axis})=>{
      const doc=f.contentDocument
      const root=selector==='html'
      const target=doc.querySelector(selector)
      const win=doc.defaultView
      const r=root?{x:0,y:0,width:win.innerWidth,height:win.innerHeight}:target.getBoundingClientRect()
      const outer=f.getBoundingClientRect(),scale=outer.width/f.clientWidth
      const gap=axis==='x' ? r.height-target.clientHeight-2*target.clientTop :
        r.width-target.clientWidth-2*target.clientLeft
      if (gap<3) return null
      const x=axis==='x'?40:r.width-target.clientLeft-gap/2
      const y=axis==='y'?24:r.height-target.clientTop-gap/2
      return {x:outer.x+(r.x+x)*scale,y:outer.y+(r.y+y)*scale,scale}
    },{selector,axis})
    if (!pos) return false
    await fresh.drag(pos,axis==='x'?75:0,axis==='y'?55:0)
    const moved=await fresh.frame.locator(selector).evaluate((el,axis)=>axis==='x'?el.scrollLeft:el.scrollTop,axis)
    assert.ok(moved>54,selector+' expected a thumb drag, moved '+moved)
    assert.equal(await fresh.loc('count').textContent(),'0')
    assert.ok(!await fresh.loc('selection').isVisible())
    return true
  }
  const checks=[await dragThumb('#vertical','y'),await dragThumb('#horizontal','x'),await dragThumb('html','y')]
  if (width<1280) assert.ok(checks.every(Boolean))
  step('dragged '+checks.filter(Boolean).length+' visible scrollbar gutters without selecting or moving components')
})
