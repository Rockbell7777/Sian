import {existsSync,mkdirSync,copyFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {home} from '../lib/runtime.mjs'
import {start,sha,command,compile} from './distribution.mjs'

// Use Evergreen on the destination PC. Only the two SDK redistributables
// and the SDK's notices belong inside the portable executable.
export const viewVersion='1.0.4370.26'
const hash='1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4'
const pkg='Microsoft.Web.WebView2.'+viewVersion+'.nupkg'
const core='Microsoft.Web.WebView2.Core.dll'
const entries={
  [core]:'lib/net462/'+core,
  'WebView2Loader.dll':'build/native/x64/WebView2Loader.dll',
  'WebView2.LICENSE.txt':'LICENSE.txt',
  'WebView2.NOTICE.txt':'NOTICE.txt'
}
export const viewFiles=['SianView.exe',...Object.keys(entries)]
// The source host, the packaged host and the launcher share one multi-size
// ICO. No browser needs to be started to create a source window's icon.
export const windowIcon=join(home,'web/logo.ico')
export const viewSources=['tools/Launcher.cs','tools/Desktop.cs','tools/webview.mjs','web/logo.ico']
async function sdk() {
  const cache=join(home,'.temp','webview2',viewVersion)
  const address='https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+viewVersion+'/'+pkg.toLowerCase()
  const file=process.env.SIAN_WEBVIEW2_SDK?resolve(process.env.SIAN_WEBVIEW2_SDK):join(home,'.temp',pkg)
  if (!existsSync(file) && !process.env.SIAN_WEBVIEW2_SDK) {
    const r=await fetch(address,{redirect:'error',signal:AbortSignal.timeout(60000)})
    if (!r.ok) throw Error('NuGet download failed. Set SIAN_WEBVIEW2_SDK to '+pkg)
    const bytes=Buffer.from(await r.arrayBuffer())
    if (createHash('sha256').update(bytes).digest('hex')!==hash) throw Error('Unexpected WebView2 SDK download')
    writeFileSync(file,bytes,{flag:'wx'})
  }
  if (sha(file)!==hash) throw Error('Check the SHA-256 of '+pkg)
  mkdirSync(cache,{recursive:true})
  const script=[
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$zip=[IO.Compression.ZipFile]::OpenRead($env:VIEW_SDK)',
    'try {',
    '$list=ConvertFrom-Json -InputObject $env:VIEW_LIST',
    'foreach ($item in $list.PSObject.Properties) {',
    ' $target=Join-Path $env:VIEW_DIR $item.Name',
    ' [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($item.Value), $target, $true)',
    '}} finally {$zip.Dispose()}'
  ].join('\n')
  command('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
    {env:{...process.env,VIEW_SDK:file,VIEW_LIST:JSON.stringify(entries),VIEW_DIR:cache}})
  return cache
}
export async function buildView(output,verify=false) {
  const cache=await sdk()
  for(const f of Object.keys(entries)) copyFileSync(join(cache,f),join(output,f))
  compile(['/target:winexe','/out:'+join(output,'SianView.exe'),'/r:'+join(output,core),
    '/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Web.Extensions.dll',
    '/win32icon:'+windowIcon,...(verify?['/define:SIAN_TEST']:[]),join(home,'tools/Desktop.cs')])
  return viewFiles.map(f=>[f,join(output,f)])
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const out=start('view')
  await buildView(out)
  console.log(out)
}
