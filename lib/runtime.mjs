import {readFileSync,existsSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'

export const home=fileURLToPath(new URL('../',import.meta.url))
export const version=JSON.parse(readFileSync(join(home,'package.json'),'utf8')).version
export const brand=Object.freeze(JSON.parse(readFileSync(join(home,'brand.json'),'utf8')))
if (!/^[A-Za-z][A-Za-z0-9_-]{0,48}$/.test(brand.executable) ||
    ![brand.name,brand.latin,brand.tagline].every(s=>typeof s==='string' && s.trim() && s.length<65)) {
  throw new Error('brand.json의 제품명과 실행 파일명을 확인하세요.')
}

// The Windows launcher sets SIAN_EXE to its path, never to its runtime cache.
// A local copy beside the checkout reuses the checkout's existing library.
export function runtime(env=process.env) {
  const exe=env.SIAN_EXE && resolve(env.SIAN_EXE)
  const folder=exe ? dirname(exe) : home
  const checkout=!exe || (existsSync(join(folder,'review.mjs')) && existsSync(join(folder,'lib','store.mjs')))
  const dataDir=env.SIAN_DATA_DIR ? resolve(env.SIAN_DATA_DIR) :
    checkout ? join(folder,'.local') : join(env.LOCALAPPDATA || join(homedir(),'AppData','Local'),'Sian','data')
  return {folder,dataDir,command:exe || process.execPath,args:exe?[]:[join(home,'review.mjs')],checkout}
}

export function connection(session,rt=runtime()) {
  const {command,args,dataDir}=rt
  const entry={command,args:[...args,'mcp','--session',session],env:{SIAN_DATA_DIR:dataDir}}
  const q=JSON.stringify
  const json=q({mcpServers:{sian:entry}},null,2)
  const codex=['[mcp_servers.sian]','command = '+q(command),'args = '+q(entry.args),
    '[mcp_servers.sian.env]','SIAN_DATA_DIR = '+q(dataDir)].join('\n')
  const quote=s=>"'"+s.replaceAll("'","''")+"'"
  const defaultDir=runtime({SIAN_EXE:process.env.SIAN_EXE,LOCALAPPDATA:process.env.LOCALAPPDATA}).dataDir
  const profile=dataDir===defaultDir?'':' --data-dir '+quote(dataDir)
  const powerShell='& '+[command,...args].map(quote).join(' ')
  const cli=powerShell+' read --session '+session+' --json'+profile
  const guide=powerShell+' --guide --session '+session+profile
  return {entry,json,codex,cli,guide,powerShell,profile,dataDir,version}
}
