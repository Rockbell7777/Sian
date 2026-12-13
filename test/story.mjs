import assert from 'node:assert/strict'
import {withBrowser} from './harness.mjs'

// Produce documentation images from the bundled example. No user's projects,
// paths, windows, current clipboard, or saved scenes are involved.
await withBrowser('story',async({launch,step,save,savePng,store})=>{
  const ui=await launch()
  const {loc,click,frame,point,page,drag,share,saved,ready}=ui
  await click('demo')
  await ready()
  const note=async value=>{
    await loc('note').fill(value)
    await loc('note').blur()
    await page.mouse.move(30,25)
    return saved()
  }
  await save('01-start')
  const button=await point('#add')
  await drag(button,162,0)
  await note('날짜 옆으로 옮기면 찾기 쉬울까요?')
  const first=await share()
  await click('confirm')
  const tab=await point('#route .tabs button')
  await page.mouse.click(tab.x,tab.y)
  await click('up')
  await loc('x').fill('244')
  await loc('x').press('Enter')
  await note('날짜 선택을 제목 옆으로 옮겨 봤어요.')
  const after=await point('#add')
  const destination=await frame.locator('#route .row').evaluate(row=>{
    const b=row.getBoundingClientRect(),add=document.querySelector('#add').getBoundingClientRect()
    return {x:b.right-add.width,y:b.top+(b.height-add.height)/2}
  })
  await drag(after,destination.x-after.left,destination.y-after.top)
  const last=await note('여기 두면 이날의 일정만 추가한다는 게 더 잘 보일까요?')
  assert.equal(last.edits.length,2)
  assert.ok(Math.abs(last.edits[0].box.y+last.edits[0].dy-destination.y)<1)
  const pin=await page.locator('#pins button').first().boundingBox()
  assert.ok(pin.x+pin.width<(await point('#add')).x,'the pin should stay away from the adjacent heading')
  assert.ok(await frame.locator('#add').evaluate(el=>{
    const r=el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }))
  assert.match(await page.locator('#entries small').last().textContent(),/^왼쪽 \d+$/)
  assert.match(await loc('history').textContent(),/토론 v1 · 초안 수정 중/)
  await save('02-layout')
  await page.locator('#entries button').last().click()
  const gap=await loc('ghost').evaluate(el=>parseFloat(getComputedStyle(el).outlineOffset))
  assert.ok(gap>=4,'the date selector’s old position must remain visible around the new button')
  await page.locator('#entries button').first().click()
  assert.equal(await loc('ghost').evaluate(el=>getComputedStyle(el).outlineOffset),'0px')
  await click('compare')
  await page.mouse.move(30,25)
  await save('03-original')
  await click('compare')
  const second=await share()
  assert.equal(second.parent,first.version)
  assert.equal(store.currentDiscussion().count,2)
  assert.match(await loc('requestText').inputValue(),/왼쪽 \d+ \(px\) · 원래 자리에 1번/)
  await save('04-discuss')
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      async write([item]) {
        const blob=await item.getType('image/png')
        window.storyImage=new Uint8Array(await blob.arrayBuffer()).toBase64()
      }
    }})
  })
  await click('copySheet')
  await page.waitForFunction(()=>!!window.storyImage)
  const sheet=Buffer.from(await page.evaluate(()=>window.storyImage),'base64')
  const dimensions=await savePng('04b-summary',sheet)
  assert.equal(dimensions.width,second.width)
  assert.ok(dimensions.height>second.height)
  await click('confirm')
  await click('history')
  await loc('compareFrom').selectOption('1')
  await page.waitForFunction(()=>{
    const images=[...document.querySelectorAll('#pictures img')]
    return images.length===2 && images.every(i=>i.complete && i.naturalWidth)
  })
  assert.match(await loc('versionNotes').textContent(),/왼쪽 \d+px/)
  await page.mouse.move(30,25)
  await save('05-diff')
  step('two edits in one scene, moved across the hero boundary, compare both revisions')
})
