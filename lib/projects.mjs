import { existsSync, readFileSync, lstatSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, extname, basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { home,runtime } from './runtime.mjs'
export {home}

export function projects() {
  // Only a source checkout can opt in to running a trusted project's installed
  // build tools. An independently distributed viewer never scans its neighbors.
  const {folder,checkout}=runtime()
  const manifest=join(folder,'projects.local.json')
  const catalog=[]
  if (checkout && existsSync(manifest)) {
    try {
      const entries=JSON.parse(readFileSync(manifest,'utf8').replace(/^\uFEFF/,''))
      for (const p of entries) {
        if (!/^[a-z][a-z0-9_-]{0,39}$/.test(p.key) || ['demo','sian-self'].includes(p.key) || !p.title || !p.root ||
            catalog.some(row=>row.key===p.key)) continue
        const root=resolve(folder,p.root)
        if (existsSync(join(root,'index.html'))) catalog.push({...p,kind:'vite',root})
      }
    } catch { console.error('projects.local.json 형식을 확인해 주세요. 내장 예제와 직접 열기는 사용할 수 있어요.') }
  }
  return [...catalog,{key:'demo',kind:'demo',title:'여행 노트'}]
}

export function chromium() {
  try { return createRequire(import.meta.url)('playwright').chromium }
  catch { throw new Error('Playwright가 없습니다. 시안 소스 폴더에서 npm.cmd ci를 실행해 주세요.') }
}

export function edgeOptions() {
  if (process.platform !== 'win32') return {}
  return { channel: 'msedge', chromiumSandbox:true }
}

// Playwright's headless default hides scrollbars, giving the exported page
// extra layout width. Match a visible window unless the capture used overlays.
export function captureOptions(snapshot) {
  return {...edgeOptions(),headless:true,ignoreDefaultArgs:snapshot?.overlayScrollbars ? [] : ['--hide-scrollbars']}
}

const mimes = {
  '.html': 'text/html; charset=UTF-8', '.mjs': 'text/javascript; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8', '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.otf': 'font/otf', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.wasm': 'application/wasm',
  '.htm':'text/html; charset=UTF-8','.ico':'image/x-icon','.avif':'image/avif'
}
export const mime = name => mimes[extname(name).toLowerCase()] || 'application/octet-stream'

// Keep production output in memory. No vite config hooks, .env files or writes to dist/.
// Use the target's JSX plugin if installed.
async function buildSource(project) {
  const { root } = project
  const require = createRequire(join(root, 'package.json'))
  const { build } = await import(pathToFileURL(require.resolve('vite')).href)
  const plugins = []
  if (existsSync(join(root,'node_modules','@vitejs','plugin-react'))) {
    const react = await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href)
    plugins.push(react.default())
  }
  const output = await build({
    root, plugins, configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    clearScreen: false, base: '/',
    build: { write: false, emptyOutDir: false, copyPublicDir: false, sourcemap: false },
  })
  const files = new Map()
  for (const item of [output].flat().flatMap(o => o.output)) {
    files.set('/' + item.fileName, Buffer.from(item.type === 'chunk' ? item.code : item.source))
  }
  for (const name of ['favicon.svg', 'icons.svg', 'og-image.png']) {
    const path = join(root, 'public', basename(name))
    if (existsSync(path)) files.set('/' + name, readFileSync(path))
  }
  if (!files.has('/index.html')) throw new Error(project.title + ' 화면을 만들지 못했어요.')
  return files
}

// A project may be edited by someone else while the review is open.
// Only serve public build artifacts from the project's known output directory.
export function lastBuild(project) {
  const root=join(project.root,project.output || 'dist')
  const index=join(root,'index.html')
  if (!lstatSync(root).isDirectory() || !lstatSync(index).isFile()) throw new Error('빌드 없음')
  const files=new Map([['/index.html',readFileSync(index)]])
  for (const name of ['favicon.svg','icons.svg','og-image.png']) {
    const file=join(root,name)
    if (existsSync(file) && lstatSync(file).isFile()) files.set('/'+name,readFileSync(file))
  }
  const src=join(root,'assets')
  if (lstatSync(src).isDirectory()) {
    for (const entry of readdirSync(src,{withFileTypes:true})) {
      if (!entry.isFile() || !mimes[extname(entry.name).toLowerCase()] || entry.name.startsWith('.')) continue
      files.set('/assets/'+entry.name,readFileSync(join(src,entry.name)))
    }
  }
  if (![...files.keys()].some(name=>name.endsWith('.js'))) throw new Error('스크립트 없음')
  files.builtAt=lstatSync(index).mtime.toISOString()
  return files
}

export async function buildPreview(project) {
  if (project.kind==='demo') return new Map([['/index.html',readFileSync(join(home,'web','demo.html'))]])
  if (project.kind!=='vite') throw new Error('등록된 빌드 대상을 확인해 주세요.')
  try { return await buildSource(project) }
  catch (err) {
    try {
      const files=lastBuild(project)
      files.buildError=err.message.split('\n').slice(0,3).join(' ').slice(0,500)
      return files
    }
    catch { throw new Error(project.title+'의 소스와 기존 빌드를 모두 열지 못했어요. '+err.message.split('\n')[0]) }
  }
}
