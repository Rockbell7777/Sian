import {existsSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,renameSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {home,brand,version} from '../lib/runtime.mjs'
import {archive,listRuntime,modules,pkg,sha,start,dist,stem,exeName,sourceFiles,sourceZip,releaseDocs as docs} from './distribution.mjs'

import {viewFiles,viewSources,viewVersion} from './webview.mjs'

const staging=start('package')
const folder=join(dist,stem)
const exe=join(folder,exeName)
const receipt=JSON.parse(readFileSync(join(dist,'build.json'),'utf8'))
const files=[...listRuntime(),['node.exe',process.execPath]]
if (receipt.version!==version || receipt.digest!==sha(exe) || receipt.node!==process.version ||
    !files.every(([name,path])=>receipt.hashes?.[name]===sha(path)) || receipt.files.length!==files.length+1+viewFiles.length ||
    !viewFiles.every(f=>receipt.files.includes(f)) || !viewSources.every(f=>receipt.hashes[f]===sha(join(home,f)))) {
  throw new Error('실행 파일과 소스가 달라요. npm run build:win을 먼저 실행하세요.')
}
const license=process.env.SIAN_NODE_LICENSE ? resolve(process.env.SIAN_NODE_LICENSE) :
  join(home,'.temp','node-'+process.version+'-LICENSE.txt')
if (sha(license)!==receipt.license) throw new Error('런타임과 라이선스가 달라요.')
const notices=['Sian '+version+' · Third-party software notices','','Node.js '+receipt.node,readFileSync(license,'utf8')]
for (const name of modules) {
  notices.push('\n'+'='.repeat(72)+'\n',name.slice('node_modules/'.length)+' '+pkg[name].version+' · '+pkg[name].license)
  for (const file of ['LICENSE','NOTICE','ThirdPartyNotices.txt']) {
    const path=join(home,name,file)
    if (existsSync(path)) notices.push(file,'',readFileSync(path,'utf8'))
  }
}
notices.push('Microsoft Edge WebView2 SDK '+viewVersion)
for (const f of viewFiles.filter(f=>f.endsWith('.txt'))) {
  const file=join(home,'.temp','webview2',viewVersion,f)
  if (sha(file)!==receipt.hashes[f]) throw new Error('WebView2 고지를 확인하세요.')
  notices.push(readFileSync(file,'utf8'))
}
const noticeName='THIRD-PARTY-NOTICES.txt'
const noticeFile=join(folder,noticeName)
writeFileSync(noticeFile,notices.join('\n'))
for (const name of docs) {
  mkdirSync(dirname(join(folder,name)),{recursive:true})
  copyFileSync(join(home,name),join(folder,name))
}
const sums=new Map()
function bundle(file,label,entries) {
  const zip=archive(staging,label,entries)
  sums.set(file,sha(zip))
  renameSync(zip,join(dist,file))
}
bundle(stem+'.zip','windows',[exeName,...docs,noticeName].map(name=>[name,join(folder,name)]))

// No user-specific command, path or environment is present in this bundle.
// Standalone Windows uses the host user's normal library and web session.
const manifest={
  manifest_version:'0.3',name:'sian',display_name:brand.latin+' · '+brand.name,
  version,description:'Read the selected Sian design or comparison and its notes from the default web session. Local Windows x64, read only.',
  author:{name:brand.latin+' contributors'},
  server:{type:'binary',entry_point:'server/'+exeName,
    mcp_config:{command:'${__dirname}/server/'+exeName,args:['mcp','--session','web']}},
  tools:[
    {name:'sian_review',description:'Read the selected design versions, changes and notes.'},
    {name:'sian_image',description:'Read an original, draft or annotated PNG for a selected design version.'}
  ],
  compatibility:{platforms:['win32']}
}
const manifestFile=join(staging,'manifest.json')
writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n')
bundle(stem+'.mcpb','extension',[['manifest.json',manifestFile],['server/'+exeName,exe],['LICENSE',join(home,'LICENSE')],[noticeName,noticeFile],['README.md',join(home,'docs/CONNECT.ko.md')]])

bundle(sourceZip,'source',sourceFiles.map(name=>[name,join(home,name)]))
sums.set(stem+'/'+exeName,receipt.digest)
writeFileSync(join(dist,'SHA256SUMS.txt'),[...sums].map(([name,hash])=>hash+'  '+name).join('\n')+'\n')
console.log('Ready for local verification · '+dist)
