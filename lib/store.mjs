import { DatabaseSync } from 'node:sqlite'
import { gzipSync, gunzipSync } from 'node:zlib'
import { lstatSync, mkdirSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join,resolve } from 'node:path'
import { initialize, transaction, versionStore } from './versions.mjs'
import { attachScene,matchingDraft,workspaceStore } from './timeline.mjs'
import {retentionStore} from './retention.mjs'
import { removeRecords } from './removal.mjs'
import {comparisonStore} from './comparisons.mjs'
import {firstCopy} from '../web/copies.mjs'
import {validAppearance} from '../web/appearance.mjs'
import {validDrawing,validAnchor,startId} from '../web/drawing.mjs'
import { defaults, keyIssue } from '../web/keymap.mjs'

const json = JSON.stringify
export function sessionKey(s) {
  if (typeof s !== 'string' || !/^[가-힣a-zA-Z0-9_-]{1,64}$/.test(s)) {
    throw new Error('세션 이름은 한글·영문·숫자·하이픈·밑줄 1~64자만 쓸 수 있어요.')
  }
  return s
}

function validate(fields) {
  if (!Array.isArray(fields) || fields.length > 500 || json(fields).length > 2_000_000) {
    throw new Error('시안의 변경 항목이 너무 많습니다.')
  }
  const seen = new Set()
  for (const entry of fields) {
    const {id, name, selector, note, dx, dy, sx, sy, box} = entry
    if (!Number.isSafeInteger(id) || id < 0 || seen.has(id) ||
      (entry.appearance!==undefined && (id>=startId || !validAppearance(entry.appearance))) ||
      (id>=firstCopy && id<startId ? !Number.isInteger(entry.copyOf) || entry.copyOf<=0 || entry.copyOf>=firstCopy ||
        !validAnchor(entry.scroll) || box?.w<=0 || box?.h<=0 : entry.copyOf!=null) ||
      (id>=startId ? !validDrawing(entry.drawing) || selector!=='' || box?.w<=0 || box?.h<=0 : entry.drawing!=null) ||
      ![name, selector, note].every(t => typeof t === 'string' && t.length <= 4000) ||
      ![dx, dy, sx, sy, box?.x, box?.y, box?.w, box?.h].every(n => Number.isFinite(n) && Math.abs(n) < 1e6) ||
      sx <= 0 || sy <= 0 || sx > 50 || sy > 50) throw new Error('유효하지 않은 요소입니다.')
    seen.add(id)
  }
}

function viewData(view) {
  if (view==null) return 'null'
  const {scrollX,scrollY,scroll}=view
  const coordinate=x=>Number.isFinite(x) && Math.abs(x)<1e8
  if (!coordinate(scrollX) || !coordinate(scrollY) || !Array.isArray(scroll) || scroll.length>5000 ||
      !scroll.every(item=>Array.isArray(item) && item.length===3 && Number.isSafeInteger(item[0]) &&
        item[0]>=0 && coordinate(item[1]) && coordinate(item[2]))) {
    throw new Error('스크롤 위치를 저장할 수 없어요.')
  }
  return json({scrollX,scrollY,scroll})
}

function backupForUpgrade(db,dir,version) {
  const folder=join(resolve(dir),'backups')
  const stamp=new Date().toISOString().replace(/[-:.]/g,'')
  const file=join(folder,'review-before-v'+version+'-'+stamp+'-'+randomUUID().slice(0,8)+'.sqlite')
  try {
    mkdirSync(folder,{recursive:true})
    if (!lstatSync(folder).isDirectory()) throw new Error('잘못된 백업 경로')
    // Let SQLite copy a consistent snapshot, including committed WAL data.
    // Only a verified, closed database is published as a usable backup.
    db.prepare('VACUUM main INTO ?').run(file+'.partial')
    const copy=new DatabaseSync(file+'.partial',{readOnly:true})
    try {
      if (copy.prepare('PRAGMA quick_check').get()?.quick_check!=='ok') throw new Error('보관함 검사 실패')
    } finally {copy.close()}
    renameSync(file+'.partial',file)
  } catch (cause) {
    throw new Error('기존 시안을 백업할 수 없어 이관을 중단했어요. 보관함의 backups 폴더와 디스크 여유 공간을 확인하세요.',{cause})
  }
}

