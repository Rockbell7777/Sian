import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Client} from '@modelcontextprotocol/client'
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {storage} from '../lib/store.mjs'
import {home,connection,runtime} from '../lib/runtime.mjs'

const tmp=join(home,'.temp','test')
mkdirSync(tmp,{recursive:true})
const temp=()=>mkdtempSync(join(tmp,'시안 mcp-'))
const box={x:0,y:12,w:123,h:18}
const change=(note,id=1)=>({id,name:'Submit',note,selector:'.submit',dx:8,dy:12,sx:1,sy:1,box})
const scene={project:'demo',width:600,height:360,snapshot:{html:'<html>NEVER_SEND_HTML</html>',source:'private-path'},edits:[change('first')]}
const images={original:Buffer.from('a'),draft:Buffer.from('b'),marked:Buffer.from('c')}

async function connect(t,dir,session) {
  const settings=runtime({SIAN_DATA_DIR:dir,SIAN_EXE:process.env.SIAN_TEST_EXE})
  const {entry}=connection(session,settings)
  const env={...entry.env}
  if (process.env.SIAN_RUNTIME_DIR) env.SIAN_RUNTIME_DIR=process.env.SIAN_RUNTIME_DIR
  const transport=new StdioClientTransport({...entry,env,cwd:dir,stderr:'pipe'})
  const client=new Client({name:'sian-integration',version:'1.0.0'})
  t.after(async()=>{await client.close()})
  await client.connect(transport)
  const call=(name,args={})=>client.callTool({name,arguments:args})
  return {client,call,review:(args)=>call('sian_review',args),image:(args)=>call('sian_image',args)}
}

test('real stdio MCP serves only the selected discussion, follows revocations and leaves the DB unchanged',{timeout:30000},async t=>{
  const dir=temp(), session='검토_한글'
  const {client,call,review,image}=await connect(t,dir,session)
  const {tools}=await client.listTools()
  assert.deepEqual(tools.map(x=>x.name).sort(),['sian_image','sian_review'])
  assert.ok(tools.every(x=>x.annotations.readOnlyHint && !x.annotations.openWorldHint))
  assert.ok((await review()).isError)
  const file=join(dir,'review.sqlite')
  assert.equal(existsSync(file),false)
  const writer=storage(dir,session)
  t.after(()=>writer.close())
  const other=storage(dir,'web')
  const foreign=other.save({...scene,edits:[change('private_other')]})
  other.publish(foreign.id,foreign.revision)
  other.close()
  const a=writer.save(scene)
  assert.ok((await review()).isError)
  const first=writer.publish(a.id,a.revision)
  const ref={id:a.id,version:first.version}
  assert.ok((await image({...ref,view:'draft'})).isError)
  const pending=JSON.parse((await review()).content[0].text)
  assert.equal(pending.imagesReady,false)
  writer.cache(a.id,1,[box],images)
  const next=writer.save({...a,edits:[change('private_draft')]})
  const before=readFileSync(file)
  const response=await review()
  const data=JSON.parse(response.content[0].text)
  assert.equal(data.imagesReady,true)
  assert.equal(data.projectVersion,1)
  assert.ok((await review({projectVersion:2})).isError)
  assert.equal(data.changes[0].note,'first')
  assert.deepEqual(data.changes[0].final,box)
  assert.doesNotMatch(JSON.stringify(response),/private|NEVER_SEND_HTML|sqlite|file:|\.temp/)
  for (const [view,png] of Object.entries(images)) {
    const value=await image({...ref,view})
    assert.equal(value.content[1].data,png.toString('base64'))
    assert.equal(value.content[1].mimeType,'image/png')
  }
  for (const params of [{session:'web'},{path:'secrets'},{draft:true},{id:foreign.id},{version:0}]) {
    assert.ok((await review(params)).isError)
  }
  assert.ok((await image({...ref,view:'../../foo'})).isError)
  await assert.rejects(call('sian_write'),/Tool sian_write not found/)
  assert.deepEqual(readFileSync(file),before)
  assert.equal(existsSync(join(dir,'preview')),false)
  writer.publish(next.id,next.revision)
  assert.ok((await image({...ref,view:'marked'})).isError)
  assert.ok((await review(ref)).isError)
  assert.throws(()=>writer.unpin(a.id,1))
  assert.equal(JSON.parse((await review()).content[0].text).version,2)
  writer.repin(a.id,1)
  assert.equal(JSON.parse((await review()).content[0].text).version,1)
  writer.unpin(a.id,1)
  assert.equal(writer.currentDiscussion(),null)
  assert.ok((await review()).isError)
  assert.ok((await image({...ref,view:'original'})).isError)
  assert.equal(writer.history().length,2)
  assert.equal(writer.get().edits[0].note,'private_draft')
})

