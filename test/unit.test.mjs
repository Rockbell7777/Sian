import {test} from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { home, lastBuild } from '../lib/projects.mjs'
import { storage, sessionKey } from '../lib/store.mjs'
import { dimensions, differs, move, resize, summary, movementParts } from '../web/geometry.mjs'
import { pinPosition,ghostStyle,slotNote } from '../web/scene.mjs'
import { wrapLines } from '../web/sheet.mjs'

const item={id:12, name:'제출', selector:'.operations > button.primary',note:'',box:{x:30,y:80,w:100,h:40},dx:0,dy:0,sx:1,sy:1}
const record={project:'sample',width:1280,height:800,snapshot:{html:'<p>원본</p>'},edits:[{...item,note:'버튼 배치'}]}
const tmp=join(home,'.temp','test')
mkdirSync(tmp,{recursive:true})

test('one-image handoff wraps Korean notes and unbroken tokens without splitting a grapheme',()=>{
  const segmenter=new Intl.Segmenter('ko',{granularity:'grapheme'})
  const measure=s=>[...segmenter.segment(s)].length
  assert.deepEqual(wrapLines('하나 둘 셋\n\n한글테스트',4,measure),['하나 둘','셋','','한글테스','트'])
  const emoji='👩‍💻'
  assert.deepEqual(wrapLines(emoji.repeat(3),2,measure),[emoji+emoji,emoji])
  const url='https://localhost:1234/abcdef'
  assert.equal(wrapLines(url,6,measure).join(''),url)
})

test('the preview directory contains only public build assets',()=>{
  const root=mkdtempSync(join(tmp,'build-'))
  const assets=join(root,'dist','assets')
  mkdirSync(assets,{recursive:true})
  writeFileSync(join(root,'dist','index.html'),'<main>Hello</main>')
  writeFileSync(join(root,'dist','package.json'),'{}')
  writeFileSync(join(assets,'bundle.js'),'console.log("app")')
  writeFileSync(join(assets,'.hidden.js'),'test')
  writeFileSync(join(assets,'bundle.js.map'),'{}')
  const files=lastBuild({root})
  assert.deepEqual([...files.keys()].sort(),['/assets/bundle.js','/index.html'])
  assert.ok(files.has('/index.html'))
  assert.ok(files.builtAt)
  assert.equal(files.has('/src/App.tsx'),false)
  assert.equal(files.has('/package.json'),false)
})
test('move and restore with negative offsets',()=>{
  const moved=move(item,-17,30,400,500)
  assert.deepEqual(dimensions(moved),{x:13,y:110,w:100,h:40})
  assert.equal(summary(moved),'왼쪽 17 · 아래 30')
  assert.equal(differs(move(moved,17,-30,400,500)),false)
  assert.equal(differs({...item,note:'한글 메모'}),true)
})
test('displacement labels round magnitude symmetrically without rounding saved geometry',()=>{
  const e={...item,dx:-326.1,dy:12.5}
  assert.equal(summary(e),'왼쪽 326 · 아래 13')
  assert.deepEqual(movementParts({...e,dx:-4.5,dy:-.1},'px'),['왼쪽 5px','위 1px 미만'])
  assert.equal(e.dx,-326.1)
  assert.equal(dimensions(e).y,92.5)
})
test('dragged coordinates always leave a handle inside the screen',()=>{
  const {x,y,w,h}=dimensions(move(item,-40000,7600,320,460))
  assert.ok(x+w>=24 && y<460 && h>0)
})
test('corner resize keeps the opposite corner fixed',()=>{
  const enlarged=resize(item,'nw',-50,-35)
  assert.deepEqual(dimensions(enlarged),{x:-20,y:45,w:150,h:75})
  const scaled=resize(item,'se',100,0,true)
  assert.equal(scaled.sx,scaled.sy)
  assert.equal(scaled.sx,2)
  assert.ok(dimensions(resize(item,'nw',500,600)).h>=8)
})
test('pin centers stay inside the board, away from handles and other pins',()=>{
  for (const box of [{x:285,y:-30,w:100,h:30},{x:0,y:0,w:20,h:18},
    {x:240,y:442,w:80,h:38},{x:0,y:0,w:320,h:480},{x:42,y:205,w:116,h:38}]) {
    const used=[]
    for(let i=0;i<4;i++) {
      const {x,y}=pinPosition(box,320,480,used)
      assert.ok(x>=14 && x<=306 && y>=14 && y<=466)
      for (const u of [box.x,box.x+box.w]) for (const v of [box.y,box.y+box.h]) {
        assert.ok(Math.hypot(x-u,y-v)>=34)
      }
      assert.ok(used.slice(0,i).every(p=>Math.hypot(x-p.x,y-p.y)>=28))
    }
  }
})
test('an arrow number follows the tail, outside the button the arrow points at',()=>{
  const box={x:300,y:260,w:360,h:130}
  const used=[{x:340,y:285}]
  const pin=pinPosition(box,1280,800,used,24,undefined,[[658,388],[302,262]])
  assert.ok(pin.x>658 && pin.y>388)
  assert.equal(used.length,2)
})

