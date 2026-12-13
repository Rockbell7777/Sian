import assert from 'node:assert/strict'
import {join} from 'node:path'
import {writeFile} from 'node:fs/promises'
import {withBrowser} from './harness.mjs'

await withBrowser('untouched',async({launch,store,dir,step})=>{
  const first=join(dir,'처음 열어 본 화면.html'),second=join(dir,'다음 화면.html')
  const html=text=>'<!doctype html><meta charset="utf-8"><h1>'+text+'</h1><button>OK</button>'
  await writeFile(first,html('처음'))
  await writeFile(second,html('다음'))
  let ui=await launch({startProject:first})
  await ui.ready()
  const row=store.get()
  assert.ok(row?.id)
  assert.equal((await ui.page.evaluate(()=>window.sianWindow())).id,row.id)
  assert.deepEqual(row.edits,[])
  assert.equal(store.list().length,1)
  assert.equal(store.history().length,0)
  assert.ok(!store.currentDiscussion())
  await ui.context.close()
  ui=await launch({startProject:first})
  await ui.ready()
  assert.equal(store.currentId(),row.id)
  assert.equal(store.list().length,1)
  await ui.page.evaluate(p=>window.showProject(p),second)
  await ui.ready()
  const next=store.get()
  assert.notEqual(row.id,next.id)
  assert.equal(store.list().length,2)
  await ui.page.evaluate(p=>window.showProject(p),second)
  assert.equal(store.currentId(),next.id)
  step('unlabeled cold open and repeated agent requests save only distinct local drafts')
  await ui.context.close()
  await writeFile(second,html('바뀐 원본'))
  ui=await launch()
  await ui.ready()
  assert.equal(await ui.frame.locator('h1').textContent(),'다음')
  assert.equal(store.currentId(),next.id)
  ui=await launch({startProject:second})
  await ui.ready()
  assert.equal(await ui.frame.locator('h1').textContent(),'바뀐 원본')
  assert.notEqual(store.currentId(),next.id)
  assert.ok(store.get(next.id).snapshot.html.includes('다음'))
  step('close with zero edits restores the captured screen even when the file changes')

  const save=store.save
  const count=store.list().length
  store.save=()=>{throw Error('simulated storage failure')}
  try {
    await ui.page.evaluate(p=>window.showProject(p),first)
    assert.equal(await ui.loc('status').getAttribute('data-state'),'error')
    assert.equal(await ui.frame.locator('h1').textContent(),'처음')
    await assert.rejects(ui.page.evaluate(()=>window.flushSian()),/simulated storage failure/)
    assert.equal(await ui.page.evaluate(()=>{
      const event=new Event('beforeunload',{cancelable:true})
      window.dispatchEvent(event)
      return event.defaultPrevented
    }),true)
    await assert.rejects(ui.page.evaluate(()=>window.flushSian()),/simulated storage failure/)
    assert.equal(store.list().length,count)
  } finally {store.save=save}
  await ui.page.evaluate(()=>window.flushSian())
  assert.equal(await ui.loc('status').getAttribute('data-state'),'saved')
  assert.ok(store.get().snapshot.html.includes('처음'))
  assert.equal(store.currentId(),row.id)
  assert.equal(store.list().length,count)
  assert.equal(store.history().length,0)
  assert.ok(!store.currentDiscussion())
  step('a failed initial save keeps the screen, blocks a silent close and succeeds on retry')
  store.save=()=>{throw Error('simulated storage failure')}
  try {
    await ui.page.evaluate(p=>window.showProject(p,{newTitle:'개별 검토',screen:'원본'}),first)
    assert.equal(await ui.loc('status').getAttribute('data-state'),'error')
  } finally {store.save=save}
  await ui.page.evaluate(()=>window.flushSian())
  const saved=store.list(store.currentId())[0]
  assert.notEqual(saved.id,row.id)
  assert.equal(saved.projectTitle,'개별 검토')
  assert.equal(saved.screen,'원본')
  step('retry preserves explicit screen and project names without touching the original draft')
})
