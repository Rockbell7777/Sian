import {randomUUID} from 'node:crypto'
import {transaction} from './versions.mjs'

// A comparison references real scenes. Only the editor can change its working
// selection. The handoff is a separate, immutable set of version references.
export const maxCandidates=12
const changed=()=>new Error('비교 내용이 바뀌었어요. 묶음을 다시 열어 주세요.')
const stamp=()=>new Date().toISOString()
export function comparisonName(value) {
  if (typeof value!=='string' || !value.trim() || value.trim().length>80 || /[\x00-\x1f\x7f]/.test(value)) {
    throw Error('한 줄로 이름을 1~80자 입력하세요.')
  }
  return value.trim()
}

export function createComparisons(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS comparisons (
      id TEXT PRIMARY KEY, scope TEXT NOT NULL, project_key TEXT NOT NULL,
      title TEXT NOT NULL, updated TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY(scope,project_key) REFERENCES workspaces(scope,key)
    );
    CREATE INDEX IF NOT EXISTS comparison_project ON comparisons(scope,project_key);
    CREATE TABLE IF NOT EXISTS comparison_items (
      scene_id INTEGER PRIMARY KEY REFERENCES scenes(id) ON DELETE CASCADE,
      comparison_id TEXT NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, original INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'none' CHECK(role IN ('base','reference','none')),
      note TEXT NOT NULL DEFAULT '', UNIQUE(comparison_id,position)
    );
    CREATE TABLE IF NOT EXISTS comparison_focus (
      scope TEXT PRIMARY KEY, comparison_id TEXT NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS comparison_reviews (
      scope TEXT NOT NULL REFERENCES discussions(scope) ON DELETE CASCADE,
      comparison_id TEXT NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
      title TEXT NOT NULL, scene_id INTEGER NOT NULL, number INTEGER NOT NULL,
      screen TEXT NOT NULL, role TEXT NOT NULL, note TEXT NOT NULL, position INTEGER NOT NULL,
      PRIMARY KEY(scope,scene_id),
      FOREIGN KEY(scene_id,number) REFERENCES versions(scene_id,number) ON DELETE CASCADE
    );
    CREATE TRIGGER IF NOT EXISTS comparison_remove AFTER DELETE ON comparison_items BEGIN
      UPDATE comparisons SET revision=revision+1 WHERE id=OLD.comparison_id;
      DELETE FROM comparisons WHERE id=OLD.comparison_id AND NOT EXISTS
        (SELECT 1 FROM comparison_items WHERE comparison_id=OLD.comparison_id);
    END;
    CREATE TRIGGER IF NOT EXISTS comparison_revoke BEFORE DELETE ON versions BEGIN
      DELETE FROM discussions WHERE scope IN (SELECT scope FROM comparison_reviews
        WHERE scene_id=OLD.scene_id AND number=OLD.number);
    END;
  `)
}

// A read grant lives only as long as the active discussion. Never join to
// mutable notes, screens or drafts. No unselected item is returned to MCP.
export function discussionSet(db,scope) {
  const rows=db.prepare(`SELECT r.comparison_id AS groupId,r.title,r.scene_id AS id,
    r.number AS version,p.seq AS projectVersion,r.screen,r.role,r.note
    FROM comparison_reviews r JOIN project_versions p ON p.scene_id=r.scene_id AND p.number=r.number
    JOIN discussions d ON d.scope=r.scope
    WHERE r.scope=? AND p.scope=? ORDER BY (r.role='base') DESC,r.position`).all(scope,scope)
  if (!rows.length || rows[0].role!=='base') return
  return {id:rows[0].groupId,title:rows[0].title,items:rows.map(({groupId,title,...item})=>item)}
}

export function comparisonStore(db,scope,{list,save,get,checkpoint,pin,pick,language}) {
  const english=()=>language()==='en'
  function header(id,expected) {
    const row=typeof id==='string' && db.prepare('SELECT id,title,project_key AS projectKey,revision,updated FROM comparisons WHERE scope=? AND id=?').get(scope,id)
    if (!row || (expected!==undefined && expected!==row.revision)) throw changed()
    return row
  }
  function entries(group) {
    return db.prepare(`SELECT i.scene_id AS id,i.original,i.role,i.note,i.position,s.revision,t.screen,s.width,s.height,p.seq AS resultOf
      FROM comparison_items i JOIN scenes s ON i.scene_id=s.id
      JOIN scene_tracks t ON t.scene_id=s.id LEFT JOIN project_versions p ON p.scene_id=t.result_scene AND p.number=t.result_number
      WHERE i.comparison_id=? AND s.scope=? ORDER BY i.position`).all(group,scope)
  }
  function view(id) {
    const row=header(id)
    const items=entries(id).map(item=>({...list(item.id)[0],...item,original:!!item.original}))
    if (!items.length) throw changed()
    const review=discussionSet(db,scope)
    const prepared=review?.id===id?review.items[0]:undefined
    return {...row,projectTitle:items[0].projectTitle,items,prepared}
  }
  function focus(group) {
    header(group)
    db.prepare('INSERT OR REPLACE INTO comparison_focus VALUES(?,?)').run(scope,group)
  }
  function bump(group) {
    db.prepare('UPDATE comparisons SET revision=revision+1,updated=? WHERE scope=? AND id=?').run(stamp(),scope,group)
  }
  function originalScene(id) {
    const record=get(id)
    if (!record) throw changed()
    const {project,width,height,snapshot,edits,view}=record
    return {project,width,height,snapshot,edits,view}
  }
  function saveBatch({group,revision,title,track={},candidates=[],originalId,copyId,resultOf}) {
    return transaction(db,()=>{
      let projectKey=track.projectKey
      const prior=group?entries(header(group,revision).id):[]
      const input=[...candidates]
      if (originalId!==undefined) {
        const row=list(originalId)[0]
        if (group || !row) throw changed()
        if (!projectKey && !track.newTitle) projectKey=row.projectKey
        input.unshift({...originalScene(originalId),original:true})
      }
      if (copyId!==undefined) {
        const source=prior.find(item=>item.id===copyId)
        if (!source) throw changed()
        const suffix=english()?' · Copy':' · 사본'
        input.push({...originalScene(copyId),screen:source.screen.slice(0,80-suffix.length)+suffix})
      }
      if (!input.length || prior.length+input.length>maxCandidates || (!group && input.length<2)) {
        throw Error('한 묶음에 화면을 2~12개 넣어 주세요.')
      }
      if (input.filter(i=>i.original).length>Number(!group)) throw changed()
      if (group) projectKey=header(group).projectKey
      else title=comparisonName(title)
      if (resultOf) {
        const review=discussionSet(db,scope)
        const main=review?.items[0]
        if (input.length!==1 || !main || review.id!==group || main.id!==resultOf.id || main.version!==resultOf.version) throw changed()
      }
      const {width,height}=prior[0]??input[0]
      let position=prior.at(-1)?.position??0
      const names=new Set(prior.map(item=>item.screen))
      for (const item of input) {
        if (width!==item.width || height!==item.height) throw Error('모든 후보의 화면 크기가 같아야 해요.')
        const base=comparisonName(item.original?(english()?'Original':'원본'):item.screen)
        let screen=base
        for(let n=2;names.has(screen);n++) screen=base.slice(0,74)+' #'+n
        names.add(screen)
        const link=projectKey?{projectKey}: {newTitle:track.newTitle || title}
        const row=save({project:item.project,width,height,snapshot:item.snapshot,edits:item.edits??[],view:item.view,
          track:{...link,screen,continuing:true,resultOf}},fn=>fn())
        if (!group) {
          group=randomUUID()
          projectKey=list(row.id)[0].projectKey
          db.prepare('INSERT INTO comparisons(id,scope,project_key,title,updated) VALUES(?,?,?,?,?)').run(group,scope,projectKey,title,stamp())
        }
        if (!resultOf) checkpoint(row.id,row.revision,screen)
        else db.prepare('UPDATE scene_tracks SET screen=? WHERE scene_id=?').run(screen,row.id)
        db.prepare('INSERT INTO comparison_items(scene_id,comparison_id,position,original) VALUES(?,?,?,?)')
          .run(row.id,group,++position,Number(!!item.original))
      }
      if (prior.length) bump(group)
      focus(group)
      return view(group)
    })
  }
  function update({group,revision,title,items}) {
    return transaction(db,()=>{
      header(group,revision)
      const existing=entries(group)
      if (!Array.isArray(items) || items.length!==existing.length || items.filter(item=>item.role==='base').length>1) throw changed()
      for (const [i,{id,role,note}] of items.entries()) {
        if (id!==existing[i].id || !['none','reference','base'].includes(role) || typeof note!=='string' || note.length>2000) throw changed()
        db.prepare('UPDATE comparison_items SET role=?,note=? WHERE scene_id=? AND comparison_id=?').run(role,note,id,group)
      }
      db.prepare('UPDATE comparisons SET title=?,revision=revision+1,updated=? WHERE scope=? AND id=?')
        .run(comparisonName(title),stamp(),scope,group)
      return header(group)
    })
  }
  function selected({group,revision,items},requireBase) {
    const meta=header(group,revision)
    const rows=entries(group).filter(item=>!requireBase || item.role!=='none')
    const base=rows.find(r=>r.role==='base')
    if (requireBase && !base) throw Error('기본으로 삼을 후보를 골라 주세요.')
    if (!Array.isArray(items) || rows.some(r=>!items.some(x=>x.id===r.id && x.revision===r.revision))) throw changed()
    return {meta,rows,base}
  }
  function publish(request) {
    return transaction(db,()=>{
      const {meta,rows,base}=selected(request,true)
      const versions=rows.map(row=>({...row,...checkpoint(row.id,row.revision,row.screen)}))
      const main=versions.find(v=>v.id===base.id)
      pin(main.id,main.version)
      pick(main.id)
      focus(meta.id)
      for (const item of versions) db.prepare(`INSERT INTO comparison_reviews
        (scope,comparison_id,title,scene_id,number,screen,role,note,position) VALUES(?,?,?,?,?,?,?,?,?)`)
        .run(scope,meta.id,meta.title,item.id,item.version,item.screen,item.role,item.note,item.position)
      return discussionSet(db,scope)
    })
  }
  return {
    activeComparison:()=>db.prepare('SELECT comparison_id AS id FROM comparison_focus WHERE scope=?').get(scope)?.id,
    comparison:group=>transaction(db,()=>view(group),{readOnly:true}),
    focusComparison:group=>{focus(group);return view(group)},
    closeComparison:group=>db.prepare('DELETE FROM comparison_focus WHERE scope=? AND comparison_id=?').run(scope,group).changes,
    addComparison:saveBatch,
    updateComparison:update,
    publishComparison:publish,
    checkpoint(id,revision,title) {
      return transaction(db,()=>checkpoint(id,revision,title))
    }
  }
}
