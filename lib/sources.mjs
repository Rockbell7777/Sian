import {createHash} from 'node:crypto'
import {basename,dirname,extname,join,resolve,relative,isAbsolute,sep,parse} from 'node:path'
import {fileURLToPath} from 'node:url'
import {realpath,lstat,readFile} from 'node:fs/promises'
import {lstatSync} from 'node:fs'
import {buildPreview,mime} from './projects.mjs'

export const editorOrigin='https://editor.sian.invalid'
const loopback=new Set(['localhost','127.0.0.1','[::1]'])
const hash=text=>createHash('sha256').update(text).digest('hex').slice(0,20)
const ext=/^\.(?:css|js|mjs|svg|jpg|jpeg|gif|webp|png|ico|avif|woff2?|otf|ttf|wasm|svgz)$/i

function htmlFile(value) {
  if (/^file:/i.test(value)) {
    let url
    try {url=new URL(value)} catch {throw new Error('HTML 경로를 확인해 주세요.')}
    if (url.host) throw new Error('이 PC의 HTML 파일만 열 수 있어요.')
    value=fileURLToPath(url)
  }
  if (/^[\\/]{2}/.test(value) || !/\.html?$/i.test(value) || /[\0\r\n]/.test(value)) {
    throw new Error('이 PC의 .html 또는 .htm 파일을 선택해 주세요.')
  }
  const path=resolve(value)
  if (dirname(path)===parse(path).root || basename(path).startsWith('.') ||
      (process.platform==='win32' && path.slice(2).includes(':'))) {
    throw new Error('전용 프로젝트 폴더에 있는 일반 HTML 파일을 선택해 주세요.')
  }
  return {key:'file-'+hash(path),kind:'file',title:basename(path),location:path}
}

// A .sian file is a one-time import, never a runnable source or a shortcut.
export function sceneFile(input) {
  if (!input || !/\.sian$/i.test(input) || /^(?:https?:|localhost[:/]|127\.0\.0\.1[:/]|\[::1\][:\/])/i.test(input)) return null
  const path=resolve(input)
  if (input.length>2048 || /[\0\r\n]/.test(input) || /^[\\/]{2}/.test(path) ||
      (process.platform==='win32' && path.slice(2).includes(':'))) throw new Error('이 PC의 .sian 파일을 고르세요.')
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if (!stat?.isFile() || !stat.size || stat.size>64*1024*1024) throw new Error('64 MiB 이하의 .sian 파일을 확인하세요.')
  return path
}

export function parseSource(input) {
  if (typeof input!=='string' || !input.trim() || input.length>2048) throw new Error('웹 주소나 HTML 경로를 입력하세요.')
  const value=input.trim().replace(/^"(.*)"$/,'$1')
  if (/^file:/i.test(value) || (/\.html?$/i.test(value) && !/^(?:[a-z]+:\/\/|(?:localhost|127\.0\.0\.1|\[::1\]):)/i.test(value))) return htmlFile(value)
  const address=/^(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(value)?'http://'+value:value
  let url
  try {url=new URL(address)} catch {throw new Error('예시처럼 입력해 주세요. http://localhost:5173')}
  if (!/^https?:$/.test(url.protocol) || !loopback.has(url.hostname) || url.port==='0' ||
      url.origin===editorOrigin || !/^(?:https?):\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/#?]|$)/i.test(address)) {
    throw new Error('localhost, 127.0.0.1 또는 [::1]의 로컬 웹 주소만 열 수 있어요.')
  }
  if (url.username || url.password || url.search || /[?=&]/.test(url.hash)) {
    throw new Error('로그인 정보와 쿼리 문자열을 제외한 주소를 입력해 주세요.')
  }
  return {key:'url-'+hash(url.href),kind:'url',title:url.host,location:url.href}
}

export function describeSource(p) {
  return {key:p.key,kind:p.kind,title:p.title,location:p.location || p.root || '시안에 포함된 예제'}
}

export function availableSources(store,catalog) {
  const flags=store?.sourceFlags?.()??{}
  const sources=new Map(catalog.filter(p=>flags[p.key]!=='detached').map(p=>[p.key,p]))
  for (const {key,location} of store?.sources()??[]) {
    try {
      const p=parseSource(location)
      if (p.key===key) sources.set(key,p)
    } catch { /* Keep the user's saved scene even when the old link is invalid. */ }
  }
  return sources
}

// Fetch exactly the local origin the user entered. Do not follow redirects,
// proxy browser credentials, forward request bodies or weaken frame policies.
export async function localResource(url,resourceType) {
  if (!loopback.has(url.hostname) || url.username || url.password || !/^https?:$/.test(url.protocol)) {
    throw new Error('로컬 웹 주소를 확인해 주세요.')
  }
  const response=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'manual',
    headers:{accept:resourceType==='document'?'text/html,application/xhtml+xml':'*/*'}})
  if (response.status>=300 && response.status<400) {
    await response.body?.cancel()
    throw new Error('자동 이동 주소예요. 최종 페이지의 로컬 주소를 입력하세요.')
  }
  if (resourceType==='document' && (!response.ok || !/^(text\/html|application\/xhtml\+xml)/i.test(response.headers.get('content-type')||''))) {
    await response.body?.cancel()
    throw new Error('HTML 화면을 열 수 없어요. 개발 서버 주소와 응답을 확인하세요. (HTTP '+response.status+')')
  }
  const headers={'cache-control':'no-store'}
  for (const k of ['content-type','content-security-policy','x-frame-options','x-content-type-options','cross-origin-resource-policy']) {
    if (response.headers.has(k)) headers[k]=response.headers.get(k)
  }
  const chunks=[]
  let size=0
  if (response.body) for await (const chunk of response.body) {
    size+=chunk.byteLength
    if (size>32*1024*1024) throw new Error('단일 리소스가 32MB를 넘었어요.')
    chunks.push(chunk)
  }
  return {body:Buffer.concat(chunks),headers,status:response.status}
}

