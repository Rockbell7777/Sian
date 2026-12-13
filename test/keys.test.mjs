import {test} from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {home} from '../lib/projects.mjs'
import {storage} from '../lib/store.mjs'
import {actions,commandFor,defaults,keyIssue,matchesGesture} from '../web/keymap.mjs'

test('physical shortcuts, gestures and acceleration have independent bindings',()=>{
  for (const action of actions) assert.equal(keyIssue(defaults,action.id,action.key),'')
  assert.equal(commandFor(defaults,{code:'KeyZ',key:'ㅋ',ctrlKey:true}),'undo')
  assert.equal(commandFor(defaults,{code:'KeyY',ctrlKey:true}),'redo')
  assert.equal(commandFor({...defaults,redo:'KeyG'},{code:'KeyY',ctrlKey:true}),undefined)
  assert.equal(commandFor(defaults,{code:'KeyZ',metaKey:true,shiftKey:true}),'redo')
  assert.ok(matchesGesture({ctrlKey:true},'Ctrl+Click'))
  assert.ok(!matchesGesture({ctrlKey:true,shiftKey:true},'Ctrl+Click'))
  assert.ok(!matchesGesture({ctrlKey:true},defaults.pick))
  assert.equal(keyIssue(defaults,'pick','Ctrl+Click'),'')
  assert.equal(keyIssue(defaults,'step','Ctrl+Arrows'),'')
  assert.equal(keyIssue(defaults,'ratio','Ctrl+Resize'),'')
  assert.match(keyIssue(defaults,'step','Alt+Arrows'),/상위 요소/)
  assert.match(keyIssue(defaults,'down','Shift+ArrowRight'),/10px/)
  assert.match(keyIssue(defaults,'note','Ctrl+KeyY'),/다시 실행/)
  assert.match(keyIssue(defaults,'up','Ctrl+KeyZ'),/실행 취소/)
  assert.ok(keyIssue(defaults,'up','ArrowDown'))
  for (const code of ['Ctrl+KeyV','Ctrl+KeyW','Tab','Escape','Alt+Alt+KeyB','KeyZZ','<x>',null,1]) {
    assert.ok(keyIssue(defaults,'note',code))
  }
})

test('key changes survive a restart, are shared locally and never change scene history',()=>{
  const parent=join(home,'.temp','test')
  mkdirSync(parent,{recursive:true})
  const dir=mkdtempSync(join(parent,'keys-'))
  let store=storage(dir,'one')
  try {
    assert.deepEqual(store.keymap(),defaults)
    assert.equal(store.setKey({id:'pick',binding:'Ctrl+Click'}).pick,'Ctrl+Click')
    store.close()
    const legacy=new DatabaseSync(join(dir,'review.sqlite'))
    try {legacy.exec("INSERT INTO editor_keys VALUES('self','KeyM')")} finally {legacy.close()}
    store=storage(dir,'two')
    assert.equal(Object.hasOwn(store.keymap(),'self'),false)
    assert.equal(commandFor(store.keymap(),{code:'KeyE',ctrlKey:true,altKey:true}),undefined)
    assert.throws(()=>store.setKey({id:'self',binding:'KeyM'}))
    assert.equal(store.keymap().pick,'Ctrl+Click')
    assert.equal(store.setKey({id:'note',binding:'KeyM'}).note,'KeyM')
    assert.throws(()=>store.setKey({id:'compare',binding:'KeyM'}),/메모 작성/)
    assert.throws(()=>store.setKey({id:'pick',binding:'KeyP'}))
    assert.throws(()=>store.setKey({id:'__proto__',binding:'KeyK'}))
    assert.equal(store.keymap().compare,'Space')
    assert.equal(store.setKey({id:'note',binding:defaults.note}).pick,'Ctrl+Click')
    assert.deepEqual(store.setKey({reset:true}),defaults)
    assert.deepEqual(store.keymap(),defaults)
    assert.deepEqual(store.list(),[])
    assert.equal(store.currentId(),undefined)
    assert.deepEqual(store.history(),[])
  } finally {store.close()}
})