export function storage(dir, scope, { readOnly = false } = {}) {
  const session = sessionKey(scope)
  if (!readOnly) mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'review.sqlite'), { readOnly, timeout: 5000 })
  let format
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys=ON')
    format=initialize(db,readOnly,version=>backupForUpgrade(db,dir,version))
  } catch (error) { db.close(); throw error }
  if (!readOnly) db.exec(`CREATE TABLE IF NOT EXISTS recent_sources (
    scope TEXT NOT NULL, key TEXT NOT NULL, location TEXT NOT NULL, updated TEXT NOT NULL,
    PRIMARY KEY(scope,key));
    CREATE TABLE IF NOT EXISTS scene_sources (
      scene_id INTEGER PRIMARY KEY REFERENCES scenes(id), title TEXT NOT NULL,
      kind TEXT NOT NULL, location TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS kept_versions (
      scene_id INTEGER NOT NULL, number INTEGER NOT NULL, PRIMARY KEY(scene_id,number),
      FOREIGN KEY(scene_id,number) REFERENCES versions(scene_id,number) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS editor_preferences (
      name TEXT PRIMARY KEY, value TEXT NOT NULL
    )`)
  // Keep a small index for the library. A list operation must not have to
  // inflate every compressed document, including canvases and fonts.
  const indexed=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='scene_sources'").get()
  const root=scopedStore(db,dir,session,{format,indexed,readOnly})
  if (!readOnly) {
    // Scene IDs are global and never reused. Only the local editor may follow
    // one to the owning store. CLI/MCP and every normal store call stay scoped.
    root.hasOtherProjects=()=>!!db.prepare('SELECT 1 FROM scenes WHERE scope<>? LIMIT 1').get(session)
    const lookup=db.prepare('SELECT scope,project_key FROM scene_tracks WHERE scene_id=?')
    const stores=new Map([[session,root]])
    root.forScene=(id,key)=>{
      const track=Number.isSafeInteger(id) && id>0 && lookup.get(id)
      if (!track || (key!==undefined && key!==track.project_key)) throw new Error('시안을 찾지 못했어요. 보관함을 다시 열어 주세요.')
      const owner=track.scope
      if (!stores.has(owner)) stores.set(owner,scopedStore(db,dir,sessionKey(owner),{format,indexed,readOnly}))
      return stores.get(owner)
    }
  }
  return root
}

