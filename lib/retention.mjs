import {createHash} from 'node:crypto'
import {transaction} from './versions.mjs'
import {clearPictures,eraseVersion} from './removal.mjs'

const day=86_400_000
const disabled={days:0,mb:0}
function policy(input) {
  const {days,mb}=input??{}
  if (![days,mb].every(n=>Number.isSafeInteger(n)&&n>=0) || days>3650 || mb>1000000) throw new Error('기간과 용량을 확인해 주세요.')
  return {days,mb}
}
const active=rules=>!!(rules.days || rules.mb)
export function retentionStore(db,scope,dir) {
  const pref='cleanup:'+scope
  function retention() {
    const row=db.prepare('SELECT value FROM editor_preferences WHERE name=?').get(pref)
    if (row) try {return policy(JSON.parse(row.value))} catch { /* Fail closed. */ }
    return {...disabled}
  }
  // Match the library counter exactly. Shared originals only become reclaimable
  // when the last dependent render goes away. No automatic scene deletion.
  function plan(input,now=Date.now()) {
    const rules=policy(input)
    const scenes=db.prepare(`SELECT s.id,length(s.snapshot)+coalesce(length(o.png),0) AS bytes,
      coalesce(length(o.png),0) AS original,
      (SELECT count(*) FROM renders WHERE scene_id=s.id AND original IS NULL) AS refs
      FROM scenes s LEFT JOIN originals o ON o.scene_id=s.id WHERE s.scope=?`).all(scope)
    const byId=new Map(scenes.map(s=>[s.id,s]))
    const rows=db.prepare(`SELECT v.scene_id AS id,v.number AS version,v.created,w.title AS project,t.screen,p.seq,
      coalesce(length(r.draft),0)+coalesce(length(r.marked),0)+coalesce(length(r.original),0) AS bytes,
      r.number IS NOT NULL AND r.original IS NULL AS shared,
      v.kind!='discussion' OR k.number IS NOT NULL OR b.number IS NOT NULL OR d.number IS NOT NULL
        OR EXISTS(SELECT 1 FROM comparison_reviews c WHERE c.scene_id=v.scene_id AND c.number=v.number)
        OR (v.number=1 AND t.result_scene IS NOT NULL)
        OR EXISTS(SELECT 1 FROM scene_tracks z WHERE z.result_scene=v.scene_id AND z.result_number=v.number)
        OR NOT EXISTS(SELECT 1 FROM versions n WHERE n.scene_id=v.scene_id AND n.kind='discussion' AND n.number>v.number)
        AS protected
      FROM versions v JOIN scene_tracks t ON t.scene_id=v.scene_id
      JOIN workspaces w ON w.scope=t.scope AND w.key=t.project_key
      LEFT JOIN project_versions p ON p.scene_id=v.scene_id AND p.number=v.number
      LEFT JOIN renders r ON r.scene_id=v.scene_id AND r.number=v.number
      LEFT JOIN kept_versions k ON k.scene_id=v.scene_id AND k.number=v.number
      LEFT JOIN working_base b ON b.scene_id=v.scene_id AND b.number=v.number
      LEFT JOIN discussions d ON d.scene_id=v.scene_id AND d.number=v.number
      WHERE t.scope=? ORDER BY v.created,v.rowid`).all(scope)
    const total=[...scenes,...rows].reduce((sum,r)=>sum+r.bytes,0)
    let remaining=total
    const items=[]
    for (const r of rows) {
      const age=now-Date.parse(r.created)
      if (r.protected || !(age>=day)) continue
      const expired=rules.days && age>=rules.days*day
      const over=rules.mb && remaining>rules.mb*1_000_000
      if (!expired && !(over && r.bytes)) continue
      const scene=byId.get(r.id)
      if (r.shared && --scene.refs===0) r.bytes+=scene.original
      remaining-=r.bytes
      items.push(r)
    }
    const token=createHash('sha256').update(JSON.stringify([scope,retention(),rules,items])).digest('hex')
    return {rules,total,remaining,items,token,over:!!rules.mb && remaining>rules.mb*1_000_000}
  }
  function clean(request) {
    let result=transaction(db,()=>{
      const review=plan(request?request.rules:retention())
      if (request) {
        if (request.token!==review.token) throw new Error('정리할 기록이 바뀌었어요. 목록을 다시 확인해 주세요.')
        db.prepare('INSERT OR REPLACE INTO editor_preferences(name,value) VALUES(?,?)').run(pref,JSON.stringify(review.rules))
      }
      const legacy=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='handoff'").get()
      for (const {id,version} of review.items) {
        eraseVersion(db,id,version)
        if (legacy && version===1) db.prepare('DELETE FROM handoff WHERE scope=? AND scene_id=?').run(scope,id)
      }
      for (const id of new Set(review.items.map(i=>i.id))) {
        db.prepare('DELETE FROM originals WHERE scene_id=? AND NOT EXISTS(SELECT 1 FROM renders WHERE scene_id=? AND original IS NULL)').run(id,id)
      }
      return review
    })
    let pending=0
    for (const {id,version} of result.items) if (!clearPictures(dir,scope,id+'-v'+version)) pending++
    return {count:result.items.length,pending,over:result.over}
  }
  return {retention,planCleanup:rules=>plan(rules),
    applyCleanup:request=>{
      if (!request?.token) throw new Error('정리할 기록이 바뀌었어요. 목록을 다시 확인해 주세요.')
      return clean(request)
    },
    cleanupOnOpen:()=>active(retention())?clean():null}
}