test('safe session keys',()=>{
  assert.equal(sessionKey('배치_1-rev'),'배치_1-rev')
  for (const s of ['','../다른','x?','a:b','a/b','x'.repeat(65)]) assert.throws(()=>sessionKey(s))
})

test('a replacement gets a separate outer ghost, never a dashed line through the label',()=>{
  const box={x:180,y:180,w:120,h:40}
  const moved={...box,y:260}
  const pin=pinPosition(box,600,400,[],24,p=>p.x<box.x)
  assert.ok(pin.x<box.x)
  const replacement={...box,x:184}
  assert.deepEqual(ghostStyle(box,moved,1,[replacement]),{outlineOffset:'8px',clipPath:'none'})
  assert.equal(ghostStyle(box,moved,.5,[replacement]).outlineOffset,'6px')
  assert.equal(ghostStyle(box,moved,1,[{...box,x:600}]).outlineOffset,'0px')
  assert.match(ghostStyle(box,{...box,x:190}).clipPath,/^path\(evenodd/)
  const edit={box,final:moved}
  assert.equal(slotNote(edit,[{final:replacement},edit]),' · 원래 자리에 1번')
  assert.equal(slotNote(edit,[{final:replacement,visible:false},edit]),'')
  assert.equal(slotNote(edit,[{final:{...box,w:800}},edit]),'')
})
test('snapshot saved once, isolated sessions and revisions survive restart',()=>{
  const dir=mkdtempSync(join(tmp,'db-'))
  const a=storage(dir,'방1'), b=storage(dir,'방2')
  try {
    const first=a.save(record)
    assert.equal(b.get(),null)
    assert.throws(()=>b.focus(first.id))
    assert.throws(()=>b.get(first.id))
    assert.throws(()=>b.save({...first,edits:[]}))
    assert.equal(a.get().edits[0].note,record.edits[0].note)
    assert.deepEqual(a.get().snapshot,record.snapshot)
    const edited=a.save({...first,edits:[move(item,7,-1,400,500)]})
    assert.equal(a.list().length,1)
    assert.equal(edited.revision,2)
    assert.throws(()=>a.save({...first,edits:[]}))
    assert.equal(a.get().edits[0].dx,7)
    const second=a.save({...record,project:'second'})
    assert.equal(a.currentId(),second.id)
    a.focus(first.id)
    assert.equal(a.list().filter(v=>v.active).length,1)
  } finally {a.close();b.close()}
  const read=storage(dir,'방1',{readOnly:true})
  try {
    assert.equal(read.get().edits[0].dy,-1)
    assert.equal(read.get().snapshot.html,record.snapshot.html)
    assert.equal(read.list().length,2)
  } finally {read.close()}
})
test('invalid drafts cannot invalidate the current one',()=>{
  const db=storage(mkdtempSync(join(tmp,'validation-')),'web')
  try {
    const {id}=db.save(record)
    assert.throws(()=>db.save({...record,edits:[item,item]}))
    assert.throws(()=>db.save({...record,width:999999}))
    assert.throws(()=>db.save({...record,edits:[{...item,sx:Infinity}]}))
    assert.throws(()=>db.save({...record,edits:[{...item,box:undefined}]}))
    assert.equal(db.currentId(),id)
  } finally { db.close() }
})

test('prepared images match the selected revision and never leak between sessions',()=>{
  const dir=mkdtempSync(join(tmp,'prepared-'))
  const db=storage(dir,'web'), other=storage(dir,'private')
  const images={original:Buffer.from('original'),draft:Buffer.from('draft'),marked:Buffer.from('marked')}
  try {
    const scene=db.save(record)
    const v1=db.publish(scene.id,scene.revision)
    db.cache(scene.id,v1.version,[item.box],images)
    const cached=db.images(scene.id,v1.version)
    assert.deepEqual(cached.bounds,[item.box])
    assert.ok(images.draft.equals(cached.images.draft))
    assert.equal(other.images(scene.id,v1.version),null)
    const newer=db.save({...scene,edits:[{...item,note:'다음 수정안'}]})
    assert.equal(db.images(newer.id,2),null)
    assert.throws(()=>db.publish(scene.id,scene.revision))
    const v2=db.publish(newer.id,newer.revision)
    db.cache(newer.id,v2.version,[item.box],{...images,draft:Buffer.from('next')})
    assert.ok(images.draft.equals(db.images(scene.id,v1.version).images.draft))
    assert.ok(Buffer.from('next').equals(db.images(scene.id,v2.version).images.draft))
    assert.equal(db.review(scene.id,v1.version).edits[0].note,record.edits[0].note)
    assert.equal(db.review().edits[0].note,'다음 수정안')
  } finally {
    db.close()
    other.close()
  }
})