// Reuse the same SQLite connection, lock and schema. A view must not open a
// second database, run cleanup, or switch the scope of an in-flight request.
function scopedStore(db,dir,session,{format,indexed,readOnly}) {
  const header = 'id,project,width,height,created,updated,revision'
  const pick = id => {
    db.prepare('DELETE FROM comparison_focus WHERE scope=?').run(session)
    db.prepare('INSERT INTO focus(scope,scene_id) VALUES (?,?) ON CONFLICT(scope) DO UPDATE SET scene_id=excluded.scene_id').run(session, id)
  }
  const ensure = id => {
    const row = db.prepare('SELECT ' + header + ' FROM scenes WHERE scope=? AND id=?').get(session, id)
    if (!row) throw new Error('이 세션에 해당 시안이 없어요.')
    return row
  }
  // Two editor windows may now have the same scene open. Its snapshot
  // is immutable. Keep the second writer's layout as a separate draft
  // without moving the original's discussion, versions or source mapping.
  function conflictCopy(id,revision,project,edits,view,now) {
    const current=ensure(id)
    if (current.project!==project || !Number.isSafeInteger(revision) || revision<1 || revision>=current.revision) {
      throw new Error('다른 창에서 바뀐 시안이에요. 보관함에서 다시 열어주세요.')
    }
    const next=db.prepare('UPDATE scene_counter SET last_id=last_id+1 RETURNING last_id').get().last_id
    db.prepare(`INSERT INTO scenes(id,scope,project,width,height,created,updated,snapshot,edits,view)
      SELECT ?,scope,project,width,height,?,?,snapshot,?,? FROM scenes WHERE scope=? AND id=?`)
      .run(next,now,now,json(edits),viewData(view),session,id)
    const suffix=(language()==='en'?' · Copy #':' · 사본 #')+next
    db.prepare(`INSERT INTO scene_tracks(scene_id,scope,project_key,screen)
      SELECT ?,scope,project_key,substr(screen,1,?)||? FROM scene_tracks WHERE scene_id=? AND scope=?`)
      .run(next,80-suffix.length,suffix,id,session)
    db.prepare(`INSERT INTO scene_sources(scene_id,title,kind,location)
      SELECT ?,title,kind,location FROM scene_sources WHERE scene_id=?`).run(next,id)
    pick(next)
    return {...ensure(next),conflictCopy:true}
  }
  function currentId() {
    return db.prepare('SELECT scene_id AS id FROM focus WHERE scope=?').get(session)?.id
  }
  function sceneSnapshot(id) {
    const row=db.prepare('SELECT snapshot FROM scenes WHERE scope=? AND id=?').get(session,id)
    if (!row) throw new Error('이 세션에 해당 시안이 없어요.')
    return JSON.parse(gunzipSync(row.snapshot).toString())
  }
  const needsUpgrade=()=>{throw new Error('기존 보관함을 사용 중이에요. 시안 창을 한 번 열어 버전 보관함을 준비해 주세요.')}
  const versions=format ? versionStore(db,session,{pick,sceneSnapshot,format}) :
    {currentDiscussion:needsUpgrade,review:needsUpgrade,history:needsUpgrade}
  const {recordResult,localHistory,checkpoint,pin,...versionApi}=versions
  // Preferences belong to this data directory, independently of scene history.
  function language() {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='editor_preferences'").get()) return 'ko'
    return db.prepare("SELECT value FROM editor_preferences WHERE name='language'").get()?.value==='en'?'en':'ko'
  }
  function keymap() {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='editor_keys'").get()) return defaults
    const keys={...defaults}
    for (const {action,binding} of db.prepare('SELECT action,binding FROM editor_keys').all()) {
      if (Object.hasOwn(defaults,action)) keys[action]=binding
    }
    if (Object.keys(keys).some(id=>keyIssue(keys,id,keys[id]))) return defaults
    return keys
  }
  function list(onlyId,{withSources=false}={},local=false) {
    const active=currentId()
    if (!format) return db.prepare('SELECT ' + header + ',json_array_length(edits) AS count FROM scenes WHERE scope=? AND (? IS NULL OR id=?) ORDER BY updated DESC,id DESC')
      .all(session,onlyId??null,onlyId??null).map(row => ({...row,active: row.id===active}))
    const sources=withSources && indexed
    // Measure compressed scenes and image payloads, not the database file or
    // backups. Shared originals belong to the scene, once for all versions.
    const usage=sources && format>=4
    return db.prepare(`SELECT s.id,s.project,s.width,s.height,s.created,s.updated,s.revision,
      ${format>=5?'ci.comparison_id AS comparisonId,c.title AS comparisonTitle,':''}
      ${local?'s.scope,':''}
      ${sources?'i.title AS sourceTitle,i.location AS sourcePath,i.kind AS sourceKind,':''}
      ${usage?'length(s.snapshot)+coalesce((SELECT length(png) FROM originals WHERE scene_id=s.id),0) AS sceneBytes,':''}
      ${format>=4?'t.project_key AS projectKey,w.title AS projectTitle,t.screen,base.seq AS baseProjectVersion,pin.seq AS pinnedProjectVersion,t.last_number AS lastNumber,':''}
      json_array_length(s.edits) AS count,b.number AS base,d.number AS pinned,
      (SELECT COUNT(*) FROM versions WHERE scene_id=s.id) AS versions,
      (v.number IS NULL OR v.edits<>s.edits${format>=3?' OR v.view<>s.view':''}) AS dirty
      FROM scenes s LEFT JOIN working_base b ON b.scene_id=s.id
      ${format>=5?'LEFT JOIN comparison_items ci ON ci.scene_id=s.id LEFT JOIN comparisons c ON c.id=ci.comparison_id':''}
      LEFT JOIN versions v ON b.scene_id=v.scene_id AND b.number=v.number
      LEFT JOIN discussions d ON d.scope=s.scope AND d.scene_id=s.id
      ${format>=4?`JOIN scene_tracks t ON t.scene_id=s.id
        JOIN workspaces w ON w.key=t.project_key AND w.scope=s.scope
        LEFT JOIN project_versions base ON base.scene_id=s.id AND base.number=b.number
        LEFT JOIN project_versions pin ON pin.scene_id=s.id AND pin.number=d.number`:''}
      ${sources?'LEFT JOIN scene_sources i ON i.scene_id=s.id':''}
      ${local?'':'WHERE s.scope=?'}${onlyId===undefined?'':' AND s.id=?'} ORDER BY s.updated DESC,s.id DESC`)
      .all(...(local?[]:[session]),...(onlyId===undefined?[]:[onlyId])).map(({sourceTitle,sourceKind,sourcePath,...row})=>({
        ...row,active:row.id===active,dirty:!!row.dirty,
        ...(sourceTitle ? {source:{key:row.project,title:sourceTitle,kind:sourceKind,location:sourcePath}} : {})
      }))
  }
  function editorIndex(knownRevision) {
    // Check changes in other connections and our own, inside the same read
    // transaction as both metadata lists. A focus event need not redraw Home.
    const snapshot=transaction(db,()=>{
      const {external,writes}=db.prepare('SELECT data_version AS external, total_changes() AS writes FROM pragma_data_version').get()
      const revision=external+'.'+writes
      if (revision===knownRevision) return null
      return {revision,rows:list(undefined,{withSources:true},true),history:localHistory()}
    },{readOnly:true})
    if (!snapshot) return null
    const {rows,history}=snapshot
    // Keys and v-numbers can collide across connections (e.g. the same
    // localhost URL). Use an existing scene as an opaque local reference.
    // No connection names or documents are needed for discovery.
    const groups=new Map(),owners=new Map(),byId=new Map()
    for (const row of rows) {
      const {scope,projectKey,id}=row
      const key=scope+':'+projectKey
      groups.set(key,Math.min(groups.get(key)??id,id))
      owners.set(scope,Math.min(owners.get(scope)??id,id))
    }
    for (const row of rows) {
      const {scope,projectKey}=row
      row.projectRef=groups.get(scope+':'+projectKey)
      row.groupKey=scope===session?projectKey:'@'+row.projectRef
      row.cleanupRef=scope===session?0:owners.get(scope)
      delete row.scope
      byId.set(row.id,row.groupKey)
    }
    for (const record of history) record.groupKey=byId.get(record.id)
    return snapshot
  }
  const api={
    ...versionApi,
    ...(!readOnly && {editorIndex,...retentionStore(db,session,dir)}),
    ...(format>=4 ? workspaceStore(db,session) : {}),
    scope:session,format,dataDir:resolve(dir),
    keymap,
    language,
    welcome:()=>!db.prepare("SELECT 1 FROM editor_preferences WHERE name='intro-1.4'").get(),
    dismissWelcome:()=>{db.prepare("INSERT OR REPLACE INTO editor_preferences VALUES ('intro-1.4','done')").run()},
    setLanguage(value) {
      if (!['ko','en'].includes(value)) throw new Error('지원하지 않는 언어예요.')
      db.prepare("INSERT OR REPLACE INTO editor_preferences VALUES ('language',?)").run(value)
      return value
    },
    setKey({id,binding,reset=false}) {
      return transaction(db,()=>{
        const keys=keymap()
        db.exec('CREATE TABLE IF NOT EXISTS editor_keys (action TEXT PRIMARY KEY,binding TEXT NOT NULL)')
        if (reset===true) {
          db.exec('DELETE FROM editor_keys')
          return defaults
        }
        const issue=keyIssue(keys,id,binding)
        if (issue) throw new Error(issue)
        if (binding===defaults[id]) db.prepare('DELETE FROM editor_keys WHERE action=?').run(id)
        else db.prepare('INSERT OR REPLACE INTO editor_keys VALUES (?,?)').run(id,binding)
        return {...keys,[id]:binding}
      })
    },
    remove:options=>removeRecords(db,session,dir,options),
    currentId,
    sources() {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='recent_sources'").get()) return []
      return db.prepare('SELECT key,location FROM recent_sources WHERE scope=? ORDER BY updated DESC,key')
        .all(session)
    },
    remember({key,location}) {
      if (!/^(url|file)-[a-f0-9]{20}$/.test(key) || !location || location.length>2048) throw new Error('열었던 주소를 확인해 주세요.')
      db.prepare('INSERT OR REPLACE INTO recent_sources VALUES (?,?,?,?)').run(session,key,location,new Date().toISOString())
    },
    forget(key) {
      transaction(db,()=>{
        db.prepare('DELETE FROM recent_sources WHERE scope=? AND key=?').run(session,key)
        db.prepare('DELETE FROM source_flags WHERE scope=? AND source=?').run(session,key)
        db.prepare('DELETE FROM source_projects WHERE scope=? AND source=?').run(session,key)
      })
    },
    list:(id,options)=>list(id,options),
    get(id = currentId()) {
      if (!id) return null
      const row = db.prepare('SELECT * FROM scenes WHERE scope=? AND id=?').get(session, id)
      if (!row) throw new Error('이 세션에 해당 시안이 없어요.')
      return {...row, snapshot: JSON.parse(gunzipSync(row.snapshot).toString()), edits: JSON.parse(row.edits),view:JSON.parse(row.view??'null')}
    },
    focus(id) {
      const row = ensure(id)
      pick(id)
      return row
    },
    save({id, project, width, height, snapshot, edits, revision, view, track={}, reuseUntouched=false, preserveConflict=false},commit=fn=>transaction(db,fn)) {
      validate(edits)
      const now = new Date().toISOString()
      let data
      if (!id) {
        if (!/^[a-z0-9_-]{1,40}$/.test(project) || ![width,height].every(n => Number.isInteger(n) && n >= 120 && n <= 8192) ||
            typeof snapshot?.html !== 'string' || !snapshot.html || snapshot.html.length > 40_000_000) {
          throw new Error('화면을 저장할 수 없어요. 화면 크기와 내용을 확인해 주세요.')
        }
        data = gzipSync(json(snapshot), {level: 3})
      }
      return commit(()=>{
        if (!id) {
          const src=snapshot.source
          const english=language()==='en'
          const firstScreen=english?'Home':'첫 화면'
          if (reuseUntouched && !edits.length && view==null && !snapshot.imported &&
              !track.newTitle && (!track.projectKey || track.continuing) && !track.resultOf) {
            const prior=matchingDraft(db,session,project,src,track,firstScreen,width,height,data)
            if (prior) {
              pick(prior)
              return ensure(prior)
            }
          }
          id = db.prepare('UPDATE scene_counter SET last_id=last_id+1 RETURNING last_id').get().last_id
          db.prepare('INSERT INTO scenes(id,scope,project,width,height,created,updated,snapshot,edits,view) VALUES (?,?,?,?,?,?,?,?,?,?)')
            .run(id,session, project, width, height, now, now, data, json(edits),viewData(view))
          attachScene(db,session,id,project,src,track,firstScreen)
          if (track.resultOf) recordResult(id,1,english?'Implementation':'반영 결과')
          if (src?.key===project && ['demo','file','url','vite','self'].includes(src.kind) &&
              [src.title,src.location].every(s=>typeof s==='string' && s.length<=4096)) {
            db.prepare('INSERT INTO scene_sources(scene_id,title,kind,location) VALUES(?,?,?,?)')
              .run(id,src.title,src.kind,src.location)
          }
        } else {
          const result = db.prepare('UPDATE scenes SET updated=?, edits=?,view=COALESCE(?,view),revision=revision+1 WHERE scope=? AND id=? AND revision=?')
            .run(now, json(edits),view===undefined?null:viewData(view), session, id, revision)
          if (!result.changes) {
            if (preserveConflict) return conflictCopy(id,revision,project,edits,view,now)
            throw new Error('다른 창에서 바뀐 시안이에요. 보관함에서 다시 열어주세요.')
          }
        }
        pick(id)
        return ensure(id)
      })
    },
    close() { db.close() },
  }
  if (!readOnly) Object.assign(api,comparisonStore(db,session,{list,save:api.save,get:api.get,checkpoint,pin,pick,language}))
  return api
}
