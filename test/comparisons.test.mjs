import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {home} from '../lib/runtime.mjs'
import {storage} from '../lib/store.mjs'
import {inspect} from '../lib/inspect.mjs'
import {comparisonInput} from '../lib/candidates.mjs'
import {compareChanges} from '../lib/reviews.mjs'
import {validAppearance} from '../web/appearance.mjs'
import {pushOffsets} from '../web/push.mjs'

const temp=()=>{
  const root=join(home,'.temp','test')
  mkdirSync(root,{recursive:true})
  return mkdtempSync(join(root,'options-'))
}
const session='options'
const scene={project:'demo',width:1280,height:800,snapshot:{html:'<body>PRIVATE_MARKUP</body>'},edits:[]}
const data=()=>['Original','Sort','Details','Compare'].map((screen,i)=>({...scene,screen,original:i===0}))
const style={text:[{slot:1,value:'<new>'}],fontSize:22,color:'#baddad',fontFamily:'system',letterSpacing:0}
const edit={id:2,selector:'#pick',name:'OK',box:{x:12,y:7,w:42,h:40},dx:0,dy:0,sx:1,sy:1,note:'important',appearance:style}
const request=g=>({group:g.id,revision:g.revision,title:g.title,items:g.items})
const create=db=>db.addComparison({title:'Inventory',candidates:data()})
const remove=(db,item,mode='scene')=>{
  const items=mode==='project'?db.list().filter(i=>i.projectKey===item.projectKey).sort((a,b)=>a.id-b.id):db.list(item.id)
  db.remove({mode,id:item.id,projectKey:item.projectKey,expected:items.map(i=>[i.id,i.revision,i.lastNumber,i.versions,i.pinned])})
}

test('comparison batch, duplicate, checkpoints and scoped, immutable selected handoff survive restart',async t=>{
  const dataDir=temp()
  let db=storage(dataDir,session)
  t.after(()=>db.close())
  const initial=create(db)
  assert.equal(initial.items.length,4)
  assert.deepEqual(initial.items.map(i=>i.base),[1,1,1,1])
  assert.equal(db.currentDiscussion(),null)
  const [o,a,b,c]=initial.items
  const changed=db.save({...b,edits:[edit]})
  const v2=db.checkpoint(b.id,changed.revision,b.screen)
  assert.equal(v2.parent,1)
  assert.equal(v2.version,2)
  assert.equal(db.currentDiscussion(),null)
  const copied=db.addComparison({group:initial.id,revision:initial.revision,copyId:b.id})
  const duplicate=copied.items.at(-1)
  assert.deepEqual(db.get(duplicate.id).edits,[edit])
  db.restore(b.id,1,changed.revision)
  assert.deepEqual(db.get(b.id).edits,[])
  assert.deepEqual(db.get(duplicate.id).edits,[edit])
  assert.deepEqual(db.get(a.id).edits,[])
  db.restore(b.id,2,db.get(b.id).revision)
  const g=db.comparison(initial.id)
  g.items[0].note='never share this original'
  g.items[2].role='base'
  g.items[2].note='use this one'
  g.items[1].role=g.items[3].role='reference'
  g.items[1].note='just the sort menu'
  g.items[3].note='just the panel'
  Object.assign(g,db.updateComparison(request(g)))
  const frozen=db.publishComparison(request(g))
  assert.deepEqual(frozen.items.map(i=>i.id),[b.id,a.id,c.id])
  assert.equal(frozen.items[0].version,2)
  assert.equal(db.currentDiscussion().id,b.id)
  assert.equal(db.sharedReview(item=>item.id,{id:c.id,version:1}),c.id)
  assert.equal(db.sharedReview(()=>assert.fail('not selected'),{id:o.id,version:1}),null)
  assert.equal(db.sharedReview(()=>assert.fail('wrong version'),{id:b.id,version:1}),null)
  g.items[1].note='later, not shared'
  db.updateComparison(request(g))
  db.save({...db.get(b.id),edits:[{...edit,note:'private new draft'}]})
  db.focusComparison(g.id)
  db.close()
  db=storage(dataDir,session)
  assert.equal(db.activeComparison(),g.id)
  assert.equal(db.comparison(g.id).items[1].note,'later, not shared')
  const render=async(record,capture)=>{
    for (const key of ['original','draft','marked']) await capture(key,Buffer.from(key+record.id))
    return record.edits.map(e=>e.box)
  }
  const result=await inspect({verb:'read',options:{},session,dataDir,render})
  assert.equal(result.id,b.id)
  assert.deepEqual(result.comparison.items.map(i=>i.note),['use this one','just the sort menu','just the panel'])
  assert.deepEqual(result.comparison.items[0].changes[0].appearance,style)
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_MARKUP|never share|later, not|private new draft/)
  for (const item of result.comparison.items) assert.equal(readFileSync(item.files.marked,'utf8'),'marked'+item.id)
  const one=await inspect({verb:'info',options:{id:String(a.id)},session,dataDir})
  assert.equal(one.comparison,undefined)
  const foreign=storage(dataDir,'other')
  try {
    assert.equal(foreign.currentDiscussion(),null)
    assert.throws(()=>foreign.comparison(g.id))
    assert.throws(()=>foreign.addComparison({group:g.id,candidates:[data()[1]]}))
    assert.throws(()=>foreign.addComparison({originalId:o.id,title:'private',candidates:[data()[1]]}))
  } finally {foreign.close()}
  db.repin(b.id,2)
  assert.equal(db.currentDiscussion().comparison,undefined)
  assert.equal(db.sharedReview(()=>assert.fail('previous grant'),{id:c.id,version:1}),null)
  db.unpin(b.id,2)
  assert.equal(db.sharedReview(()=>true),null)
})