test('existing pre-MCP pins require a fresh user selection and pagination stays scoped',{timeout:30000},async t=>{
  const dir=temp()
  const s=storage(dir,'web')
  const row=s.save({...scene,edits:Array.from({length:32},(_,i)=>change('메모 '+i,i))})
  s.publish(row.id,row.revision)
  s.close()
  const old=new DatabaseSync(join(dir,'review.sqlite'))
  old.exec('DROP TABLE mcp_access; PRAGMA user_version=1')
  old.close()
  const {review}=await connect(t,dir,'web')
  assert.ok((await review()).isError)
  const db=storage(dir,'web')
  assert.equal(db.currentDiscussion().shared,false)
  assert.equal(db.review().version,1)
  assert.ok((await review()).isError)
  db.repin(row.id,1)
  db.close()
  const page=JSON.parse((await review()).content[0].text)
  assert.equal(page.totalChanges,32)
  assert.equal(page.nextOffset,30)
  assert.ok((await review({offset:30})).isError)
  const tail=JSON.parse((await review({id:row.id,version:1,offset:page.nextOffset})).content[0].text)
  assert.equal(tail.nextOffset,null)
  assert.equal(tail.changes[0].index,31)
  assert.equal(tail.changes[1].note,'메모 31')
})

test('selected comparison MCP exposes frozen base and references only until one new pin or revocation',{timeout:30000},async t=>{
  const dir=temp(),session='board'
  const s=storage(dir,session)
  t.after(()=>s.close())
  const g=s.addComparison({title:'Compare',candidates:['original','one','two','three'].map((screen,i)=>({
    ...scene,screen,edits:[change(i===0?'unselected-private':screen)]
  }))})
  const req=()=>({group:g.id,...g})
  const {review,image}=await connect(t,dir,session)
  assert.ok((await review()).isError)
  const [other,ref,main,third]=g.items
  ref.role=third.role='reference'
  ref.note='take the menu'
  main.role='base'
  other.note='unselected-private'
  Object.assign(g,s.updateComparison(req()))
  const selection=s.publishComparison(req())
  for(const r of selection.items) s.cache(r.id,r.version,[box],images)
  const base=await review()
  assert.doesNotMatch(JSON.stringify(base),/private|NEVER_SEND_HTML|sqlite/)
  const value=JSON.parse(base.content[0].text)
  assert.deepEqual(value.comparison,selection)
  assert.equal(value.id,main.id)
  const address={id:ref.id,version:1}
  assert.equal(JSON.parse((await review(address)).content[0].text).changes[0].note,'one')
  assert.equal((await image({...address,view:'draft'})).content[1].data,images.draft.toString('base64'))
  assert.ok((await image({id:other.id,version:1,view:'marked'})).isError)
  assert.ok((await review({id:other.id,version:1})).isError)
  s.save({...ref,edits:[change('new-private')]})
  assert.doesNotMatch(JSON.stringify(await review(address)),/new-private/)
  s.repin(main.id,1)
  assert.equal(JSON.parse((await review()).content[0].text).comparison,undefined)
  assert.ok((await review(address)).isError)
  assert.ok((await image({...address,view:'draft'})).isError)
  s.unpin(main.id,1)
  assert.ok((await review()).isError)
})
