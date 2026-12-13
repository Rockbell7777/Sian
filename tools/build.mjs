import {readFileSync,writeFileSync,existsSync,copyFileSync,mkdirSync,statSync,lstatSync,renameSync,unlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {home,version,brand} from '../lib/runtime.mjs'
import {archive,listRuntime,compile,sha,start,dist,stem,exeName} from './distribution.mjs'
import {buildView,viewSources,windowIcon} from './webview.mjs'

const staging=start('build')
const runtimeVersion=process.version
const license=process.env.SIAN_NODE_LICENSE ? resolve(process.env.SIAN_NODE_LICENSE) :
  join(home,'.temp','node-'+runtimeVersion+'-LICENSE.txt')
if (!existsSync(license)) {
  if (process.env.SIAN_NODE_LICENSE) throw new Error('SIAN_NODE_LICENSE 경로에 라이선스가 없어요.')
  const address='https://raw.githubusercontent.com/nodejs/node/'+runtimeVersion+'/LICENSE'
  console.log('Node.js '+runtimeVersion+' license · '+address)
  const doc=await fetch(address,{redirect:'error',signal:AbortSignal.timeout(20000)})
  if(!doc.ok) throw new Error('실행 중인 Node.js 버전의 LICENSE 파일을 SIAN_NODE_LICENSE로 지정해 주세요.')
  const body=await doc.text()
  if (!body.startsWith('Node.js is licensed for use') || body.length<30000) throw new Error('Node.js 라이선스가 잘못됐어요.')
  writeFileSync(license,body)
}
if(!readFileSync(license,'utf8').includes('Copyright Node.js contributors')) throw new Error('Node.js 원문 라이선스 파일이 필요해요.')
if (runtimeVersion==='v24.22.1' && sha(license)!=='5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace') {
  throw new Error('Node.js 라이선스가 원본과 달라요. 줄바꿈과 원문 버전을 확인하세요.')
}

const inputs=[...listRuntime(),...await buildView(staging)]
inputs.push(['node.exe',process.execPath],['LICENSE.node.txt',license])
const checked=[...inputs,...viewSources.map(k=>[k,join(home,k)])]
const hashes=Object.fromEntries(checked.map(([name,file])=>[name,sha(file)]))
const zip=archive(staging,'runtime',inputs)
const hash=sha(zip)
const buildInfo=join(staging,'Product.cs')
const cstring=x=>JSON.stringify(x)
writeFileSync(buildInfo,[
  'using System.Reflection;',
  '[assembly: AssemblyTitle('+cstring(brand.name)+')]',
  '[assembly: AssemblyProduct('+cstring(brand.latin)+')]',
  '[assembly: AssemblyVersion("'+version+'.0")]',
  '[assembly: AssemblyFileVersion("'+version+'.0")]',
  'internal static class Product { public const string Hash="'+hash+'"; public const string Name='+cstring(brand.name)+'; }'
].join('\n'))
const compiled=join(staging,exeName)
compile(['/out:'+compiled,'/resource:'+zip+',runtime.zip','/win32icon:'+windowIcon,'/r:System.Windows.Forms.dll',buildInfo,join(home,'tools/Launcher.cs')])
const dest=join(dist,stem)
if (!checked.every(([name,file])=>hashes[name]===sha(file))) throw new Error('빌드 중에 소스가 변경됐어요. 다시 빌드하세요.')
mkdirSync(dest,{recursive:true})
const exe=join(dest,exeName)
renameSync(compiled,exe)
// The new executable now contains the runtime from this private staging area.
unlinkSync(zip)
const digest=sha(exe)
const local=join(home,exeName)
const marker=join(home,'.temp',exeName+'.sha256')
if (!process.argv.includes('--dist-only')) {
  // Keep the launch path stable for AI clients and shortcuts.
  const folder=join(home,'versions')
  mkdirSync(folder,{recursive:true})
  const copy=join(folder,brand.executable+'-'+version+'.exe')
  const prior=lstatSync(copy,{throwIfNoEntry:false})
  if (!lstatSync(folder).isDirectory() || (prior && (!prior.isFile() || prior.nlink!==1))) {
    throw new Error('버전별 실행 파일을 보관할 폴더와 파일을 확인하세요.')
  }
  copyFileSync(exe,copy)
}
if (process.argv.includes('--dist-only')) {
  console.log('검증용 배포 폴더만 갱신했어요.')
} else if (!existsSync(local) || (existsSync(marker) && readFileSync(marker,'utf8')===sha(local))) {
  try {
    copyFileSync(exe,local)
    writeFileSync(marker,digest)
  } catch (error) {
    if (!['EBUSY','EPERM','EACCES'].includes(error.code) || error.dest!==local) throw error
    console.warn('사용 중인 실행 파일을 유지했어요. 창을 닫고 다시 빌드하거나 dist의 실행 파일을 사용하세요.')
  }
} else console.warn(exeName+'이 외부에서 바뀌어 보존했어요. dist의 실행 파일을 확인하세요.')
const receipt={version,hash,digest,node:runtimeVersion,license:sha(license),files:inputs.map(([key])=>key),hashes}
writeFileSync(join(dist,'build.json'),JSON.stringify(receipt,null,2))
console.log(join(dest,exeName)+' · '+statSync(exe).size+' bytes · SHA256 '+digest)
