import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {gzipSync} from 'node:zlib'
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {home} from '../lib/projects.mjs'
import {storage} from '../lib/store.mjs'
import {prepareImages} from '../lib/reviews.mjs'

const makeRoot=()=>{
  const root=join(home,'.temp','test')
  mkdirSync(root,{recursive:true})
  return mkdtempSync(join(root,'버전 폴더-'))
}
const box={x:12,y:18,w:60,h:48}
const element=(note,dy=5)=>({id:13,name:'다음',selector:'button.next',dx:0,dy,sx:1,sy:1,box,note})
const scene={project:'demo',width:390,height:844,snapshot:{html:'<html>sample-only</html>',warnings:[]},edits:[element('첫 버전')]}
const images=(suffix='')=>({original:Buffer.from('원본'),draft:Buffer.from('변경'+suffix),marked:Buffer.from('표시'+suffix)})
test('view-only changes, distinct originals and restoration stay versioned',t=>{
  const db=storeFor(t)
  const a=db.save(scene)
  const top=db.publish(a.id,a.revision)
  db.cache(a.id,top.version,[box],images())
  const view={scrollX:0,scrollY:240,scroll:[[4,10,50]]}
  const b=db.save({...a,edits:scene.edits,view})
  assert.ok(db.list()[0].dirty)
  assert.equal(db.review().view,null)
  const bottom=db.publish(b.id,b.revision)
  assert.equal(bottom.version,2)
  assert.ok(db.publish(b.id,b.revision).reused)
  const original=Buffer.from('스크롤한 위치')
  db.cache(b.id,2,[box],{...images('2'),original})
  assert.deepEqual(db.review().view,view)
  assert.ok(images().original.equals(db.images(a.id,1).images.original))
  assert.ok(original.equals(db.images(b.id,2).images.original))
  assert.ok(original.equals(db.sharedReview((_,details,picture)=>picture('original',1024)).png))
  db.restore(b.id,1,b.revision)
  assert.equal(db.get().view,null)
  assert.deepEqual(db.review().view,view)
  assert.throws(()=>db.save({...db.get(),view:{...view,scroll:[[2,Infinity,2]]}}))
})
function storeFor(t,root=makeRoot(),session='web') {
  const store=storage(root,session)
  t.after(()=>store.close())
  return store
}

test('only an explicit discussion request changes what a default read returns',t=>{
  const db=storeFor(t)
  const a=db.save(scene)
  assert.equal(db.currentDiscussion(),null)
  assert.equal(db.review(),null)
  const v1=db.publish(a.id,a.revision)
  assert.equal(v1.title,'다음')
  assert.equal(v1.pinned,true)
  assert.equal(v1.reused,false)
  assert.equal(db.publish(a.id,a.revision).reused,true)
  assert.equal(db.history(a.id).length,1)
  assert.equal(db.list()[0].dirty,false)
  const next=db.save({...a,edits:[element('아직 토론 안 함')]})
  assert.equal(db.list()[0].dirty,true)
  const b=db.save({...scene,project:'other',edits:[]})
  assert.equal(db.currentId(),b.id)
  assert.equal(db.review().edits[0].note,'첫 버전')
  assert.equal(db.review(b.id),null)
  db.focus(a.id)
  assert.throws(()=>db.publish(a.id,a.revision))
  const v2=db.publish(a.id,next.revision)
  assert.equal(v2.version,2)
  assert.equal(v2.parent,1)
  db.rename(a.id,2,'   대안 B   ')
  assert.equal(db.review().title,'대안 B')
  assert.throws(()=>db.rename(a.id,2,'x'.repeat(81)))
  assert.equal(db.review().title,'대안 B')
  db.publish(b.id,b.revision)
  assert.equal(db.review().id,b.id)
  assert.equal(db.review(a.id).version,2)
  db.repin(a.id,1)
  assert.equal(db.review().version,1)
  assert.equal(db.currentId(),b.id)
  assert.equal(db.get(a.id).edits[0].note,'아직 토론 안 함')
})

