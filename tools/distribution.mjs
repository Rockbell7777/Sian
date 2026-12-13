import {readFileSync,existsSync,statSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve,relative,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {home,brand,version} from '../lib/runtime.mjs'

// The release manifest is deliberately explicit. Personal paths, previous Git
// commits, recent inputs, profiles, DBs and generated previews never belong here.
export const appFiles=[
  'brand.json','review.mjs','package.json','LICENSE',
  ...'browser candidates comparisons desktop guide inspect mcp projects removal retention reviews runtime sources store timeline versions'.split(' ').map(s=>'lib/'+s+'.mjs'),
  ...'appearance brief comparisons inspector push'.split(' ').map(s=>'web/'+s+'.mjs'),
  'web/comparisons.css',
  ...'app cleanup connect copies drawing export freeze geometry icons import keymap keys launcher layers library locale projects scene scroll sessions sheet thumbnail welcome tab/capture'.split(' ').map(s=>'web/'+s+'.mjs'),
  'web/dialogs.css','web/keys.css','web/library.css','web/style.css','web/demo.html','web/export.html','web/index.html','web/logo.svg'
]
export const pkg=JSON.parse(readFileSync(join(home,'package-lock.json'),'utf8')).packages
export const modules=Object.keys(pkg).filter(k=>k && !pkg[k].dev && !pkg[k].optional)
export const stem=brand.executable+'-'+version+'-win-x64'
export const dist=join(home,'dist')
export const exeName=brand.executable+'.exe'
export const sourceZip=brand.executable+'-'+version+'-source.zip'
export const tabFiles=['capture.mjs','manifest.json','popup.html','popup.mjs','_locales/ko/messages.json','_locales/en/messages.json']
export const releaseDocs=['LICENSE','START.ko.md','START.en.md','docs/CONNECT.ko.md','CHANGELOG.md',...tabFiles.map(f=>'web/tab/'+f)]
export const sourceFiles=[
  ...appFiles,'package-lock.json','.gitignore','.gitattributes','.github/pull_request_template.md','README.md','README.en.md',...releaseDocs.filter(f=>!appFiles.includes(f)),
  'docs/checkout.gif','docs/editor-ko.png','docs/editor-en.png','docs/comparison-ko.png','docs/comparison-en.png',
  'docs/CHECKOUT.ko.md','docs/CHECKOUT.en.md','docs/COMPARE.ko.md','docs/tutorial-ko.png','docs/tools-ko.png',
  'docs/checkout-grid.png','docs/checkout-edit.png','docs/checkout-review.png',
  'docs/examples/checkout-result.html',
  ...['00-original','A-banner','B-payment','C-dialog'].map(name=>'docs/examples/checkout/'+name+'.html'),
  'docs/INTRO.ko.md','docs/BUILD.ko.md','docs/layout.png','docs/versions.png','docs/share.png','시안 열기.cmd','test/Taskbar.cs',
  'web/logo.ico','test/WindowRestore.cs','test/window-icons.mjs','test/untouched.mjs',
  'test/comparisons.test.mjs','test/comparisons.mjs','test/candidate-fixture.mjs','test/appearance.mjs',
  ...'Archive.cs Launcher.cs Desktop.cs webview.mjs icon.mjs build.mjs distribution.mjs package.mjs'.split(' ').map(f=>'tools/'+f),
  ...'harness desktop start sessions copies drawing layers portable scroll nested history connect navigation workspace keys language keys.test retention.test tabs story freeze unit.test mcp.test sources.test versions.test timeline.test windows package'.split(' ').map(f=>'test/'+f+'.mjs')
]
export const csc=join(process.env.SystemRoot || 'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe')
export const sha=filename=>createHash('sha256').update(readFileSync(filename)).digest('hex')
export function start(prefix) {
  if (process.platform!=='win32' || process.arch!=='x64' || !existsSync(csc)) throw new Error('Windows x64와 .NET Framework C# 컴파일러가 필요해요.')
  if (pkg[''].version!==version || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('package.json과 잠금 파일의 버전을 확인하세요.')
  mkdirSync(join(home,'.temp'),{recursive:true})
  mkdirSync(dist,{recursive:true})
  return mkdtempSync(join(home,'.temp',prefix+'-'))
}
export function command(file,args,options={}) {
  return execFileSync(file,args,{cwd:home,windowsHide:true,stdio:'inherit',timeout:180_000,...options})
}
export function compile(args) {
  command(csc,['/nologo','/optimize+','/target:exe','/platform:x64','/codepage:65001',
    '/r:System.IO.Compression.dll',...args])
}
export function privateFile(path) {
  return /(^|\/)(?:\.git(?:\/|$)|\.temp(?:\/|$)|\.local(?:\/|$)|\.env(?:\.|$)|projects\.local\.json$|review\.sqlite|capture\.json$)|\.(?:pfx|pem|sqlite|db|key|log|bak)$/i.test(path)
}
export function listRuntime() {
  const files=appFiles.map(name=>[name,join(home,name)])
  for (const module of modules) {
    const base=join(home,module)
    if (lstatSync(base).isSymbolicLink()) throw new Error('연결된 모듈은 배포하지 않아요. npm ci로 설치하세요.')
    const manifest=JSON.parse(readFileSync(join(base,'package.json'),'utf8'))
    if (manifest.version!==pkg[module].version || !existsSync(join(base,'LICENSE'))) throw new Error('의존성 버전이나 라이선스를 확인하세요. '+module)
    for (const e of readdirSync(base,{recursive:true,withFileTypes:true})) {
      if (e.isSymbolicLink()) throw new Error('링크가 포함된 의존성이에요. '+module)
      if (!e.isFile()) continue
      const file=join(e.parentPath,e.name)
      const name=relative(home,file).split(sep).join('/')
      if (name.endsWith('.map') || /\.d\.[cm]?ts$/.test(name) || /\/(?:\.github|__tests__|test|tests)\//.test(name)) continue
      files.push([name,file])
    }
  }
  return files.sort(([a],[b])=>a<b?-1:a>b?1:0)
}
export function archive(staging,label,files) {
  const manifest=join(staging,label+'.tsv')
  const program=join(staging,'Archive.exe')
  const out=join(staging,label+'.zip')
  if (!existsSync(program)) compile(['/out:'+program,join(home,'tools/Archive.cs')])
  writeFileSync(manifest,files.map(([name,path])=>{
    if(privateFile(name) || isAbsolute(name) || name.includes('..') || /[\t\r\n\\:]/.test(name) ||
      !lstatSync(path).isFile() || resolve(path)!==path) throw new Error('배포 제외 파일 · '+name)
    return name+'\t'+path
  }).join('\n'))
  command(program,[manifest,out])
  console.log(label+' · '+files.length+' files · '+(statSync(out).size/1048576).toFixed(1)+' MiB')
  return out
}
