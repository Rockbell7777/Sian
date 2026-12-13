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

// Matching real screenshots for the two READMEs. Duplicate a button from
// the hero and try a second entry point beside the day selector.
for (const language of ['ko','en']) {
  await withBrowser('readme-'+language,async({launch,save,store,step})=>{
    store.setLanguage(language)
    const {loc,page,click,ready,point,drag,saved,frame}=await launch({startProject:'demo'})
    await ready()
    const add=await point('#add')
    await page.mouse.click(add.x,add.y)
    await page.keyboard.press('Control+d')
    const [copy]=(await saved()).edits
    assert.ok(copy.copyOf)
    const handle='[data-sian="'+copy.id+'"]'
    const at=await point(handle)
    const target=await frame.locator('#route .tabs').evaluate(el=>{
      const tabs=el.getBoundingClientRect(),btn=document.querySelector('#add').getBoundingClientRect()
      return {x:tabs.left-btn.width-22,y:tabs.top+(tabs.height-btn.height)/2}
    })
    await drag(at,target.x-at.left,target.y-at.top)
    await loc('note').fill(language==='ko'?'날짜를 고른 자리에서도 일정을 추가할 수 있게 하면 어때요?':'Could we add a stop right next to the day picker, too?')
    await loc('note').blur()
    await saved()
    await click('draw')
    await page.locator('[data-tool="arrow"]').click()
    const dest=await point(handle)
    await page.mouse.move(add.x+138*add.scale,add.y+24*add.scale)
    await page.mouse.down()
    await page.mouse.move(dest.x-10*add.scale,dest.y-36*add.scale,{steps:10})
    await page.mouse.up()
    await loc('note').fill(language==='ko'?'위쪽 버튼도 남겨서 두 위치를 비교해 주세요.':'Keep the first button so we can compare both positions.')
    await loc('note').blur()
    const actions=(await saved()).edits
    assert.equal(actions.length,2)
    assert.equal(actions[1].drawing.kind,'arrow')
    await click('endDraw')
    await page.locator('#entries button').first().click()
    await page.mouse.move(30,25)
    await save('editor-'+language)
    step('copy the original control, drag, annotate and point to its new position in '+language)
  })
}