test('restore protects a dirty working copy, branches from a chosen ancestor and does not publish backups',t=>{
  const db=storeFor(t)
  const a=db.save(scene)
  db.publish(a.id,a.revision)
  const b=db.save({...a,edits:[element('두번째')]})
  db.publish(b.id,b.revision)
  const c=db.save({...b,edits:[element('쓰다 만 메모')]})
  assert.throws(()=>db.restore(a.id,1,b.revision))
  assert.equal(db.history().length,2)
  assert.equal(db.restore(a.id,1,c.revision).backup,3)
  assert.equal(db.review().version,2)
  assert.equal(db.get().edits[0].note,'첫 버전')
  assert.equal(db.history(a.id)[0].kind,'backup')
  assert.equal(db.history(a.id,{discussionsOnly:true}).length,2)
  assert.throws(()=>db.review(a.id,3))
  assert.throws(()=>db.repin(a.id,3))
  const d=db.save({...db.get(),edits:[element('갈라진 버전')]})
  assert.equal(db.publish(a.id,d.revision).version,4)
  assert.equal(db.review().parent,1)
  assert.equal(db.restore(a.id,3,d.revision).backup,null)
  assert.equal(db.get().edits[0].note,'쓰다 만 메모')
  assert.equal(db.review().version,4)
  assert.equal(db.review(a.id,1).edits[0].note,'첫 버전')
})

test('render failure or a concurrent save does not replace a pinned snapshot',async t=>{
  const dir=makeRoot()
  const db=storeFor(t,dir)
  const peer=storeFor(t,dir)
  const a=db.save(scene)
  const v1=db.publish(a.id,a.revision)
  await assert.rejects(prepareImages(db,v1,async()=>{throw Error('artificial interruption')}))
  assert.equal(peer.review().version,1)
  assert.equal(peer.currentDiscussion().ready,false)
  await prepareImages(db,v1,async(record,put)=>{
    const b=peer.save({...a,edits:[]})
    peer.publish(a.id,b.revision)
    assert.equal(record.edits[0].note,'첫 버전')
    for(const [k,v] of Object.entries(images())) await put(k,v)
    return [box]
  })
  assert.equal(db.currentDiscussion().version,2)
  assert.equal(db.versionMeta(a.id,1).ready,true)
  assert.equal(db.versionMeta(a.id,2).ready,false)
  assert.equal(db.images(a.id,2),null)
  assert.throws(()=>db.cache(a.id,2,[box],images()))
  db.cache(a.id,2,[],images('2'))
  assert.deepEqual(db.images(a.id,1).bounds,[box])
  assert.ok(images('2').draft.equals(db.images(a.id,2).images.draft))
  const reader=new DatabaseSync(join(dir,'review.sqlite'),{readOnly:true})
  try {
    assert.equal(reader.prepare('SELECT COUNT(*) AS n FROM originals').get().n,1)
  } finally {reader.close()}
})

test('session checks cover all history operations including local recovery copies',t=>{
  const dir=makeRoot()
  const a=storeFor(t,dir), b=storeFor(t,dir,'other')
  const {id,revision}=a.save(scene)
  a.publish(id,revision)
  assert.deepEqual(b.history(),[])
  assert.equal(b.currentDiscussion(),null)
  for (const operation of [()=>b.review(id,1),()=>b.repin(id,1),()=>b.restore(id,1,revision),
    ()=>b.publish(id,revision),()=>b.cache(id,1,[box],images()),()=>b.rename(id,1,'2')]) assert.throws(operation)
  assert.equal(b.images(id,1),null)
  assert.equal(a.review().edits[0].note,'첫 버전')
})

test('legacy upgrade preserves scenes and only pairs handoffs with matching edits',()=>{
  const dir=makeRoot()
  const path=join(dir,'review.sqlite')
  const old=new DatabaseSync(path)
  old.exec(`CREATE TABLE scenes (id INTEGER PRIMARY KEY,scope TEXT,project TEXT,width INTEGER,height INTEGER,created TEXT,updated TEXT,snapshot BLOB,edits TEXT,revision INTEGER);
    CREATE TABLE focus (scope TEXT PRIMARY KEY,scene_id INTEGER);
    CREATE TABLE handoff (scope TEXT PRIMARY KEY,scene_id INTEGER,revision INTEGER,bounds TEXT,original BLOB,draft BLOB,marked BLOB);`)
  for (const [id,scope,rev] of [[1,'web',1],[2,'stale',2]]) {
    old.prepare('INSERT INTO scenes VALUES (?,?,?,?,?,?,?,?,?,?)').run(id,scope,'demo',390,844,'2026','2026',gzipSync(JSON.stringify(scene.snapshot)),JSON.stringify(scene.edits),rev)
    old.prepare('INSERT INTO focus VALUES (?,?)').run(scope,id)
    old.prepare('INSERT INTO handoff VALUES (?,?,?,?,?,?,?)').run(scope,id,1,JSON.stringify([box]),...Object.values(images()))
  }
  old.close()
  const before=readFileSync(path)
  const reader=storage(dir,'web',{readOnly:true})
  assert.equal(reader.list().length,1)
  assert.throws(()=>reader.review(),/보관함/)
  reader.close()
  assert.deepEqual(readFileSync(path),before)
  const backups=join(dir,'backups')
  assert.equal(existsSync(backups),false)
  for (let i=0;i<2;i++) {
    const db=storage(dir,'web'), stale=storage(dir,'stale')
    try {
      assert.equal(db.history().length,1)
      assert.equal(db.review().edits[0].note,'첫 버전')
      assert.equal(db.currentDiscussion().ready,true)
      assert.deepEqual(db.review().snapshot,scene.snapshot)
      assert.ok(images().marked.equals(db.images(1,1).images.marked))
      assert.equal(stale.currentDiscussion(),null)
      assert.equal(stale.get().revision,2)
      assert.equal(stale.list()[0].id,2)
    } finally {db.close();stale.close()}
  }
  const check=new DatabaseSync(path,{readOnly:true})
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM handoff').get().n,2)
  check.close()
  const files=readdirSync(backups)
  assert.equal(files.length,1)
  assert.match(files[0],/^review-before-v4-.*\.sqlite$/)
  const copy=new DatabaseSync(join(backups,files[0]),{readOnly:true})
  try {
    assert.equal(copy.prepare('PRAGMA user_version').get().user_version,0)
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM scenes').get().n,2)
    assert.equal(copy.prepare('SELECT edits FROM scenes WHERE id=1').get().edits,JSON.stringify(scene.edits))
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM handoff').get().n,2)
  } finally {copy.close()}
})

