import assert from 'node:assert/strict'
import {join} from 'node:path'
import {writeFile} from 'node:fs/promises'
import {withBrowser} from './harness.mjs'

await withBrowser('layers',async({launch,save,step,dir})=>{
  const sample=join(dir,'sample.html')
  await writeFile(sample,`<!doctype html><meta charset="utf-8"><style>
    body{font-family:Segoe UI,sans-serif;background:#eef5fb;padding:16px;margin:0;color:#152640}
    main{padding:20px;background:white;border-radius:16px;box-shadow:0 6px 20px #4c577310}
    section{display:grid;gap:14px;padding:12px}h1{font-size:21px;margin:0}
    button{background:#326256;color:white;border:none;font:inherit;padding:14px 32px;border-radius:10px}
  </style><main aria-label="주문 내역"><h1>주문 내역</h1><div><div><section aria-label="주문 상세">
    <p>강릉 여행 지도</p><button id="ok"><span id="pay">결제하기</span></button>
  </section></div></div></main>`)
  for (const [width,height] of [[1440,900],[390,844],[320,480]]) {
    const {page,click,loc,ready,point}=await launch({width,height,mobile:width<600,startProject:sample})
    await ready()
    const p=await point('#pay')
    await page.keyboard.down('Alt')
    await page.mouse.click(p.x,p.y)
    await page.keyboard.up('Alt')
    if (width<600) {
      await click('peek')
      await loc('note').blur()
    }
    await click('hierarchy')
    const rows=page.locator('#layerList button')
    await rows.nth(3).waitFor()
    assert.equal(await rows.count(),4)
    await save('layers-'+width)
    await click('showWrappers')
    assert.equal(await rows.count(),6)
    await click('showWrappers')
    await rows.first().click()
    assert.equal(await loc('level').textContent(),'최상위')
    assert.ok(await loc('up').isDisabled())
    await page.keyboard.press('Alt+ArrowDown')
    assert.equal(await loc('level').textContent(),'2단계')
    await click('hierarchy')
    await rows.nth(3).waitFor()
    await rows.nth(2).click()
    assert.match(await loc('selectedName').textContent(),/강릉/)
    step('collapsed wrapper, top, previous child and sibling navigation '+width)
  }
})
