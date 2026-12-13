import {lstatSync,rmdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {transaction} from './versions.mjs'

// Only the three PNG names produced by inspect() are ours. Leave user files,
// backups, original projects, and links of any kind untouched.
export function clearPictures(root,session,slug) {
  let path=root
  try {
    for (const part of ['preview','session-'+session,slug]) {
      path=join(path,part)
      const status=lstatSync(path,{throwIfNoEntry:false})
      if (!status) return true
      if (!status.isDirectory() || status.isSymbolicLink()) return false
    }
    for (const name of ['original.png','draft.png','marked.png']) {
      const file=join(path,name)
      const status=lstatSync(file,{throwIfNoEntry:false})
      if (!status) continue
      if (!status.isFile() || status.isSymbolicLink()) return false
      unlinkSync(file)
    }
    try {rmdirSync(path)} catch { /* other files belong to the user */ }
    return true
  } catch {return false}
}

// Caller holds an IMMEDIATE transaction. Keep monotonic counters and children.
export function eraseVersion(db,scene,number) {
  db.prepare('DELETE FROM renders WHERE scene_id=? AND number=?').run(scene,number)
  db.prepare('UPDATE versions SET parent=NULL WHERE scene_id=? AND parent=?').run(scene,number)
  db.prepare('DELETE FROM versions WHERE scene_id=? AND number=?').run(scene,number)
}
export function removeRecords(db,scope,dir,{mode,id,version,projectKey,expected}) {
  const single=mode==='version'
  if (!['version','scene','project'].includes(mode) || !Number.isSafeInteger(id) || id<1 ||
      (single && (!Number.isSafeInteger(version) || version<1))) throw new Error('삭제할 대상을 확인하세요.')
  const files=[]
  const removed=transaction(db,()=>{
    const selected=db.prepare(`SELECT s.id,s.revision,t.last_number,d.number AS pinned,(SELECT COUNT(*) FROM versions WHERE scene_id=s.id) AS n
      FROM scenes s JOIN scene_tracks t ON t.scene_id=s.id
      LEFT JOIN discussions d ON d.scope=s.scope AND d.scene_id=s.id
      WHERE s.scope=? AND t.project_key=? AND (? OR s.id=?) ORDER BY s.id`)
      .all(scope,projectKey,Number(mode==='project'),id)
    const state=selected.map(r=>[r.id,r.revision,r.last_number,r.n,r.pinned])
    if (!selected.some(r=>r.id===id) || JSON.stringify(state)!==JSON.stringify(expected)) {
      throw new Error('기록이 달라졌어요. 보관함을 다시 열어 주세요.')
    }
    // Recheck under the write lock. A different window may have protected a
    // version while the user was reading the deletion prompt.
    const kept=db.prepare('SELECT 1 FROM kept_versions WHERE scene_id=? AND (? IS NULL OR number=?) LIMIT 1')
    const target=single?version:null
    if (selected.some(r=>kept.get(r.id,target,target))) throw new Error('계속 보관하는 버전이 있어요. 버전 기록에서 보관을 먼저 해제하세요.')
    const legacy=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='handoff'").get()
    for (const {id:scene} of selected) {
      const versions=db.prepare('SELECT number FROM versions WHERE scene_id=? AND (? IS NULL OR number=?)')
        .all(scene,target,target)
      if (single && !versions.length) throw new Error('삭제할 버전이 없어요.')
      for (const {number} of versions) {
        db.prepare('DELETE FROM discussions WHERE scope=? AND scene_id=? AND number=?').run(scope,scene,number)
        db.prepare('DELETE FROM working_base WHERE scene_id=? AND number=?').run(scene,number)
        eraseVersion(db,scene,number)
        files.push(scene+'-v'+number)
      }
      if (!db.prepare('SELECT 1 FROM renders WHERE scene_id=? AND original IS NULL').get(scene)) {
        db.prepare('DELETE FROM originals WHERE scene_id=?').run(scene)
      }
      if (legacy && (!single || version===1)) db.prepare('DELETE FROM handoff WHERE scope=? AND scene_id=?').run(scope,scene)
      if (!single) {
        db.prepare('DELETE FROM focus WHERE scope=? AND scene_id=?').run(scope,scene)
        db.prepare('DELETE FROM scene_sources WHERE scene_id=?').run(scene)
        db.prepare('DELETE FROM scenes WHERE scope=? AND id=?').run(scope,scene)
        files.push(scene+'-draft')
      }
    }
    // Keep ID high-water marks. A stale link must never resolve to another
    // proposal even after the final scene in a project has been removed.
    if (!db.prepare('SELECT 1 FROM scene_tracks WHERE scope=? AND project_key=?').get(scope,projectKey)) {
      db.prepare('DELETE FROM source_projects WHERE scope=? AND project_key=?').run(scope,projectKey)
      db.prepare("UPDATE workspaces SET title='' WHERE scope=? AND key=?").run(scope,projectKey)
    }
    return single?[]:selected.map(r=>r.id)
  })
  let pending=0
  for(const slug of files) if (!clearPictures(dir,scope,slug)) pending++
  return {removed,pending}
}
