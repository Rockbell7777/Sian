import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve,posix} from 'node:path'
import {Client} from '@modelcontextprotocol/client'
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {home,version} from '../lib/runtime.mjs'
import {storage} from '../lib/store.mjs'
import {start,privateFile,dist,stem,sourceZip,sourceFiles,releaseDocs,exeName,sha} from '../tools/distribution.mjs'

const root=start('release')
console.log('Testing extracted packages at',root)
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const sums=new Map(readFileSync(join(dist,'SHA256SUMS.txt'),'utf8').trim().split(/\r?\n/).map(line=>{
  const [hash,name]=line.split('  ')
  assert.match(hash,/^[a-f0-9]{64}$/)
  return [name,hash]
}))
const binary=stem+'/'+exeName
assert.deepEqual([...sums.keys()].sort(),[stem+'.zip',stem+'.mcpb',sourceZip,binary].sort())
for (const [file,hash] of sums) assert.equal(sha(join(dist,file)),hash,file)
assert.equal(json(join(dist,'build.json')).digest,sums.get(binary))

// Accept only the named entries of our own distribution. Use .NET to also
// test the UTF-8 names on the target OS, including the Korean source launcher.
function unpack(archive,name,files) {
  const target=join(root,name)
  mkdirSync(target)
  assert.ok(files.every(path=>!privateFile(path) && !path.includes('..') && !/^\/|[\\:]/.test(path)))
  const names=join(root,name+'.json')
  writeFileSync(names,JSON.stringify(files))
  const script=[
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$wanted = Get-Content -Raw -Encoding UTF8 -LiteralPath $env:SIAN_MANIFEST | ConvertFrom-Json',
    '$zip = [IO.Compression.ZipFile]::OpenRead($env:SIAN_ZIP)',
    'try {',
    '  if ($zip.Entries.Count -ne $wanted.Count) {throw ("Unexpected number of files in " + $env:SIAN_ZIP)}',
    '  foreach ($item in $zip.Entries) {',
    '    if ($wanted -cnotcontains $item.FullName) {throw $item.FullName}',
    '    $file = [IO.Path]::Combine($env:SIAN_DEST, $item.FullName)',
    '    $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))',
    '    [IO.Compression.ZipFileExtensions]::ExtractToFile($item, $file, $false)',
    '  }',
    '} finally { $zip.Dispose() }'
  ].join('\n')
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{
    cwd:root,env:{...process.env,SIAN_MANIFEST:names,SIAN_ZIP:join(dist,archive),SIAN_DEST:target},
    timeout:60000,windowsHide:true,stdio:'inherit'
  })
  for (const file of files) assert.ok(existsSync(join(target,file)),file)
  return target
}
const notice='THIRD-PARTY-NOTICES.txt'
const app=unpack(stem+'.zip','앱 경로',[exeName,...releaseDocs,notice])
const source=unpack(sourceZip,'source',sourceFiles)
const extension=unpack(stem+'.mcpb','확장 폴더',['manifest.json','server/'+exeName,'README.md','LICENSE',notice])
for (const dir of [source,app,extension]) assert.equal(sha(join(dir,'LICENSE')),sha(join(home,'LICENSE')))
assert.equal(json(join(dist,'build.json')).hashes.LICENSE,sha(join(home,'LICENSE')))
for (const file of sourceFiles) assert.equal(sha(join(source,file)),sha(join(home,file)),file)
for (const file of releaseDocs) assert.equal(sha(join(app,file)),sha(join(home,file)),file)
// Public docs must be usable from a just-unpacked archive. Check the
// packaged file list as well as links to examples that could be missing.
function checkDocs(base,files) {
  for (const file of files.filter(f=>f.endsWith('.md'))) {
    const content=readFileSync(join(base,file),'utf8')
    for (const [,href] of content.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(?:https:\/\/|#)/.test(href)) continue
      const link=posix.join(posix.dirname(file),href.split('#')[0])
      assert.ok(files.includes(link),file+' links to missing '+link)
    }
  }
}
checkDocs(source,sourceFiles)
checkDocs(app,releaseDocs)
checkDocs(extension,['README.md'])
for (const file of sourceFiles.filter(f=>!(/\.(?:png|ico|gif)$/i.test(f)))) {
  const contents=readFileSync(join(source,file),'utf8').replaceAll('\\','/').toLowerCase()
  assert.ok(!contents.includes(home.replaceAll('\\','/').toLowerCase()),'local path in '+file)
}
console.log('OK documentation links and portable source files')
assert.equal(sha(join(extension,'README.md')),sha(join(home,'docs/CONNECT.ko.md')))
assert.equal(sha(join(app,notice)),sha(join(extension,notice)))
assert.ok(readFileSync(join(app,notice),'utf8').includes('Copyright Node.js contributors'))
const manifest=json(join(extension,'manifest.json'))
assert.equal(manifest.version,version)
assert.equal(manifest.server.type,'binary')
assert.equal(manifest.server.entry_point,'server/'+exeName)
assert.deepEqual(manifest.compatibility.platforms,['win32'])
const {command,args}=manifest.server.mcp_config
assert.equal(command,'${__dirname}/server/'+exeName)
assert.deepEqual(args,['mcp','--session','web'])
const program=resolve(command.replace('${__dirname}',()=>extension))
for (const file of [join(app,exeName),program]) assert.equal(sha(file),sums.get(binary))
console.log('OK checksums, exact allowlists, package content and Windows binaries')

const local=join(root,'local')
const env={LOCALAPPDATA:local,SIAN_RUNTIME_DIR:join(root,'runtime'),PATH:join(process.env.SystemRoot,'System32')}
const box=join(local,'Sian','data')
function cli(...args) {
  const vars={...process.env,...env}
  delete vars.SIAN_DATA_DIR
  delete vars.SIAN_EXE
  return JSON.parse(execFileSync(join(app,exeName),[...args,'--json'],{
    cwd:app,env:vars,windowsHide:true,encoding:'utf8',timeout:30000
  }))
}
assert.equal(cli('version').version,version)
assert.equal(cli('connect').mcpServers.sian.env.SIAN_DATA_DIR,box)
assert.deepEqual(cli('sources').map(x=>x.key),['demo'])
assert.deepEqual(cli('history'),[])
assert.equal(existsSync(box),false)

const client=new Client({name:'sian-package-test',version})
const transport=new StdioClientTransport({command:program,args,env,cwd:extension,stderr:'pipe'})
const call=(name,args={})=>client.callTool({name,arguments:args})
try {
  await client.connect(transport)
  assert.deepEqual((await client.listTools()).tools.map(t=>t.name).sort(),manifest.tools.map(t=>t.name).sort())
  assert.ok((await call('sian_review')).isError)
  assert.equal(existsSync(box),false)
  const img=readFileSync(join(source,'docs/layout.png'))
  const db=storage(box,'web')
  try {
    const scene=db.save({project:'demo',width:img.readUInt32BE(16),height:img.readUInt32BE(20),
      snapshot:{html:'<html></html>'},edits:[]})
    const {id,version:v}=db.publish(scene.id,scene.revision,'패키지 확인')
    db.cache(id,v,[],{original:img,draft:img,marked:img})
    assert.equal(cli('info').id,id)
    const item=JSON.parse((await call('sian_review')).content[0].text)
    assert.equal(item.title,'패키지 확인')
    assert.equal(item.id,id)
    const response=await call('sian_image',{id,version:v,view:'marked'})
    assert.ok(img.equals(Buffer.from(response.content[1].data,'base64')))
    db.unpin(id,v)
    assert.ok((await call('sian_review')).isError)
    assert.ok((await call('sian_image',{id,version:v,view:'marked'})).isError)
  } finally {db.close()}
} finally {await client.close()}
console.log('OK bundled desktop and extension share the default library with no Node installation or SIAN_DATA_DIR')
console.log('OK selected PNG retrieved through the packaged MCP server, then revoked without restarting')
