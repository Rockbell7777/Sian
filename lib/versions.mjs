import {createTimeline,addToTimeline} from './timeline.mjs'
import {createComparisons,discussionSet} from './comparisons.mjs'

// A scene owns one immutable DOM snapshot and a working set of edits.
// A version records only a point-in-time copy of the edits and its ancestry.
// The discussion pointer is independent of the editor's active scene.
export function transaction(db, fn, {readOnly=false}={}) {
  db.exec(readOnly?'BEGIN':'BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const schemaVersion=5
export function initialize(db, readOnly, backup) {
  const {user_version:format} = db.prepare('PRAGMA user_version').get()
  if (format > schemaVersion) throw new Error('더 최근 형식의 보관함이에요. 시안을 업데이트해 주세요.')
  if (format === schemaVersion || readOnly) return format
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='scenes'").get()) backup(schemaVersion)
  return transaction(db,()=>{
    const current = db.prepare('PRAGMA user_version').get().user_version
    if (current === schemaVersion) return current
    if (current!==format) throw new Error('다른 창에서 보관함을 바꿨어요. 시안을 다시 열어 주세요.')
    // The first two tables were also used in the original unversioned build.
    db.exec(`
      CREATE TABLE IF NOT EXISTS scenes (
        id INTEGER PRIMARY KEY, scope TEXT NOT NULL, project TEXT NOT NULL,
        width INTEGER NOT NULL, height INTEGER NOT NULL, created TEXT NOT NULL,
        updated TEXT NOT NULL, snapshot BLOB NOT NULL, edits TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS scenes_order ON scenes(scope, updated DESC);
      CREATE TABLE IF NOT EXISTS focus (
        scope TEXT PRIMARY KEY, scene_id INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS versions (
        scene_id INTEGER NOT NULL REFERENCES scenes(id),
        number INTEGER NOT NULL CHECK(number > 0),
        revision INTEGER NOT NULL, parent INTEGER, created TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('discussion','backup')),
        title TEXT NOT NULL DEFAULT '', edits TEXT NOT NULL,
        PRIMARY KEY (scene_id,number),
        FOREIGN KEY (scene_id,parent) REFERENCES versions(scene_id,number)
      );
      CREATE TABLE IF NOT EXISTS working_base (
        scene_id INTEGER PRIMARY KEY, number INTEGER NOT NULL,
        FOREIGN KEY (scene_id,number) REFERENCES versions(scene_id,number)
      );
      CREATE TABLE IF NOT EXISTS discussions (
        scope TEXT PRIMARY KEY, scene_id INTEGER NOT NULL, number INTEGER NOT NULL,
        FOREIGN KEY (scene_id,number) REFERENCES versions(scene_id,number)
      );
      CREATE TABLE IF NOT EXISTS originals (
        scene_id INTEGER PRIMARY KEY REFERENCES scenes(id), png BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS renders (
        scene_id INTEGER NOT NULL, number INTEGER NOT NULL,
        bounds TEXT NOT NULL, draft BLOB NOT NULL, marked BLOB NOT NULL,
        PRIMARY KEY (scene_id,number),
        FOREIGN KEY (scene_id,number) REFERENCES versions(scene_id,number)
      );
    `)
    // A stale handoff has images but not the old edits. Keep that table intact
    // and never combine stale pixels with a newer working copy.
    if (!current && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='handoff'").get()) {
      db.exec(`
        INSERT OR IGNORE INTO versions(scene_id,number,revision,parent,created,kind,edits)
          SELECT s.id,1,s.revision,NULL,s.updated,'discussion',s.edits FROM scenes s
          JOIN handoff h ON h.scope=s.scope AND h.scene_id=s.id AND h.revision=s.revision;
        INSERT OR IGNORE INTO working_base SELECT scene_id,number FROM versions;
        INSERT OR IGNORE INTO discussions SELECT s.scope,s.id,v.number FROM scenes s JOIN versions v ON v.scene_id=s.id;
        INSERT OR IGNORE INTO originals SELECT h.scene_id,h.original FROM handoff h JOIN versions v
          ON h.scene_id=v.scene_id AND h.revision=v.revision;
        INSERT OR IGNORE INTO renders SELECT h.scene_id,v.number,h.bounds,h.draft,h.marked FROM handoff h JOIN versions v
          ON h.scene_id=v.scene_id AND h.revision=v.revision;
      `)
    }
    // A discussion pinned by a pre-MCP build never grants a new connection
    // permission to read it. Explicitly prepare or re-select it in this build.
    db.exec(`CREATE TABLE IF NOT EXISTS mcp_access (
      scope TEXT PRIMARY KEY REFERENCES discussions(scope) ON DELETE CASCADE,
      scene_id INTEGER NOT NULL, number INTEGER NOT NULL,
      FOREIGN KEY(scene_id,number) REFERENCES versions(scene_id,number)
    )`)
    for (const table of ['scenes','versions']) {
      if (!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name==='view')) {
        db.exec('ALTER TABLE '+table+" ADD COLUMN view TEXT NOT NULL DEFAULT 'null'")
      }
    }
    if (!db.prepare('PRAGMA table_info(renders)').all().some(c=>c.name==='original')) {
      db.exec('ALTER TABLE renders ADD COLUMN original BLOB')
    }
    if (current<4) createTimeline(db)
    createComparisons(db)
    db.exec('PRAGMA user_version='+schemaVersion)
    return schemaVersion
  })
}

const now=()=>new Date().toISOString()
const positive=n=>Number.isSafeInteger(n) && n>0
function requireId(id) {
  if (!positive(id)) throw new Error('시안 번호가 올바르지 않아요.')
}
function requireVersion(n) {
  if (!positive(n)) throw new Error('버전 번호가 올바르지 않아요.')
}
function label(text) {
  if (typeof text!=='string' || text.trim().length>80 || /[\r\n\0]/.test(text)) {
    throw new Error('버전 이름은 한 줄로 80자까지 입력해 주세요.')
  }
  return text.trim()
}

const basicColumns = `s.id,s.project,s.width,s.height,v.number AS version,
  v.revision,v.created,v.parent,v.kind,v.title,
  json_array_length(v.edits) AS count,
  json_extract(v.edits,'$[0].name') AS firstName,
  d.number IS NOT NULL AS pinned,r.number IS NOT NULL AS ready,
  b.number IS NOT NULL AS base`
const basicTables = `FROM versions v JOIN scenes s ON s.id=v.scene_id
  LEFT JOIN discussions d ON d.scope=s.scope AND d.scene_id=s.id AND d.number=v.number
  LEFT JOIN working_base b ON b.scene_id=s.id AND b.number=v.number
  LEFT JOIN renders r ON r.scene_id=s.id AND r.number=v.number`
function meta(row) {
  if (!row) return null
  const {firstName,...data}=row
  return {...data, title:row.title || (row.kind==='backup'?'복원 전 초안':
    firstName ? firstName+(row.count>1?' 외 '+(row.count-1)+'개':'') : '원본 장면'),
    pinned:!!row.pinned,ready:!!row.ready,base:!!row.base}
}

export function versionStore(db, session, {pick, sceneSnapshot, format}) {
  const columns=basicColumns+(format>=4?`,
    t.project_key AS projectKey,t.screen,w.title AS projectTitle,p.seq AS projectVersion,
    prev.seq AS parentProjectVersion,source.seq AS resultOf`:'')
  const tables=basicTables+(format>=4?`
    JOIN scene_tracks t ON t.scene_id=s.id
    JOIN workspaces w ON w.scope=t.scope AND w.key=t.project_key
    LEFT JOIN project_versions p ON p.scene_id=s.id AND p.number=v.number
    LEFT JOIN project_versions prev ON prev.scene_id=s.id AND prev.number=v.parent
    LEFT JOIN project_versions source ON p.number=1 AND source.scene_id=t.result_scene AND source.number=t.result_number`:'')
  const original=format>=3 ? 'COALESCE(r.original,o.png)' : 'o.png'
  function working(id, expectedRevision) {
    requireId(id)
    const row=db.prepare(`SELECT s.revision,s.edits,s.view,b.number AS base,v.edits AS baseEdits,v.view AS baseView,v.kind AS baseKind
      FROM scenes s LEFT JOIN working_base b ON s.id=b.scene_id
      LEFT JOIN versions v ON v.scene_id=s.id AND v.number=b.number WHERE s.scope=? AND s.id=?`).get(session,id)
    if (!row) throw new Error('이 세션에 해당 시안이 없어요.')
    if (expectedRevision!==row.revision) throw new Error('초안이 바뀌었어요. 보관함에서 최신 상태를 확인해 주세요.')
    return row
  }
  function rowFor(id, version) {
    requireId(id)
    requireVersion(version)
    const row=db.prepare(`SELECT ${columns},v.edits,${format>=3?'v.view':"'null' AS view"} ${tables} WHERE s.scope=? AND s.id=? AND v.number=?`).get(session,id,version)
    if (!row) throw new Error('이 세션에 해당 버전이 없어요.')
    return row
  }
  function versionMeta(id, version) {
    const {edits,view,...row}=rowFor(id,version)
    return meta(row)
  }
  function currentDiscussion() {
    const access=format>=2 ?
      'EXISTS(SELECT 1 FROM mcp_access a WHERE a.scope=s.scope AND a.scene_id=s.id AND a.number=v.number)' : '0'
    const row=meta(db.prepare(`SELECT ${columns}, ${access} AS shared ${tables} WHERE s.scope=? AND d.number IS NOT NULL`).get(session))
    if (!row) return null
    const comparison=format>=5?discussionSet(db,session):undefined
    return {...row,shared:!!row.shared,...(comparison?{comparison}:{})}
  }
  function keep(id,version,enabled) {
    if (typeof enabled!=='boolean') throw new Error('보관 설정을 확인해 주세요.')
    return transaction(db,()=>{
      rowFor(id,version)
      if (enabled) db.prepare('INSERT OR IGNORE INTO kept_versions VALUES (?,?)').run(id,version)
      else db.prepare('DELETE FROM kept_versions WHERE scene_id=? AND number=?').run(id,version)
      return enabled
    })
  }
  function history(id, {discussionsOnly=false,library=false}={},local=false) {
    if (id!==undefined) requireId(id)
    // The editor reads these properties locally. CLI and MCP do not need them.
    const extra=library?`, EXISTS(SELECT 1 FROM kept_versions k WHERE k.scene_id=s.id AND k.number=v.number) AS kept,
      coalesce(length(r.original),0)+coalesce(length(r.draft),0)+coalesce(length(r.marked),0) AS imageBytes`:''
    const access=local?', EXISTS(SELECT 1 FROM mcp_access a WHERE a.scope=s.scope AND a.scene_id=s.id AND a.number=v.number) AS shared':''
    const rows=db.prepare(`SELECT ${columns}${extra}${access} ${tables}
      WHERE ${local?'':'s.scope=? AND '}(? IS NULL OR s.id=?) AND (?=0 OR v.kind='discussion')
      ORDER BY v.created DESC, v.rowid DESC`)
      .all(...(local?[]:[session]),id??null,id??null,Number(discussionsOnly))
    return rows.map(row=>library?{...meta(row),kept:!!row.kept,autoTitle:!row.title,firstLabel:row.firstName}:meta(row))
  }
  function base(id, number) {
    db.prepare('INSERT OR REPLACE INTO working_base(scene_id,number) VALUES (?,?)').run(id,number)
  }
  function pin(id, version) {
    // Re-selecting just one version revokes the entire previous group too.
    db.prepare('DELETE FROM discussions WHERE scope=?').run(session)
    db.prepare('INSERT OR REPLACE INTO discussions(scope,scene_id,number) VALUES (?,?,?)').run(session,id,version)
    db.prepare('INSERT OR REPLACE INTO mcp_access(scope,scene_id,number) VALUES (?,?,?)').run(session,id,version)
  }
  function unpin(id, version) {
    requireId(id)
    requireVersion(version)
    const result=db.prepare('DELETE FROM discussions WHERE scope=? AND scene_id=? AND number=?').run(session,id,version)
    if (!result.changes) throw new Error('토론 대상이 바뀌었어요. 보관함을 다시 열어 주세요.')
  }
  function insert(id, row, kind, title='') {
    const {number}=db.prepare('UPDATE scene_tracks SET last_number=last_number+1 WHERE scene_id=? AND scope=? RETURNING last_number AS number').get(id,session)
    db.prepare(`INSERT INTO versions(scene_id,number,revision,parent,created,kind,title,edits,view)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id,number,row.revision,row.base,now(),kind,label(title),row.edits,row.view)
    if (kind==='discussion') addToTimeline(db,id,number)
    return number
  }
  // Recording an implementation creates a fresh snapshot, not an MCP grant.
  // This helper runs inside the same transaction as the scene insert.
  function recordResult(id,revision,title) {
    const row=working(id,revision)
    if (row.base || row.edits!=='[]') throw new Error('새로 불러온 화면을 선택하세요.')
    const version=insert(id,row,'discussion',title)
    base(id,version)
    return versionMeta(id,version)
  }
  // Commit the edits before any browser work. Rendering can fail or be retried
  // without losing the user's chosen point in time.
  function checkpoint(id,revision,title='') {
    const row=working(id,revision)
    const reused=row.baseKind==='discussion' && row.edits===row.baseEdits && row.view===row.baseView
    const version=reused ? row.base : insert(id,row,'discussion',title)
    base(id,version)
    return {...versionMeta(id,version),reused}
  }
  function publish(id, revision, title='') {
    return transaction(db,()=>{
      const {version,reused}=checkpoint(id,revision,title)
      pin(id,version)
      pick(id)
      return {...versionMeta(id,version),reused}
    })
  }
  function repin(id, version) {
    return transaction(db,()=>{
      const chosen=versionMeta(id,version)
      if (chosen.kind!=='discussion') throw new Error('보호된 초안은 복원 후 토론 준비를 눌러 주세요.')
      pin(id,version)
      return {...chosen,pinned:true}
    })
  }
  function rename(id, version, name) {
    return transaction(db,()=>{
      rowFor(id,version)
      db.prepare('UPDATE versions SET title=? WHERE scene_id=? AND number=?').run(label(name),id,version)
      return versionMeta(id,version)
    })
  }
  function restore(id,version,revision) {
    return transaction(db,()=>{
      const row=working(id,revision)
      const target=rowFor(id,version)
      const dirty=row.edits!==row.baseEdits || row.view!==row.baseView
      const backup=dirty && (row.edits!==target.edits || row.view!==target.view) ? insert(id,row,'backup') : null
      db.prepare('UPDATE scenes SET edits=?,view=?,revision=revision+1,updated=? WHERE scope=? AND id=?')
        .run(target.edits,target.view,now(),session,id)
      base(id,version)
      pick(id)
      return {id,version,backup}
    })
  }
  function cache(id,version,bounds,images) {
    return transaction(db,()=>{
      const item=versionMeta(id,version)
      if (!Array.isArray(bounds) || item.count!==bounds.length ||
          !['original','draft','marked'].every(k=>images[k] instanceof Uint8Array && images[k].length>0)) {
        throw new Error('시안의 이미지나 좌표가 완성되지 않았어요.')
      }
      // A scrolled version needs its own unedited picture at exactly that offset.
      const scrolled=rowFor(id,version).view!=='null'
      if (!scrolled) db.prepare('INSERT OR IGNORE INTO originals(scene_id,png) VALUES (?,?)').run(id,images.original)
      db.prepare('INSERT OR IGNORE INTO renders(scene_id,number,bounds,draft,marked,original) VALUES (?,?,?,?,?,?)')
        .run(id,version,JSON.stringify(bounds),images.draft,images.marked,scrolled?images.original:null)
    })
  }
  function images(id,version) {
    requireId(id)
    requireVersion(version)
    const data=db.prepare(`SELECT r.bounds,${original} AS original,r.draft,r.marked
      FROM renders r LEFT JOIN originals o ON r.scene_id=o.scene_id JOIN scenes s ON r.scene_id=s.id
      WHERE s.scope=? AND s.id=? AND r.number=?`).get(session,id,version)
    if (!data) return null
    const {bounds,...images}=data
    return {bounds:JSON.parse(bounds),images}
  }
  function picture(id,version,key,limit=Number.MAX_SAFE_INTEGER) {
    requireId(id)
    requireVersion(version)
    if (!['original','draft','marked'].includes(key)) throw new Error('이미지 종류를 확인해 주세요.')
    const field={original,draft:'r.draft',marked:'r.marked'}[key]
    return db.prepare(`SELECT length(${field}) AS bytes, CASE WHEN length(${field})<=? THEN ${field} END AS png
      FROM renders r LEFT JOIN originals o ON r.scene_id=o.scene_id JOIN scenes s ON s.id=r.scene_id
      WHERE s.scope=? AND r.scene_id=? AND r.number=?`).get(limit,session,id,version)
  }
  function details(id,version,allowBackup=false) {
    const record=review(id,version,{withSnapshot:false,allowBackup})
    const bounds=db.prepare('SELECT bounds FROM renders WHERE scene_id=? AND number=?').get(record.id,record.version)?.bounds
    return {record, bounds:bounds && JSON.parse(bounds)}
  }
  // Standalone readers must never drift to the auto-saved editor focus.
  function review(id,version,{allowBackup=false,withSnapshot=true}={}) {
    if (id===undefined) id=currentDiscussion()?.id
    if (id===undefined) return null
    requireId(id)
    if (version===undefined) {
      const active=currentDiscussion()
      version=active?.id===id ? active.version :
        db.prepare(`SELECT MAX(number) AS n FROM versions v JOIN scenes s ON s.id=v.scene_id
          WHERE s.scope=? AND s.id=? AND v.kind='discussion'`).get(session,id)?.n
      if (!version) return null
    }
    const {edits,view,...row}=rowFor(id,version)
    if (!allowBackup && row.kind!=='discussion') throw new Error('복원용 초안은 토론 버전이 아니에요.')
    const result={...meta(row),edits:JSON.parse(edits),view:JSON.parse(view)}
    if (withSnapshot) result.snapshot=sceneSnapshot(id)
    return result
  }
  function sharedReview(read,requested) {
    // One short, synchronous read transaction. An edit, revoke or pin from
    // the UI cannot pair one version's annotations with another's pixels.
    db.exec('BEGIN')
    try {
      let item=currentDiscussion()
      if (!item?.shared || item.kind!=='discussion') return null
      const refs=item.comparison
      const member=refs?.items.find(r=>r.id===requested?.id && r.version===requested.version)
      if (member) item={...versionMeta(member.id,member.version),comparison:refs}
      if ((requested?.id!==undefined && requested.id!==item.id) ||
          (requested?.version!==undefined && requested.version!==item.version)) return null
      const {id,version}=item
      return read(item,()=>details(id,version),(key,limit)=>picture(id,version,key,limit))
    } finally { db.exec('COMMIT') }
  }
  return {currentDiscussion,sharedReview,history:(id,options)=>history(id,options),
    localHistory:()=>history(undefined,{library:true},true),keep,versionMeta,publish,repin,unpin,rename,restore,cache,images,review,details,picture,recordResult,checkpoint,pin}
}