test('batch rolls back entirely and stale selections, revisions and roles are rejected',t=>{
  const db=storage(temp(),session)
  t.after(()=>db.close())
  assert.throws(()=>db.addComparison({title:'oops',candidates:[...data(),{...scene,screen:'unusable',snapshot:{}}]}))
  assert.deepEqual(db.list(),[])
  const g=create(db)
  const old=request(g)
  assert.throws(()=>db.publishComparison(old))
  g.items[2].role=g.items[3].role='base'
  assert.throws(()=>db.updateComparison(request(g)))
  g.items[3].role='reference'
  Object.assign(g,db.updateComparison(request(g)))
  assert.throws(()=>db.updateComparison(old))
  const made=db.publishComparison(request(g))
  assert.equal(made.items.length,2)
  db.save({...g.items[3],edits:[edit]})
  assert.throws(()=>db.publishComparison(request(g)))
  assert.deepEqual(db.currentDiscussion().comparison,made)
  assert.throws(()=>db.addComparison({group:g.id,candidates:Array(10).fill({...scene,screen:'x'})}))
  assert.throws(()=>db.addComparison({group:g.id,candidates:[{...scene,width:960,screen:'x'}]}))
  remove(db,g.items[3])
  assert.equal(db.currentDiscussion(),null)
  assert.equal(db.comparison(g.id).items.length,3)
  remove(db,g.items[0],'project')
  assert.throws(()=>db.comparison(g.id))
  assert.equal(db.activeComparison(),undefined)
})

test('v4 upgrade keeps prior scene and grant, backs up, and leaves IDs and project numbering intact',t=>{
  const dir=temp(),file=join(dir,'review.sqlite')
  let db=storage(dir,session)
  const a=db.save(scene)
  db.publish(a.id,1)
  db.close()
  const old=new DatabaseSync(file)
  old.exec('DROP TRIGGER comparison_revoke; DROP TRIGGER comparison_remove; DROP TABLE comparison_reviews; DROP TABLE comparison_focus; DROP TABLE comparison_items; DROP TABLE comparisons; PRAGMA user_version=4')
  old.close()
  const legacy=storage(dir,session,{readOnly:true})
  assert.equal(legacy.currentDiscussion().id,a.id)
  assert.equal(legacy.list().length,1)
  legacy.close()
  db=storage(dir,session)
  t.after(()=>db.close())
  assert.equal(db.format,5)
  assert.equal(db.sharedReview(i=>i.id),a.id)
  const g=db.addComparison({originalId:a.id,title:'Copy',candidates:[data()[1]]})
  assert.equal(g.items[0].projectKey,db.list(a.id)[0].projectKey)
  assert.equal(g.items[0].baseProjectVersion,2)
  assert.equal(db.currentDiscussion().id,a.id)
  const backups=readdirSync(join(dir,'backups'))
  assert.equal(backups.length,1)
  const copy=new DatabaseSync(join(dir,'backups',backups[0]),{readOnly:true})
  try {assert.equal(copy.prepare('PRAGMA user_version').get().user_version,4)} finally {copy.close()}
})

test('comparison input accepts supported local paths and labels, rejects ambiguous, large and non-local requests',()=>{
  const files=['localhost:3030/a','localhost:3030/b']
  const args=comparisonInput({files,labels:['Info','Visual'],size:'390x844'})
  assert.deepEqual(comparisonInput(args),args)
  for (const options of [{files:[]},{files:files.slice(0,1)},{files:['https://example.org','localhost:5050']},
    {files,labels:['x']},{files,original:'localhost:8',originalId:2},{files,originalId:'bad'},
    {files,project:'z',newTitle:'x'},{files,size:'800x0'},{files,group:'wrong'},
    {files:Array(13).fill('localhost:8')},{files,name:'bad\nlabel'}]) assert.throws(()=>comparisonInput(options))
})

test('appearance accepts plain text and bounded properties only. Version diffs report style-only changes',()=>{
  assert.ok(validAppearance(style))
  for(const bad of [{},{color:'url(a)'},{backgroundColor:'red'},{fontSize:-1},{fontWeight:951},{letterSpacing:NaN},
    {fontFamily:'url(a)'},{text:[{slot:0,value:4}]},{text:[{slot:2,value:'A'},{slot:2,value:'B'}]},{width:20},{text:'x'}]) {
    assert.ok(!validAppearance(bad))
  }
  const v1={id:1,version:1,edits:[edit]},v2={id:1,version:2,edits:[{...edit,appearance:{color:'#777777'}}]}
  const [diff]=compareChanges(v1,v2).changes
  assert.deepEqual(diff.before.appearance,style)
  assert.equal(diff.after.appearance.color,'#777777')
})

test('push is reversible, bounded, chain-aware and leaves pre-existing overlaps alone',()=>{
  const box=x=>({x,y:10,w:40,h:32})
  const neighbors=[{id:3,box:box(120)},{id:2,box:box(65)},{id:4,box:box(12)}]
  const bounds={x:0,y:0,w:220,h:70}
  assert.deepEqual(pushOffsets(box(10),box(42),neighbors,bounds),[{id:2,dx:23,dy:0},{id:3,dx:14,dy:0}])
  assert.deepEqual(pushOffsets(box(10),box(10),neighbors,bounds),[])
  assert.equal(pushOffsets(box(10),box(30),[{id:2,box:box(60)}],{...bounds,w:100,h:42}),null)
})
