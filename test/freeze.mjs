import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { projects, chromium, captureOptions, home } from '../lib/projects.mjs'
import { loadSource,editorOrigin } from '../lib/sources.mjs'
import { captureDocument } from '../web/freeze.mjs'
import { intercept } from '../lib/browser.mjs'

const dir = join(home,'.temp','fidelity')
console.log('Launching dedicated browser for fidelity checks')
const browser = await chromium().launch(captureOptions())
let timeout
const limit=(name)=> {
  clearTimeout(timeout)
  console.log(name)
  timeout=setTimeout(()=>{console.error('Timed out:',name);browser.close().catch(()=>{})},22000)
}
try {
  await mkdir(dir,{recursive:true})
  for (const project of projects()) {
    limit('Building '+project.key)
    const files = await loadSource(project)
    limit('Loading '+project.key)
    if (files.builtAt) console.log('Existing build',project.key,files.builtAt,files.buildError)
    const context = await browser.newContext({viewport:{width:1280,height:800},locale:'ko-KR',serviceWorkers:'block'})
    await intercept(context,()=>files)
    const page = await context.newPage()
    page.on('pageerror',e=>console.log('error',String(e).slice(0,340)))
    page.on('console',m=>{ if (m.type()==='error') console.log(m.location().url?.slice(0,150),m.text().slice(0,160)) })
    await page.goto(editorOrigin+'/__sian__/export.html')
    await page.evaluate(href=>{
      const live = document.createElement('iframe')
      live.src=href
      live.id='live'
      live.setAttribute('sandbox','allow-scripts allow-same-origin')
      document.body.prepend(live)
    },files.href)
    const live=await (await page.locator('#live').elementHandle()).contentFrame()
    assert.ok(live,project.key+' frame unavailable')
    await live.waitForURL(files.href,{timeout:8000})
    await live.locator(project.kind==='demo'?'#add':'#root > *').first().waitFor({timeout:6000})
    if (project.waitHidden) await live.locator(project.waitHidden).first().waitFor({state:'detached',timeout:12000})
    if (project.waitFor) await live.locator(project.waitFor).first().waitFor({timeout:12000})
    await live.evaluate(()=>document.fonts.ready.then(()=>true))
    await page.waitForTimeout(400)
    limit('Mounting '+project.key)
    // Compare the same animation frame. Serializing fonts and images can take
    // long enough for the reference itself to drift past the pixel threshold.
    // Only this isolated test frame is paused. The app captures live motion.
    await live.evaluate(async()=>{
      const animations=document.getAnimations().filter(a=>a.playState==='running')
      for (const a of animations) a.pause()
      await Promise.all(animations.map(a=>a.ready))
    })
    const snap=await live.evaluate(captureDocument)
    const rects=await live.evaluate(()=>[...document.querySelectorAll('*')].map(el=>el.getBoundingClientRect().toJSON()))
    const info = await page.evaluate(async({snap,rects})=>{
      const f = await import('./freeze.mjs')
      const clone = document.querySelector('iframe:not(#live)')
      await f.mount(clone,snap)
      const diff = []
      for(const node of clone.contentDocument.querySelectorAll('[data-sian]')) {
        const a = rects[Number(node.dataset.sian)], b = node.getBoundingClientRect()
        if (['x','y','width','height'].some(k=>Math.abs(a[k]-b[k])>1)) diff.push(node.tagName + '.' + node.classList[0])
      }
      const layers = [...clone.contentDocument.querySelectorAll('canvas')].map(n=>[n.width,n.height,n.getAttribute('data-sian-canvas')?.length])
      return {size:snap.html.length,scripts:clone.contentDocument.scripts.length, total:clone.contentDocument.querySelectorAll('[data-sian]').length, layers,diff:diff.slice(0,10),count:diff.length, warnings:snap.warnings}
    },{snap,rects})
    const orig = await page.screenshot()
    limit('Comparing '+project.key)
    await page.locator('#live').evaluate(el=>el.remove())
    const frozen = await page.screenshot()
    const diff = await page.evaluate(async pngs=>{
      const [a,b] = await Promise.all(pngs.map(async url=>{
        const img = new Image()
        img.src = 'data:image/png;base64,' + url
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width=img.width; canvas.height=img.height
        const ctx=canvas.getContext('2d')
        ctx.drawImage(img,0,0)
        return ctx.getImageData(0,0,img.width,img.height).data
      }))
      let changed = 0
      for(let i=0;i<a.length;i+=4) if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>8) changed++
      return changed / (a.length/4)
    },[orig.toString('base64'),frozen.toString('base64')])
    console.log(project.key,info, 'pixel delta',diff)
    await writeFile(join(dir,project.key+'-live.png'),orig)
    await writeFile(join(dir,project.key+'-copy.png'),frozen)
    assert.equal(info.scripts,0)
    assert.ok(info.total>10)
    assert.equal(info.count,0)
    assert.equal(info.warnings.length,0)
    assert.ok(diff<0.01,'복제본 픽셀 차이 1% 초과')
    await context.close()
  }
} finally { clearTimeout(timeout);await browser.close() }
