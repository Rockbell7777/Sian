import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {mkdirSync,mkdtempSync,copyFileSync,readFileSync,readdirSync,writeFileSync,existsSync} from 'node:fs'
import {basename,dirname,join,relative} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {home,version,brand} from '../lib/runtime.mjs'
import {storage} from '../lib/store.mjs'
import {csc,dist,stem,exeName,privateFile,sha} from '../tools/distribution.mjs'
import {checkIcon} from './window-icons.mjs'

assert.equal(process.platform,'win32')
mkdirSync(join(home,'.temp'),{recursive:true})
const folder=mkdtempSync(join(home,'.temp','win-'))
const install=join(folder,'한글 공백 & Sian')
mkdirSync(install)
const exe=join(install,exeName)
copyFileSync(join(dist,stem,exeName),exe)
const receipt=JSON.parse(readFileSync(join(dist,'build.json'),'utf8'))
assert.equal(receipt.digest,sha(exe))
assert.equal(receipt.version,version)
const env={...process.env,SIAN_DATA_DIR:join(folder,'시안 보관함'),SIAN_RUNTIME_DIR:join(folder,'runtime'),
  PATH:join(process.env.SystemRoot,'system32')}
delete env.SIAN_EXE
const launchOptions={cwd:install,env,encoding:'utf8',windowsHide:true,timeout:25000}
function run(...args) {
  const result=spawnSync(exe,args,launchOptions)
  // A launcher can exit successfully while a descendant still holds its
  // pipes, so a timed-out synchronous caller may see both status 0 and error.
  assert.ifError(result.error)
  assert.equal(result.status,0,String(result.error||result.stderr))
  return result.stdout.trim()
}
const json=(...args)=>JSON.parse(run(...args,'--json'))
console.log('Testing isolated binary at',folder)
const first=Array.from({length:2},()=>spawn(exe,['version','--json'],launchOptions))
await Promise.all(first.map(async child=>{
  let out='',err=''
  child.stdout.on('data',s=>out+=s)
  child.stderr.on('data',s=>err+=s)
  const [status]=await once(child,'close')
  assert.equal(status,0,err)
  assert.deepEqual(JSON.parse(out),{version})
}))
const cache=join(env.SIAN_RUNTIME_DIR,receipt.hash.slice(0,20))
assert.equal(readdirSync(env.SIAN_RUNTIME_DIR).length,1)
assert.equal(readFileSync(join(cache,'.ready'),'utf8'),receipt.hash)
const files=readdirSync(cache,{recursive:true,withFileTypes:true}).filter(e=>e.isFile() && e.name!=='.ready')
  .map(e=>relative(cache,join(e.parentPath,e.name)).replaceAll('\\','/'))
