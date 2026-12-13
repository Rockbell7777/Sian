import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {home,chromium,captureOptions,projects} from '../lib/projects.mjs'
import {storage} from '../lib/store.mjs'
import {bindEditor} from '../lib/browser.mjs'

export async function withBrowser(name,exercise,session='review') {
  const run=new Date().toISOString().replace(/[-:.]/g,'')+'-'+name
  const dir=join(home,'.temp','visual-review',run)
  const profile=join(dir,'data')
  if (existsSync(join(home,'.git'))) execFileSync('git',['check-ignore','-q','--',join(dir,'check.png')],{cwd:home})
  await mkdir(dir,{recursive:true})
  console.log(dir)
  const report={run,steps:[],captures:[],errors:[],closed:false}
  const step=title=>{report.steps.push(title);console.log('OK',title)}
  const store=storage(profile,session)
  let browser,context,page
  const save=async name=>{
    const png=await page.screenshot({path:join(dir,name+'.png'),animations:'disabled'})
    report.captures.push({name,viewport:page.viewportSize(),bytes:png.length})
  }
  const savePng=async(name,png)=>{
    assert.ok(/^[a-z0-9-]+$/.test(name))
    assert.equal(png.toString('ascii',1,4),'PNG')
    const viewport={width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
    await writeFile(join(dir,name+'.png'),png)
    report.captures.push({name,viewport,bytes:png.length})
    return viewport
  }
  const launch=async({mobile=false,startProject,width=mobile?390:1440,height=mobile?844:900,local=false,presets=[],showHome=false}={})=>{
    await context?.close()
    context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'ko-KR',hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'})
    page=await context.newPage()
    page.setDefaultTimeout(8500)
    page.on('pageerror',err=>{report.errors.push(err.message);console.log('browser error',err.message.slice(0,200))})
    const catalog=projects().filter(p=>local||p.kind==='demo')
    catalog.push(...presets)
    await bindEditor(context,page,{store,session,startProject,catalog,showHome})
    const loc=id=>page.locator('#'+id)
    const click=id=>loc(id).click()
    const ready=async()=>{
      await loc('loading').waitFor({state:'hidden',timeout:27000})
      await page.waitForFunction(()=>document.querySelector('#copy').contentDocument?.querySelector('[data-sian]') && document.querySelector('#loading').hidden)
    }
    const saved=async()=>{
      await page.waitForFunction(()=>document.querySelector('#status').dataset.state==='saved')
      return store.get()
    }
    const point=async selector=>loc('copy').evaluate((f,sel)=>{
      const el=f.contentDocument.querySelector(sel)
      if(!el) throw new Error('Missing '+sel)
      const r=el.getBoundingClientRect(),outer=f.getBoundingClientRect(),scale=outer.width/f.clientWidth
      return {x:outer.x+(r.left+r.width/2)*scale,y:outer.y+(r.top+r.height/2)*scale,scale,left:r.left,top:r.top}
    },selector)
    const drag=async(p,dx,dy)=>{
      await page.mouse.move(p.x,p.y)
      await page.mouse.down()
      await page.mouse.move(p.x+dx*p.scale,p.y+dy*p.scale,{steps:7})
      await page.mouse.up()
    }
    const swipe=async(p,dx,dy)=>{
      const cdp=await context.newCDPSession(page)
      const touch=(x,y)=>[{x,y,id:1,force:.6,radiusX:2,radiusY:2}]
      try {
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touch(p.x,p.y)})
        for (let i=1;i<=8;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touch(p.x+dx*p.scale*i/8,p.y+dy*p.scale*i/8)})
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      } finally {await cdp.detach()}
    }
    const share=async()=>{
      await click('share')
      await loc('dialog[open]').waitFor({timeout:20000})
      const current=store.currentDiscussion()
      assert.ok(current?.ready,await loc('dialogBody').textContent())
      return current
    }
    const frame=page.frameLocator('#copy')
    await loc('loading').waitFor({state:'hidden',timeout:27000})
    return {context,page,loc,click,ready,saved,point,drag,swipe,share,frame}
  }
  try {
    browser=await chromium().launch(captureOptions())
    await exercise({launch,save,savePng,step,store,dir,profile,session,report})
    assert.deepEqual(report.errors,[])
  } catch (err) {
    if (page && !page.isClosed()) await save('failure').catch(()=>{})
    report.errors.push(String(err).slice(0,500))
    throw err
  } finally {
    try {
      await browser?.close()
      report.closed=true
    } finally {
      store.close()
      await writeFile(join(dir,'capture.json'),JSON.stringify(report,null,2))
    }
  }
}
