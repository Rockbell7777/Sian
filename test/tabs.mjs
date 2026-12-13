import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium,edgeOptions,home} from '../lib/projects.mjs'
import {withBrowser} from './harness.mjs'
import {offerSceneFile} from '../lib/browser.mjs'
import {sceneFile} from '../lib/sources.mjs'

// Use a dedicated, empty browser profile with one local test page. Exercise
// the unpacked action itself, without accessing the system clipboard.
async function copyTab(savePng,locale) {
  const folder=join(home,'web','tab')
  const context=await chromium().launchPersistentContext('',{
    ...edgeOptions(),headless:true,viewport:{width:1280,height:800},deviceScaleFactor:1,
    args:['--lang='+locale,'--enable-unsafe-extension-debugging','--disable-extensions-except='+folder,'--load-extension='+folder],
    ignoreDefaultArgs:['--disable-extensions']
  })
  const origin='http://localhost:41912'
  try {
    const page=context.pages()[0]
    const example=await readFile(join(home,'web','demo.html'),'utf8')
    const sample=example.replace('</body>',`<!--hidden_TEST--><input type=hidden value="secret_TEST"><input type=password value="password_TEST" placeholder="passwordHint_TEST">
      <input autocomplete="one-time-code" placeholder="otp_TEST"><input type="text" value="default_TEST">
      <input id="rescheduled" type="time" value="08:35"><input id="mirrored" type="time">
      <textarea placeholder="장소 설명">memo_TEST</textarea>
      <div data-token="private_TEST"></div><section style="display:none"><span>concealed_TEST</span></section>
      <details><summary>접힌 메뉴</summary><p>details_TEST</p></details></body>`)
    const requests=[]
    await context.route('**/*',route=>{
      const url=route.request().url()
      if (url.startsWith('chrome-extension://')) return route.continue()
      requests.push(url)
      if (url.startsWith(origin+'/')) return route.fulfill({contentType:'text/html; charset=utf-8',body:sample})
      return route.abort()
    })
    const cdp=await context.browser().newBrowserCDPSession()
    const list=await cdp.send('Extensions.getExtensions')
    const extension=list.extensions.find(e=>['시안 · 로컬 장면 복사','Sian · Copy local scene'].includes(e.name))
    assert.ok(extension?.enabled)
    const {id}=extension
    await page.goto(origin+'/route_TEST?code=query_TEST#hash_TEST')
    await page.locator('#add').click()
    await page.locator('#new input').first().fill('userInput_TEST')
    await page.locator('#rescheduled').evaluate(el=>{el.value='11:47'})
    await page.locator('#mirrored').evaluate(el=>{el.value='23:57';el.defaultValue=el.value})
    const tabs=await cdp.send('Target.getTargets',{filter:[{type:'tab'}]})
    const tab=tabs.targetInfos.find(t=>t.type==='tab' && t.url.startsWith(origin+'/'))
    assert.ok(tab)
    await cdp.send('Extensions.triggerAction',{id,targetId:tab.targetId})
    let popup
    for (let i=0;i<40 && !popup;i++) {
      await delay(100)
      const targets=await cdp.send('Target.getTargets')
      popup=targets.targetInfos.find(p=>p.url==='chrome-extension://'+id+'/popup.html')
    }
    assert.ok(popup,'extension popup')
    const {sessionId}=await cdp.send('Target.attachToTarget',{targetId:popup.targetId,flatten:false})
    let sequence=0
    const send=async(method,params={})=>{
      const id=++sequence
      const {promise,resolve,reject}=Promise.withResolvers()
      const listener=reply=>{
        if (reply.sessionId!==sessionId) return
        const msg=JSON.parse(reply.message)
        if (msg.id!==id) return
        if (msg.error) reject(new Error(msg.error.message))
        else resolve(msg.result)
      }
      cdp.on('Target.receivedMessageFromTarget',listener)
      const timer=setTimeout(()=>reject(new Error('popup timeout '+method)),9000)
      try {
        await cdp.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})})
        return await promise
      } finally {clearTimeout(timer);cdp.off('Target.receivedMessageFromTarget',listener)}
    }
    const evaluate=async expression=>{
      const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
      if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description)
      return response.result.value
    }
    let ready=false
    for(let i=0;i<45 && !ready;i++) {
      ready=await evaluate('document.querySelector("#copy")?.disabled===false')
      if (!ready) await delay(100)
    }
    assert.ok(ready,await evaluate('document.body.innerText'))
    const language=await evaluate('document.documentElement.lang')
    assert.ok(['ko','en'].includes(language))
    const labels=JSON.parse(await readFile(join(folder,'_locales',language,'messages.json'),'utf8'))
    assert.equal(extension.name,labels.extName.message)
    assert.equal(await evaluate('document.querySelector("#copy").textContent'),labels.copy.message)
    assert.ok(await evaluate('[...document.querySelectorAll("[data-i18n]")].every(n=>n.textContent.trim())'))
    const png=await send('Page.captureScreenshot')
    await savePng('01-popup-'+locale,Buffer.from(png.data,'base64'))
    const packet=await evaluate(`(async()=>{
      let captured
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{captured=text}}})
      document.querySelector('#copy').click()
      return captured
    })()`)
    assert.match(packet,/^SIAN-SCENE\/1/)
    assert.doesNotMatch(packet,/_TEST|08:35|11:47|23:57|<script|onclick=/)
    const {snapshot}=JSON.parse(packet.slice(packet.indexOf('\n')+1))
    assert.ok(snapshot.html.includes('placeholder="장소 이름"'))
    assert.ok(snapshot.html.includes('value="19:00"'))
    assert.ok(requests.every(url=>url.startsWith(origin+'/')))
    return {packet,language}
  } finally {await context.close()}
}