assert.deepEqual(files.sort(),receipt.files.sort())
assert.ok(files.every(name=>!privateFile(name)))
for (const name of files) assert.equal(sha(join(cache,name)),receipt.hashes[name],name)
console.log('OK verified '+files.length+' embedded files against their pre-build hashes')
assert.equal(sha(join(cache,'LICENSE.node.txt')),receipt.license)
assert.equal(sha(join(cache,'LICENSE')),sha(join(home,'LICENSE')))
assert.equal(run('--version'),version)
assert.ok(run('--help').includes(exeName))
const guide=run('--guide')
assert.match(guide,/open demo/)
assert.match(guide,/홈과 보관함에서 화면을 바로/)
assert.ok(guide.includes("& '"+exe+"' open "))
assert.ok(guide.includes("--json --data-dir '"+env.SIAN_DATA_DIR+"'"))
assert.equal(json('capabilities').version,version)
assert.equal(JSON.parse(run('--capabilities')).window,'WebView2')
assert.deepEqual(json('sources').map(x=>x.key),['demo'])
assert.deepEqual(json('list'),[])
assert.equal(existsSync(env.SIAN_DATA_DIR),false)
const session='프론트_검토'
const match=JSON.parse(run('connect','--session',session)).mcpServers.sian
assert.deepEqual(match,{command:exe,env:{SIAN_DATA_DIR:env.SIAN_DATA_DIR},args:['mcp','--session',session]})
const alternate=join(folder,'다른 보관함')
const isolated=JSON.parse(run('connect','--format','stdio','--session',session,'--data-dir',alternate))
assert.deepEqual(isolated,{...match,env:{SIAN_DATA_DIR:alternate}})
assert.equal(existsSync(alternate),false)
assert.ok(run('connect','--format','codex').includes('mcp_servers.sian'))
console.log('OK standalone, no Node on PATH, concurrent cold starts, no personal files, paths and sessions')
const db=storage(env.SIAN_DATA_DIR,session)
const note='버튼을 옮겨 봤어요'
try {
  const record=db.save({project:'demo',width:640,height:480,snapshot:{
    html:'<!doctype html><html data-sian="0"><body data-sian="1"><button data-sian="2" id="example" style="width:120px;height:36px">같이 보기</button></body></html>',
    scrollX:0,scrollY:0,dialogs:[],scroll:[],warnings:[]},
    edits:[{id:2,selector:'#example',name:'같이 보기',note,dx:92,dy:38,sx:1,sy:1,box:{x:8,y:8,w:120,h:36}}]})
  db.publish(record.id,record.revision)
} finally {db.close()}
const result=json('read','--session',session)
assert.equal(result.version,1)
assert.equal(result.changes[0].note,note)
assert.equal(result.changes[0].final.x,100)
for (const file of Object.values(result.files)) {
  assert.ok(file.startsWith(env.SIAN_DATA_DIR))
  const png=readFileSync(file)
  assert.equal(png.readUInt32BE(16),640)
  assert.equal(png.readUInt32BE(20),480)
}
assert.notEqual(sha(result.files.original),sha(result.files.marked))
assert.deepEqual(json('history'),[])
console.log('OK portable CLI and bundled browser renderer generate versioned PNGs with Editor closed')
const test=spawnSync(process.execPath,['--test','--test-isolation=none','test/mcp.test.mjs'],{
  cwd:home,env:{...process.env,SIAN_RUNTIME_DIR:env.SIAN_RUNTIME_DIR,SIAN_TEST_EXE:exe},timeout:80000,windowsHide:true,stdio:'inherit'
})
assert.equal(test.status,0,'stdio checks failed')

