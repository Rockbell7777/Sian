import {createHash,randomUUID} from 'node:crypto'
import {basename,dirname} from 'node:path'

// A project groups sources without granting permission to open any of them.
// The stable (scene, number) pair remains the address of an old CLI/MCP link.
const keyFor=(prefix,text)=>prefix+'-'+createHash('sha256').update(text).digest('hex').slice(0,20)
const clean=value=>String(value || '').replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,80)
function name(value) {
  if (typeof value!=='string' || !value.trim() || clean(value)!==value.trim()) throw new Error('한 줄로 이름을 1~80자 입력하세요.')
  return value.trim()
}

function defaults(project,source,start='첫 화면') {
  if (source?.kind==='url') {
    try {
      const u=new URL(source.location)
      return {key:keyFor('server',u.origin),title:u.host,screen:u.pathname==='/'?start:clean(u.pathname)}
    } catch { /* Keep a broken legacy link local to its original project. */ }
  }
  if (source?.kind==='file' && source.location) {
    const dir=dirname(source.location)
    const key=keyFor('folder',process.platform==='win32'?dir.toLowerCase():dir)
    return {key,title:clean(basename(dir))||clean(source.title),screen:clean(source.title)}
  }
  return {key:project,title:clean(source?.title)||(project==='demo'?'여행 노트':project),screen:start}
}

