// Home, the archive and the project selector use the same local snapshot.
// A title is for display only. Unrelated projects can have the same title,
// path, screen name and version numbers. Show a short reference only on ties.
export async function readLibrary(knownRevision) {
  const snapshot=await window.sian('library',{knownRevision})
  if (!snapshot) return null
  const {rows,history,revision}=snapshot
  const projects=new Map(),counts=new Map()
  for (const row of rows) {
    if (projects.has(row.groupKey)) continue
    projects.set(row.groupKey,row)
    counts.set(row.projectTitle,(counts.get(row.projectTitle)||0)+1)
  }
  for (const row of rows) {
    row.displayTitle=counts.get(row.projectTitle)>1?'#'+row.projectRef+' · '+row.projectTitle:row.projectTitle
  }
  return {rows,history,projects,revision}
}

// Automatic cleanup keeps its original boundaries. Give each group a name
// derived from the actual projects instead of asking people for an ID.
export function cleanupGroups(rows,current) {
  const groups=new Map()
  for (const row of rows) {
    if (!groups.has(row.cleanupRef)) groups.set(row.cleanupRef,new Set())
    groups.get(row.cleanupRef).add(row.displayTitle)
  }
  const selected=rows.find(r=>r.id===current)?.cleanupRef??(groups.has(0)?0:rows[0]?.cleanupRef)
  if (!groups.size) groups.set(0,new Set())
  return {groups,selected}
}
