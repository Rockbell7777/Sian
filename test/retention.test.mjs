import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {home} from '../lib/projects.mjs'
import {storage} from '../lib/store.mjs'

function setup(t) {
  const root=join(home,'.temp','test')
  mkdirSync(root,{recursive:true})
  const dir=mkdtempSync(join(root,'cleanup-'))
  const store=storage(dir,'one')
  const sql=new DatabaseSync(join(dir,'review.sqlite'))
  t.after(()=>{sql.close();store.close()})
  const create=(track={})=>store.save({project:'demo',width:900,height:600,snapshot:{html:'<h1>1</h1>'},edits:[],track})
  const add=(id,n)=>{
    const {revision}=store.save({...store.get(id),view:{scrollX:0,scrollY:n,scroll:[]}})
    const v=store.publish(id,revision)
    store.cache(id,v.version,[],{original:Buffer.alloc(150000),draft:Buffer.alloc(70000),marked:Buffer.alloc(80000)})
    return v
  }
  const age=()=>sql.exec("UPDATE versions SET created='2020-01-01T00:00:00.000Z'")
  return {store,sql,create,add,age,dir}
}
test('retention stays opt in, rechecks concurrent pins, protects bases, results, drafts, backups and other sessions',t=>{
  const {store:s,sql,age,create,add,dir}=setup(t)
  const a=create()
  for (let i=1;i<=6;i++) add(a.id,i)
  const b=create({resultOf:{id:a.id,version:2}})
  add(b.id,9)
  s.keep(a.id,3,true)
  const dirty=s.save({...s.get(a.id),view:null})
  s.restore(a.id,4,dirty.revision)
  s.repin(a.id,5)
  age()
  assert.equal(s.cleanupOnOpen(),null)
  const draft=s.get(a.id)
  const rules={days:30,mb:0}
  const first=s.planCleanup(rules)
  assert.deepEqual(first.items.map(i=>i.version),[1])
  const other=storage(dir,'two')
  t.after(()=>other.close())
  assert.equal(other.planCleanup(rules).items.length,0)
  s.keep(a.id,1,true)
  assert.throws(()=>s.applyCleanup(first),/바뀌/)
  assert.throws(()=>s.planCleanup({days:-1,mb:0}))
  assert.throws(()=>s.applyCleanup({rules}))
  assert.equal(s.cleanupOnOpen(),null)
  assert.equal(s.applyCleanup(s.planCleanup(rules)).count,0)
  assert.equal(other.cleanupOnOpen(),null)
  s.keep(a.id,1,false)
  assert.equal(s.cleanupOnOpen().count,1)
  assert.equal(s.cleanupOnOpen().count,0)
  assert.deepEqual(s.get(a.id),draft)
  assert.equal(s.history(a.id).length,6)
  assert.equal(s.history(b.id).at(-1).resultOf,2)
  assert.equal(s.currentDiscussion().version,5)
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[])
})
test('capacity prunes oldest first, does not recycle numbers or delete within 24h, and can be disabled',t=>{
  const {store:s,create,age,add,dir}=setup(t)
  const {id}=create()
  for(let i=1;i<=6;i++) add(id,i)
  const limits={days:0,mb:1}
  assert.equal(s.planCleanup(limits).items.length,0)
  age()
  const plan=s.planCleanup(limits)
  assert.deepEqual(plan.items.map(i=>i.version),[1,2,3])
  assert.equal(s.applyCleanup(plan).count,3)
  assert.equal(s.planCleanup(limits).total,plan.remaining)
  assert.equal(add(id,7).projectVersion,7)
  age()
  const reopened=storage(dir,'one')
  t.after(()=>reopened.close())
  assert.equal(reopened.cleanupOnOpen().count,1)
  reopened.applyCleanup(reopened.planCleanup({mb:0,days:0}))
  assert.equal(s.cleanupOnOpen(),null)
})
