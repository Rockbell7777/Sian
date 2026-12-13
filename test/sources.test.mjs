import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {home} from '../lib/projects.mjs'
import {storage} from '../lib/store.mjs'
import {availableSources,editorOrigin,loadSource,parseSource} from '../lib/sources.mjs'

const tmp=join(home,'.temp','test')
await mkdir(tmp,{recursive:true})

test('only explicit local web pages may be registered',async()=>{
  for (const url of ['localhost:5173','127.0.0.1:8080/start.html','http://[::1]:3000/a#top','https://localhost:8443']) {
    const entry=parseSource(url)
    assert.equal(entry.kind,'url')
    const preview=await loadSource(entry)
    assert.notEqual(preview.origin,editorOrigin)
    assert.notEqual(preview.origin,preview.upstream)
    assert.equal(new URL(preview.href).origin,preview.origin)
    assert.equal(new URL(preview.href).pathname,new URL(entry.location).pathname)
    assert.equal(preview.upstream,new URL(entry.location).origin)
  }
  for (const value of ['', 'http://localhost:0','http://localhost:1234/?token=test','http://localhost:3000/#token=example',
    'https://localhost.example.org','http://localhost@other.net','https://example.org/page.html','//server/a.html',
    'http://127.1','http://127.0.0.1:8080@others.test/','file://server/doc.html','file:///index.html',
    'page.html.js', 'https://editor.sian.invalid/', 'https://user:password@localhost/', 'data:text/html,hello']) {
    assert.throws(()=>parseSource(value),undefined,value)
  }
  await assert.rejects(loadSource({...parseSource('localhost:3000'),location:'localhost:3001'}))
})

test('the static preview serves only the requested HTML file and nearby public assets',async()=>{
  const dir=await mkdtemp(join(tmp,'html-'))
  const file=join(dir,'한 장면.html')
  const html='<h1>sample</h1>'
  await writeFile(file,html)
  await writeFile(join(dir,'다른.html'),'<body>separate document</body>')
  await writeFile(join(dir,'app.CSS'),'body{margin:0}')
  await writeFile(join(dir,'private.json'),'{}')
  await writeFile(join(dir,'.hidden.js'),'/* hidden */')
  const source=parseSource(file)
  assert.deepEqual(parseSource(pathToFileURL(file).href),source)
  const preview=await loadSource(source)
  assert.equal((await preview.file(new URL(preview.href).pathname)).body.toString(),html)
  assert.match((await preview.file('/app.CSS')).contentType,/css/)
  for (const path of ['/다른.html','/private.json','/.hidden.js','/%2e%2e/app.CSS','/..%5capp.CSS','//app.CSS','/app.CSS:extra.js','/not%valid.css']) {
    assert.equal(await preview.file(path),undefined,path)
  }
})

test('recent inputs stay local to the chosen session and survive a restart',async()=>{
  const dir=await mkdtemp(join(tmp,'recent-'))
  const a=storage(dir,'one'), b=storage(dir,'two')
  const url=parseSource('localhost:3000')
  try {
    a.remember(url)
    a.remember(url)
    assert.equal(a.sources().length,1)
    assert.deepEqual(b.sources(),[])
    b.forget(url.key)
    assert.equal(availableSources(a,[]).get(url.key).location,url.location)
  } finally {a.close();b.close()}
  const reopened=storage(dir,'one')
  try {
    assert.equal(reopened.sources()[0].key,url.key)
    reopened.forget(url.key)
    assert.deepEqual(reopened.sources(),[])
  } finally {reopened.close()}
})
