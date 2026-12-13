// Descriptions are the common boundary for CLI and MCP. No HTML, input
// contents, cookie data, or filesystem paths from the inspected app are sent.
export function describeReview(record, bounds) {
  const {id,version,revision,title,created,project,width,height,parent,edits,snapshot}=record
  return {
    id, version:version??null, revision, title, created, project, width, height, parent,
    projectKey:record.projectKey,projectVersion:record.projectVersion,
    parentProjectVersion:record.parentProjectVersion,resultOf:record.resultOf,
    previousBuild:snapshot?.builtAt, warnings:snapshot?.warnings??[],
    changes:edits.map((e,i)=>({
      index:i+1,name:e.name,...(e.copyOf?{copyOf:e.copyOf}:{}),...(e.drawing ? {annotation:{kind:e.drawing.kind,color:e.drawing.color,width:e.drawing.width}} :
        {selector:e.selector,original:e.box}),dx:e.dx,dy:e.dy,
      sx:e.sx,sy:e.sy,final:bounds?.[i],note:e.note,...(e.appearance?{appearance:e.appearance}:{})
    }))
  }
}

export function compareChanges(before,after) {
  const refs={id:after.id,fromId:before.id,from:before.version,to:after.version,
    fromProjectVersion:before.projectVersion,toProjectVersion:after.projectVersion}
  if (before.id!==after.id) {
    if (!before.projectKey || before.projectKey!==after.projectKey) throw new Error('같은 프로젝트의 버전을 선택해 주세요.')
    // Element numbers are local to a single frozen DOM. Matching numbers
    // across snapshots do not establish that two elements are the same.
    return {...refs,differentScenes:true,before:describeReview(before).changes,after:describeReview(after).changes}
  }
  const left=new Map(before.edits.map(e=>[e.id,e]))
  const right=new Map(after.edits.map(e=>[e.id,e]))
  const result=[]
  for (const key of new Set([...left.keys(),...right.keys()])) {
    const a=left.get(key), b=right.get(key)
    if (a && b && a.copyOf===b.copyOf && ['dx','dy','sx','sy','note'].every(k=>a[k]===b[k]) &&
        JSON.stringify(a.drawing)===JSON.stringify(b.drawing) && JSON.stringify(a.appearance)===JSON.stringify(b.appearance)) continue
    const pick=e=>e ? {dx:e.dx,dy:e.dy,sx:e.sx,sy:e.sy,note:e.note,...(e.appearance?{appearance:e.appearance}:{}),
      ...(e.copyOf?{copyOf:e.copyOf}:{}),...(e.drawing?{annotation:e.drawing.kind,box:e.box,color:e.drawing.color,width:e.drawing.width}:{})} : null
    result.push({element:key,name:(b??a).name,selector:(b??a).selector,
      type:!a?'added':!b?'removed':'changed',before:pick(a),after:pick(b)})
  }
  return {...refs,
    viewChanged:JSON.stringify(before.view??null)!==JSON.stringify(after.view??null),changes:result}
}

export async function renderImages(record, render) {
  const images={}
  const bounds=await render(record,(key,bytes)=>{images[key]=bytes})
  return {bounds,images}
}

// Call only after publishing the immutable version. A retry renders that
// version even if the user has since switched scenes or changed the draft.
export async function prepareImages(store, {id,version}, render) {
  const info=store.versionMeta(id,version)
  if (info.ready) return info
  const record=store.review(id,version,{allowBackup:true})
  const {bounds,images}=await renderImages(record,render)
  store.cache(id,version,bounds,images)
  return store.versionMeta(id,version)
}