export function createTimeline(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workspaces (
      scope TEXT NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL,
      last_version INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(scope,key)
    );
    CREATE TABLE IF NOT EXISTS scene_tracks (
      scene_id INTEGER PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
      scope TEXT NOT NULL, project_key TEXT NOT NULL, screen TEXT NOT NULL,
      last_number INTEGER NOT NULL DEFAULT 0,
      result_scene INTEGER, result_number INTEGER,
      FOREIGN KEY(scope,project_key) REFERENCES workspaces(scope,key),
      FOREIGN KEY(result_scene,result_number) REFERENCES versions(scene_id,number) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS track_project ON scene_tracks(scope,project_key);
    CREATE TABLE IF NOT EXISTS project_versions (
      scene_id INTEGER NOT NULL, number INTEGER NOT NULL, scope TEXT NOT NULL,
      project_key TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>0),
      PRIMARY KEY(scene_id,number), UNIQUE(scope,project_key,seq),
      FOREIGN KEY(scene_id,number) REFERENCES versions(scene_id,number) ON DELETE CASCADE,
      FOREIGN KEY(scope,project_key) REFERENCES workspaces(scope,key)
    );
    CREATE TABLE IF NOT EXISTS source_projects (
      scope TEXT NOT NULL, source TEXT NOT NULL, project_key TEXT NOT NULL,
      PRIMARY KEY(scope,source),
      FOREIGN KEY(scope,project_key) REFERENCES workspaces(scope,key)
    );
    CREATE TABLE IF NOT EXISTS source_flags (
      scope TEXT NOT NULL, source TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('detached','saved')),
      PRIMARY KEY(scope,source)
    );
    CREATE TABLE IF NOT EXISTS scene_counter (
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_id INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO scene_counter SELECT 1,COALESCE(MAX(id),0) FROM scenes;
  `)
  const indexed=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='scene_sources'").get()
  // Migration is metadata-only. Never re-render existing previews or inflate
  // all the original pages. Ties use the original SQLite insertion order.
  const scenes=db.prepare(`SELECT s.id,s.scope,s.project${indexed?',i.kind,i.title,i.location':''} FROM scenes s
    ${indexed?'LEFT JOIN scene_sources i ON s.id=i.scene_id':''}
    LEFT JOIN scene_tracks t ON t.scene_id=s.id WHERE t.scene_id IS NULL ORDER BY s.id`).all()
  for (const r of scenes) attachScene(db,r.scope,r.id,r.project,r)
  db.exec(`UPDATE scene_tracks SET last_number=MAX(last_number,COALESCE((
    SELECT MAX(v.number) FROM versions v WHERE v.scene_id=scene_tracks.scene_id),0))`)
  const past=db.prepare(`SELECT v.scene_id,v.number FROM versions v LEFT JOIN project_versions p
    ON v.scene_id=p.scene_id AND v.number=p.number
    WHERE v.kind='discussion' AND p.seq IS NULL ORDER BY v.created,v.rowid`).all()
  for (const r of past) addToTimeline(db,r.scene_id,r.number)
}

function sourceKey(db,scope,project,fallback) {
  return db.prepare('SELECT project_key FROM source_projects WHERE scope=? AND source=?').get(scope,project)?.project_key || fallback
}

// A repeat open can reuse an untouched draft, never a manually edited or
// versioned scene. Compare the complete compressed snapshot, not just its URL.
export function matchingDraft(db,scope,project,source,track,start,width,height,data) {
  const inferred=defaults(project,source,start)
  const key=track.projectKey||sourceKey(db,scope,project,inferred.key)
  return db.prepare(`SELECT s.id FROM scenes s JOIN scene_tracks t ON t.scene_id=s.id
    WHERE s.scope=? AND s.project=? AND t.project_key=? AND t.screen=?
    AND s.revision=1 AND s.edits='[]' AND s.view='null'
    AND t.last_number=0 AND t.result_scene IS NULL
    AND s.width=? AND s.height=? AND s.snapshot=?
    ORDER BY s.updated DESC,s.id DESC LIMIT 1`)
    .get(scope,project,key,clean(track.screen)||inferred.screen,width,height,data)?.id
}

export function attachScene(db,scope,id,project,source,options={},start) {
  const inferred=defaults(project,source,start)
  let key=options.projectKey
  let title=inferred.title
  let screen=clean(options.screen)||inferred.screen
  const parent=options.resultOf
  if(parent) {
    const match=db.prepare(`SELECT t.project_key,t.screen FROM scene_tracks t
      JOIN project_versions p ON p.scene_id=t.scene_id
      WHERE t.scope=? AND p.scene_id=? AND p.number=?`).get(scope,parent.id,parent.version)
    if (!match || (key && key!==match.project_key)) throw new Error('이 프로젝트에 원래 제안이 없어요.')
    key=match.project_key
    screen=match.screen
  }
  if (options.newTitle) {
    if (key || parent) throw new Error('기존 프로젝트와 새 이름 중 하나만 선택하세요.')
    key='custom-'+randomUUID()
    title=name(options.newTitle)
  } else if (key) {
    const existing=db.prepare('SELECT title FROM workspaces WHERE scope=? AND key=?').get(scope,key)
    if (!existing?.title && !options.preset) throw new Error('이 세션에서 선택한 프로젝트를 찾지 못했어요.')
    title=existing?.title||clean(options.preset)
  } else {
    key=sourceKey(db,scope,project,inferred.key)
  }
  db.prepare("INSERT INTO workspaces(scope,key,title) VALUES(?,?,?) ON CONFLICT(scope,key) DO UPDATE SET title=excluded.title WHERE title=''").run(scope,key,title)
  // Continuing a stored screen should not change the default destination
  // another window selected for that same path.
  if (!parent && !options.continuing && (options.newTitle || options.projectKey)) {
    db.prepare('INSERT OR REPLACE INTO source_projects VALUES(?,?,?)').run(scope,project,key)
  }
  db.prepare('INSERT INTO scene_tracks(scene_id,scope,project_key,screen,result_scene,result_number) VALUES(?,?,?,?,?,?)')
    .run(id,scope,key,screen,parent?.id??null,parent?.version??null)
}

export function addToTimeline(db,id,number) {
  const {scope,project_key}=db.prepare('SELECT scope,project_key FROM scene_tracks WHERE scene_id=?').get(id)
  const {last_version}=db.prepare(`UPDATE workspaces SET last_version=last_version+1
    WHERE scope=? AND key=? RETURNING last_version`).get(scope,project_key)
  db.prepare('INSERT INTO project_versions VALUES(?,?,?,?,?)').run(id,number,scope,project_key,last_version)
}

export function workspaceStore(db,scope) {
  return {
    // Preview the same target that attachScene() would choose on first save.
    // Looking up a shortcut never creates a project or records a visit.
    workspaceFor(source) {
      const inferred=defaults(source.key,source)
      const key=sourceKey(db,scope,source.key,inferred.key)
      const saved=db.prepare('SELECT title FROM workspaces WHERE scope=? AND key=?').get(scope,key)
      return saved?.title || inferred.title
    },
    workspaces() {
      return db.prepare(`SELECT key,title FROM workspaces w WHERE scope=?
        AND EXISTS (SELECT 1 FROM scene_tracks t WHERE t.scope=w.scope AND t.project_key=w.key)
        ORDER BY title COLLATE NOCASE,key`).all(scope)
    },
    nameScreen(id,screen) {
      const r=db.prepare('UPDATE scene_tracks SET screen=? WHERE scope=? AND scene_id=?').run(name(screen),scope,id)
      if (!r.changes) throw new Error('화면을 찾지 못했어요.')
    },
    nameProject(key,title) {
      const r=db.prepare('UPDATE workspaces SET title=? WHERE scope=? AND key=?').run(name(title),scope,key)
      if (!r.changes) throw new Error('프로젝트를 찾지 못했어요.')
    },
    findVersion(key,seq) {
      const row=db.prepare('SELECT scene_id AS id, number AS version FROM project_versions WHERE scope=? AND project_key=? AND seq=?')
        .get(scope,key,seq)
      if (!row) throw new Error('해당 프로젝트 버전을 찾지 못했어요.')
      return row
    },
    sourceFlags() {
      return Object.fromEntries(db.prepare('SELECT source,state FROM source_flags WHERE scope=?').all(scope).map(r=>[r.source,r.state]))
    },
    flagSource(source,state) {
      if (!/^[a-z0-9_-]{1,40}$/.test(source) || source==='demo') throw new Error('연결할 화면을 확인하세요.')
      if (!state) db.prepare('DELETE FROM source_flags WHERE scope=? AND source=?').run(scope,source)
      else db.prepare('INSERT OR REPLACE INTO source_flags VALUES(?,?,?)').run(scope,source,state)
    }
  }
}