if (process.argv.includes('--window')) {
  const sample=join(install,'테스트 & 둘째 장면 '+basename(folder)+'.html')
  const body='<!doctype html><meta charset="utf-8"><button>검증용 화면</button>'
  writeFileSync(sample,body)
  // Look only at the WebView2 host directly launched by this test executable's
  // Node child. Do not enumerate or close windows from any other profile.
  const primary=spawn(exe,['open','demo','--session','window'],{cwd:install,env,windowsHide:true})
  const closed=once(primary,'close')
  let problem=''
  primary.stderr.on('data',s=>problem+=s)
  primary.stdout.resume()
  const windows=(close,child=primary)=>{
    if (!Number.isInteger(child.pid) || child.exitCode!==null) return []
    const cmd=[
      "$ErrorActionPreference='Stop'",
      "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)",
      "$n=Get-CimInstance -ClassName Win32_Process -Filter \"ParentProcessId = $env:SIAN_TEST_PID AND Name='node.exe'\" -Property ProcessId",
      "$windows=foreach ($child in $n) {",
      "  $e=Get-CimInstance -ClassName Win32_Process -Filter \"ParentProcessId = $($child.ProcessId) AND Name='SianView.exe'\" -Property ProcessId,CommandLine",
      "  foreach ($entry in $e) {",
      "    $app=Get-Process -Id $entry.ProcessId -ErrorAction SilentlyContinue",
      "    if ($app -and $app.MainWindowHandle -ne 0) {",
      '      if ($env:SIAN_CLOSE_TEST -eq "yes") { $null=$app.CloseMainWindow() }',
      "      $views=Get-CimInstance -ClassName Win32_Process -Filter \"ParentProcessId = $($entry.ProcessId) AND Name='msedgewebview2.exe'\" -Property ProcessId,CommandLine",
      '      [PSCustomObject]@{pid=$app.Id;title=$app.MainWindowTitle;view=($null -ne $views);noSandbox=[bool]($views.CommandLine -match "--no-sandbox|--remote-debugging-port")}',
      '    }',
      '  }',
      '}',
      'ConvertTo-Json -InputObject @($windows) -Compress'
    ].join('\n')
    const ps=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{
      cwd:install,env:{...process.env,SIAN_TEST_PID:String(child.pid),SIAN_CLOSE_TEST:close?'yes':'no'},
      windowsHide:true,encoding:'utf8',timeout:12000})
    assert.equal(ps.status,0,ps.stderr)
    return JSON.parse(ps.stdout)
  }
  const find=async (suffix,child=primary)=>{
    let rows=[]
    for(let i=0;i<18;i++) {
      if (child.exitCode!==null) throw Error('Early exit '+child.exitCode+' '+problem)
      await delay(275)
      rows=windows(false,child)
      if(rows.length===1 && rows[0].title.includes(suffix)) {
        assert.equal(rows[0].view,true,'Expected a WebView2 runtime process')
        assert.equal(rows[0].noSandbox,false,'WebView2 must keep its sandbox and avoid remote debugging')
        assert.ok(rows[0].title.startsWith(brand.name+' · '+brand.latin+' — '),rows[0].title)
        return rows[0].pid
      }
    }
    throw Error('Window unavailable: '+suffix+' '+JSON.stringify(rows)+' '+problem)
  }
  function checkRestore(pid) {
    const probe=join(folder,'WindowRestore.exe')
    const build=spawnSync(csc,['/nologo','/codepage:65001','/out:'+probe,join(home,'test','WindowRestore.cs')],launchOptions)
    assert.equal(build.status,0,build.stdout||build.stderr)
    const result=spawnSync(probe,[String(pid),exe,'window'],{...launchOptions,timeout:55000})
    assert.equal(result.status,0,result.error?.message||result.stderr)
    console.log(result.stdout.trim())
  }
  function checkTaskbar(pid) {
    const probe=join(folder,'Taskbar.exe')
    const refs=['UIAutomationClient','UIAutomationTypes','WindowsBase'].map(name=>
      '/reference:'+join(dirname(csc),'WPF',name+'.dll'))
    const build=spawnSync(csc,['/nologo','/out:'+probe,...refs,join(home,'test','Taskbar.cs')],launchOptions)
    assert.equal(build.status,0,build.stdout||build.stderr)
    const result=spawnSync(probe,[String(pid),brand.name+' · '+brand.latin+' — ',basename(sample)],launchOptions)
    if (result.status===2) console.log('SKIP shell does not expose the individual taskbar button')
    else {
      assert.equal(result.status,0,result.error?.message||result.stderr||'Taskbar label mismatch')
      console.log('OK Windows taskbar button contains the branded title and exact test filename')
    }
  }
  try {
    const pid=await find('여행 노트')
    checkIcon(pid,exe)
    checkRestore(pid)
    assert.equal(await find('여행 노트'),pid)
    assert.match(run('open','--session','window'),/기존 시안/)
    const preview=spawn(exe,['open',sample,'--session','preview'],{cwd:install,env,windowsHide:true})
    const previewClosed=once(preview,'close')
    preview.stdout.resume()
    preview.stderr.on('data',s=>problem+=s)
    let untouched
    try {
      const otherPid=await find(basename(sample),preview)
      assert.notEqual(otherPid,pid)
      assert.equal(await find('여행 노트'),pid)
      untouched=json('open','--session','preview')
      assert.equal(untouched.windowPid,otherPid)
      assert.equal(untouched.mode,'edit')
      assert.ok(untouched.id)
      assert.deepEqual(json('list'),[])
      assert.deepEqual(json('list','--session','preview').map(x=>x.id),[untouched.id])
      assert.ok(!json('list','--session','window').some(x=>x.id===untouched.id))
      console.log('OK separate preview session opens its own WebView2 window and leaves the first scene open')
    } finally {
      windows(true,preview)
      const [exit]=await Promise.race([previewClosed,delay(12000,[-1],{ref:false})])
      assert.equal(exit,0,problem || 'The preview window did not close normally.')
    }
    const reader=storage(env.SIAN_DATA_DIR,'preview',{readOnly:true})
    try {
      assert.equal(reader.list().length,1)
      assert.equal(reader.currentId(),untouched.id)
      assert.deepEqual(reader.get().edits,[])
      assert.match(reader.get().snapshot.html,/검증용 화면/)
      assert.deepEqual(reader.history(),[])
      assert.ok(!reader.currentDiscussion())
      console.log('OK closing the untouched window retains one local draft without a discussion or version')
    } finally {reader.close()}
    assert.match(run('open',sample,'--session','window'),/기존 시안/)
    assert.equal(await find(basename(sample)),pid)
    assert.match(run(sample,'--session','window'),/기존 시안/)
    assert.equal(await find(basename(sample)),pid)
    checkIcon(pid,exe)
    if (process.argv.includes('--taskbar')) checkTaskbar(pid)
    console.log('OK Sian title prefix and both native window icons before/after navigation')
    assert.equal(readFileSync(sample,'utf8'),body)
    console.log('OK real '+brand.latin+' window, second launch focuses it, local HTML reuses the same window')
    const moment=join(install,'세 번째 & 장면.sian')
    const packet='SIAN-SCENE/1\n'+JSON.stringify({origin:'http://localhost:4321',width:960,height:640,
      snapshot:{html:'<!doctype html><html><head></head><body data-sian="1">local</body></html>',screen:'장면',scroll:[],scrollX:0,scrollY:0,dialogs:[]}})
    writeFileSync(moment,packet)
    assert.match(run(moment,'--session','window'),/기존 시안/)
    assert.equal(await find('장면 가져오기'),pid)
    checkIcon(pid,exe)
    assert.equal(readFileSync(moment,'utf8'),packet)
    console.log('OK dropping a scene into Sian.exe offers an import in the same branded window')
  } finally {
    windows(true)
    const [exit]=await Promise.race([closed,delay(12000,[-1],{ref:false})])
    assert.equal(exit,0,problem || 'The test window did not close normally.')
    console.log('OK test window closed')
  }

  // A plain double-click must surface the library when an agent has saved
  // its own project, even if this connection has a draft to resume.
  const base=storage(env.SIAN_DATA_DIR,'web')
  let local
  try {
    local=base.save({project:'demo',width:640,height:480,edits:[],snapshot:{
      html:'<!doctype html><html data-sian="0"><body data-sian="1">로컬 초안</body></html>',
      scrollX:0,scrollY:0,dialogs:[],scroll:[],warnings:[]}})
  } finally {base.close()}
  const plain=spawn(exe,[],{cwd:install,env,windowsHide:true})
  const plainClosed=once(plain,'close')
  plain.stdout.resume()
  plain.stderr.on('data',s=>problem+=s)
  try {
    const pid=await find(' — 홈',plain)
    const resume=json('open','--session','web')
    assert.equal(resume.status,'focused')
    assert.equal(resume.mode,'edit')
    assert.equal(resume.windowPid,pid)
    assert.equal(resume.id,local.id)
    assert.equal(await find('여행 노트',plain),pid)
    assert.equal(json('read','--session',session).id,result.id)
    console.log('OK plain EXE starts on unified Home, explicit CLI resume selects its original draft in the same window')
  } finally {
    windows(true,plain)
    const [exit]=await plainClosed
    assert.equal(exit,0,problem || 'The default test window did not close normally.')
  }
  // Keep a local page waiting until the test's own native window has been
  // asked to close. A fast machine must exercise the same startup race.
  const requested=Promise.withResolvers()
  const server=createServer((req,res)=>{
    if (req.url==='/') requested.resolve(res)
    else res.writeHead(404).end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const early=spawn(exe,['open',url,'--session','early'],{cwd:install,env,windowsHide:true})
  const ended=once(early,'close')
  early.stdout.resume()
  early.stderr.on('data',s=>problem+=s)
  try {
    const response=await Promise.race([requested.promise,ended.then(()=>null),delay(25000,null,{ref:false})])
    assert.ok(response,problem || 'The isolated preview did not request its document')
    assert.equal(windows(true,early).length,1)
    await delay(250)
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(body)
    const [exit]=await Promise.race([ended,delay(15000,[-1],{ref:false})])
    assert.equal(exit,0,problem || 'Early close did not complete normally')
    const reader=storage(env.SIAN_DATA_DIR,'early',{readOnly:true})
    try {
      assert.equal(reader.list().length,1)
      assert.deepEqual(reader.get().edits,[])
      assert.match(reader.get().snapshot.html,/검증용 화면/)
      assert.equal(reader.history().length,0)
      assert.ok(!reader.currentDiscussion())
    } finally {reader.close()}
    console.log('OK close during first load waits for one untouched local draft')
  } finally {
    server.close()
    server.closeAllConnections()
    if (early.exitCode===null) windows(true,early)
  }

  // Simulate a local agent's first use. No installed Node, MCP configuration
  // or project metadata. Wait only for this private runtime's host on cleanup.
  try {
    const open=(...args)=>json('open',sample,'--session','agent',...args)
    const a=open('--new-project','스토어 주문','--screen','장바구니')
    assert.equal(a.status,'opened')
    assert.equal(a.mode,'edit')
    assert.ok(a.ok && a.id && a.projectKey && Number.isInteger(a.windowPid))
    assert.equal(a.screen,'장바구니')
    const b=open('--project',a.projectKey,'--screen','주문 확인')
    assert.equal(b.status,'focused')
    assert.equal(b.windowPid,a.windowPid)
    assert.notEqual(a.id,b.id)
    assert.equal(a.projectKey,b.projectKey)
    const entries=json('list','--session','agent','--project',a.projectKey)
    assert.equal(b.screen,'주문 확인')
    assert.deepEqual(entries.map(r=>r.id).sort(),[a.id,b.id].sort())
    assert.ok(entries.every(r=>r.projectKey===a.projectKey && !r.projectTitle && !r.screen))
    const reader=storage(env.SIAN_DATA_DIR,'agent',{readOnly:true})
    try {
      assert.deepEqual(reader.list().map(r=>r.screen).sort(),['장바구니','주문 확인'].sort())
      assert.equal(reader.list()[0].projectTitle,'스토어 주문')
    } finally {reader.close()}
    assert.equal(entries.filter(r=>r.active).length,1)
    assert.deepEqual(json('history','--session','agent'),[])
    assert.equal(readFileSync(sample,'utf8'),body)
    console.log('OK first-run open --json returns, reuses the same native session and groups two named screens without modifying HTML')
    const files=['첫 후보','두 번째','셋째','다음 후보'].map((name,i)=>{
      const file=join(install,name+'.html')
      writeFileSync(file,body.replace('검증용 화면','새 화면 '+i))
      return file
    })
    const name='장바구니 비교'
    const compare=(...args)=>JSON.parse(run('compare',...args,'--session','agent','--json'))
    const batch=compare('--name',name,'--original-id',String(a.id),...files.slice(0,3))
    assert.equal(batch.windowPid,a.windowPid)
    assert.equal(batch.status,'focused')
    assert.equal(batch.mode,'compare')
    assert.equal(batch.projectKey,a.projectKey)
    assert.deepEqual(batch.candidates.map(c=>c.screen),['원본','첫 후보','두 번째','셋째'])
    assert.equal(batch.candidates[0].original,true)
    assert.notEqual(batch.candidates[0].id,a.id)
    const extra=compare('--group',batch.group,files[3],'--label','정렬 우선')
    assert.equal(extra.windowPid,a.windowPid)
    assert.equal(extra.candidates.at(-1).screen,'정렬 우선')
    assert.deepEqual(extra.candidates.slice(0,-1),batch.candidates)
    const back=open('--project',a.projectKey,'--screen','일반 편집')
    assert.equal(back.mode,'edit')
    assert.equal(back.windowPid,a.windowPid)
    const reopened=compare('--group',batch.group)
    assert.equal(reopened.windowPid,a.windowPid)
    assert.deepEqual(reopened.candidates,extra.candidates)
    const standalone=json('compare','--original',sample,...files.slice(0,3),'--size','960x640','--session','fresh')
    assert.equal(standalone.status,'opened')
    assert.equal(standalone.mode,'compare')
    assert.equal(standalone.candidates.length,4)
    assert.ok(standalone.candidates.every(c=>c.width===960 && c.height===640))
    assert.notEqual(standalone.windowPid,a.windowPid)
    const own=storage(env.SIAN_DATA_DIR,'agent',{readOnly:true})
    try {
      assert.equal(own.list().length,8)
      assert.equal(own.currentDiscussion(),null)
      assert.equal(own.get(a.id).edits.length,0)
    } finally {own.close()}
    assert.equal(readFileSync(sample,'utf8'),body)
    console.log('OK compare on first launch, reuse, append, switch to single edit and reopen, isolated on-disk scenes')
  } finally {
    const cleanup=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
      "$ErrorActionPreference='Stop'",
      "Get-Process -Name SianView -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $env:SIAN_OWN_VIEW} | ForEach-Object {",
      "  if (!$_.CloseMainWindow() -or !$_.WaitForExit(12000)) {throw 'The test window did not close.'}",
      "}"
    ].join('\n')],{env:{...process.env,SIAN_OWN_VIEW:join(cache,'SianView.exe')},encoding:'utf8',windowsHide:true,timeout:18000})
    assert.equal(cleanup.status,0,cleanup.stderr)
  }
}
console.log('OK Windows '+version)