await withBrowser('tabs',async({launch,store,step,dir,save,savePng})=>{
  // Desktop policies can override the requested browser locale. Record the
  // effective language of each popup and also check both catalogs directly.
  const labels=await Promise.all(['ko','en'].map(async lang=>{
    const messages=JSON.parse(await readFile(join(home,'web','tab','_locales',lang,'messages.json'),'utf8'))
    assert.equal(messages.lang.message,lang)
    for (const value of Object.values(messages)) assert.ok(value.message.trim())
    return Object.keys(messages).sort()
  }))
  assert.deepEqual(labels[0],labels[1])
  const {packet,language}=await copyTab(savePng,'ko')
  const english=await copyTab(savePng,'en')
  step('popup catalogs and local actions, rendered languages '+language+', '+english.language)
  step('real unpacked Edge action captures the open local tab, excluding form values, inline scripts and URL details')
  const {page,loc,click,ready,frame,point,drag,saved,share}=await launch()
  const paste=async value=>page.evaluate(text=>{
    const clipboardData=new DataTransfer()
    clipboardData.setData('text/plain',text)
    document.querySelector('#dialog[open],#sourceInput:focus').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
  },value)
  await paste('SIAN-SCENE/1\n{}')
  await loc('sourceError').waitFor()
  assert.equal(store.list().length,0)
  await paste(packet)
  await loc('dialog[open]').waitFor()
  assert.equal(await loc('sourceError').isVisible(),false)
  assert.equal(await loc('sourceInput').inputValue(),'')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'confirm')
  await save('02-confirm')
  await page.keyboard.press('Escape')
  await loc('dialog').waitFor({state:'hidden'})
  assert.equal(store.list().length,0)
  const malicious=JSON.parse(packet.split('\n').slice(1).join('\n'))
  malicious.snapshot.html=malicious.snapshot.html.replace('</body>',
    '<meta http-equiv=refresh content="0;url=http://localhost:41912/"><iframe></iframe><button onclick="bad()">bad</button><script>bad()</script>'+
    '<div id="extra" hidden><input type="password" value="19:00" placeholder="secret"><input type="text" value="19:00">'+
    '<input type="time" value="33:97"><input type="time" autocomplete="cc-number" value="16:20"></div></body>')
  await paste('SIAN-SCENE/1\n'+JSON.stringify(malicious))
  await loc('dialog[open]').waitFor()
  await page.keyboard.press('Enter')
  await ready()
  assert.equal(store.list().length,1)
  assert.equal(store.sources().length,0)
  assert.equal(store.currentDiscussion(),null)
  assert.equal(await frame.locator('script,iframe,[onclick],[http-equiv=refresh]').count(),0)
  await frame.locator('#new:modal').waitFor()
  assert.equal(await frame.locator('#new input').first().inputValue(),'')
  assert.equal(await frame.locator('#new input').first().getAttribute('placeholder'),'장소 이름')
  assert.equal(await frame.locator('#new input[type=time]').inputValue(),'19:00')
  assert.equal(await frame.locator('#rescheduled').inputValue(),'')
  assert.equal(await frame.locator('textarea[placeholder="장소 설명"]').inputValue(),'')
  assert.equal(await frame.locator('#extra input').count(),4)
  assert.equal(await frame.locator('#extra input[value],#extra input[placeholder]').count(),0)
  const p=await point('#new button.solid')
  await drag(p,-26,-5)
  const edit=(await saved()).edits[0]
  assert.equal(edit.name,'추가')
  assert.ok(Math.abs(edit.dx+26)<2)
  await save('03-imported')
  await click('liveMode')
  await loc('dialog[open]').waitFor()
  await click('cancel')
  assert.equal(store.sources().length,0)
  const source=join(dir,'moment.sian')
  await writeFile(source,packet)
  assert.equal(sceneFile('http://localhost:41912/file.sian'),null)
  assert.throws(()=>sceneFile(join(dir,'absent.sian')))
  await offerSceneFile(page,sceneFile(source))
  await loc('dialog[open]').waitFor()
  assert.equal(store.list().length,1)
  await page.keyboard.press('Space')
  await loc('sourceDialog').waitFor({state:'hidden'})
  await page.waitForFunction(()=>document.getElementById('sceneName').textContent.includes('02'))
  await ready()
  assert.equal(store.list().length,2)
  assert.equal(await frame.locator('#new input[type=time]').inputValue(),'19:00')
  assert.equal(store.currentDiscussion(),null)
  assert.equal(store.list()[0].projectKey,store.list()[1].projectKey)
  step('Ctrl+V handler and scene files import inert copies, retain modals, allow element-only movement and never publish automatically')
  const proposal=await share()
  await click('confirm')
  await click('history')
  await loc('startResult').waitFor()
  await click('startResult')
  await page.locator('.resultImport').waitFor()
  await save('04-result-choice')
  await paste(packet)
  await page.waitForFunction(()=>document.getElementById('confirm').textContent==='반영본 저장')
  await click('cancel')
  assert.equal(store.history().length,1)
  await click('startResult')
  await page.locator('.resultImport input').setInputFiles(source)
  await page.waitForFunction(()=>document.getElementById('confirm').textContent==='반영본 저장')
  await click('confirm')
  await page.waitForFunction(()=>document.querySelectorAll('#pictures img').length===2 &&
    [...document.querySelectorAll('#pictures img')].every(img=>img.naturalWidth))
  assert.equal(store.history()[0].resultOf,proposal.projectVersion)
  assert.equal(store.currentDiscussion().projectVersion,proposal.projectVersion)
  assert.equal(store.sources().length,0)
  assert.deepEqual(await page.locator('#pictures .previewTile span').allTextContents(),['v1 원본','v2 반영본'])
  assert.equal(await loc('versionNotes').locator('h3').textContent(),'v1 원본과 v2 반영본')
  assert.match(await loc('versionNotes').locator('.guide').textContent(),/배치 변경이나 메모가 없어요/)
  await save('05-import-diff')
  step('a tab result is compared to the proposal without starting the app or changing the discussion')
})