const limited=async (path,max)=>{
  const stat=await lstat(path)
  if (!stat.isFile() || stat.size>max) throw new Error('일반 파일인지, 용량이 너무 크지 않은지 확인해 주세요.')
  return readFile(path)
}

// An HTML entry can refer to stylesheet, script, image and font assets relative
// to its directory. Never enumerate the directory or send it to a web server.
async function staticSource(p) {
  let root,html
  try {
    root=await realpath(dirname(p.location))
    html=await limited(p.location,10*1024*1024)
  } catch {throw new Error('HTML을 읽지 못했어요. 경로와 크기(최대 10MB)를 확인해 주세요.')}
  const entry='/'+encodeURIComponent(basename(p.location))
  return {entry,async file(pathname) {
    if (pathname===entry || pathname==='/') return {body:html,contentType:mime('index.html')}
    try {
      const parts=decodeURIComponent(pathname.slice(1)).split('/')
      if (!parts.length || parts.some(part=>!part || part.startsWith('.') || /[\\:\0]/.test(part) ||
          /[. ]$/.test(part) || /^(?:node_modules|__pycache__|con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return
      if (!ext.test(extname(parts.at(-1)))) return
      let path=root
      for (const part of parts) {
        path=join(path,part)
        if ((await lstat(path)).isSymbolicLink()) return
      }
      const rel=relative(root,await realpath(path))
      if (!rel || rel==='..' || rel.startsWith('..'+sep) || isAbsolute(rel)) return
      return {body:await limited(path,24*1024*1024),contentType:mime(path)}
    } catch {return}
  }}
}

export async function loadSource(p) {
  const source=describeSource(p)
  const origin='https://preview-'+p.key+'.sian.invalid'
  if (p.kind==='url' || p.kind==='file') {
    const checked=parseSource(p.location)
    if (checked.kind!==p.kind || checked.key!==p.key) throw new Error('이전 연결을 확인할 수 없어요. 다시 열어 주세요.')
    if (p.kind==='url') {
      const url=new URL(checked.location)
      return {source,origin,href:origin+url.pathname+url.hash,upstream:url.origin}
    }
  }
  if (p.kind==='file') {
    const {entry,file}=await staticSource(p)
    return {source,origin,href:origin+entry,file}
  }
  const files=await buildPreview(p)
  return {source,origin,href:origin+'/',builtAt:files.builtAt,buildError:files.buildError,
    file(pathname) {
      const file=pathname==='/'?'/index.html':pathname
      const body=files.get(file)
      return body && {body,contentType:mime(file)}
    }}
}