test('new libraries and unsupported formats are untouched by backup, failures leave old data intact',()=>{
  const dir=makeRoot()
  storage(dir,'web').close()
  assert.equal(existsSync(join(dir,'backups')),false)
  const path=join(dir,'review.sqlite')
  const db=new DatabaseSync(path)
  db.exec('PRAGMA user_version=99')
  db.close()
  assert.throws(()=>storage(dir,'web'),/최근 형식/)
  assert.equal(existsSync(join(dir,'backups')),false)
  const legacy=new DatabaseSync(path)
  legacy.exec('PRAGMA user_version=2')
  legacy.close()
  const before=readFileSync(path)
  writeFileSync(join(dir,'backups'),'keep')
  assert.throws(()=>storage(dir,'web'),/백업/)
  assert.equal(readFileSync(join(dir,'backups'),'utf8'),'keep')
  assert.deepEqual(readFileSync(path),before)
})

test('CLI reads are explicit, stable, scoped, and usable with the GUI closed',()=>{
  const dir=makeRoot()
  const cli=(...args)=>spawnSync(process.execPath,[join(home,'review.mjs'),...args,'--json'],{
    cwd:dir,encoding:'utf8',env:{...process.env,SIAN_DATA_DIR:dir},timeout:8000
  })
  function json(...args) {
    const r=cli(...args)
    assert.ifError(r.error)
    assert.equal(r.status,0,r.stderr)
    return JSON.parse(r.stdout)
  }
  assert.deepEqual(json('list'),[])
  const db=storage(dir,'web')
  const a=db.save(scene)
  assert.notEqual(cli('info').status,0)
  db.publish(a.id,a.revision)
  db.cache(a.id,1,[box],images())
  const b=db.save({...a,edits:[element('둘',9)]})
  db.publish(a.id,b.revision)
  db.cache(a.id,2,[box],images('2'))
  db.save({...b,edits:[element('공유 전')]})
  db.close()
  const before=readFileSync(join(dir,'review.sqlite'))
  const selected=json('read')
  assert.equal(selected.version,2)
  assert.equal(selected.changes[0].note,'둘')
  assert.equal(selected.changes[0].final.x,12)
  assert.equal(json('info','--draft').changes[0].note,'공유 전')
  assert.equal(json('history','--id','1').length,2)
  const first=json('read','--id','1','--version','1')
  assert.equal(first.changes[0].note,'첫 버전')
  assert.notEqual(first.files.draft,selected.files.draft)
  assert.ok(images().draft.equals(readFileSync(first.files.draft)))
  assert.ok(images('2').draft.equals(readFileSync(selected.files.draft)))
  assert.equal(json('diff').changes[0].before.dy,5)
  assert.equal(json('diff').changes[0].after.dy,9)
  assert.equal(json('history','--session','새방').length,0)
  const alternate=join(dir,'다른 보관함')
  assert.equal(json('connect','--data-dir',alternate).mcpServers.sian.env.SIAN_DATA_DIR,alternate)
  for (const args of [['info','--session','새방'],['info','--id','0'],['read','--version','abc'],['info','--draft','--version','1']]) {
    assert.notEqual(cli(...args).status,0)
  }
  assert.deepEqual(readFileSync(join(dir,'review.sqlite')),before)
})
