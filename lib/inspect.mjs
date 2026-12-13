import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {storage} from './store.mjs'
import {describeReview,compareChanges,renderImages} from './reviews.mjs'

function positive(input,label) {
  if(input===undefined) return
  const number=Number(input)
  if (!/^[0-9]+$/.test(input) || !Number.isSafeInteger(number) || number<=0) throw new Error(label+' 번호가 올바르지 않아요.')
  return number
}

export async function inspect({verb,options,session,dataDir,render}) {
  let id=positive(options.id,'시안')
  let version=positive(options.version,'버전')
  const seq=positive(options['project-version'],'프로젝트 버전')
  const previousSeq=positive(options['from-project-version'],'비교할 프로젝트 버전')
  const from=positive(options.from,'비교할 버전')
  if (options.draft && (version || seq || !['info','read'].includes(verb))) throw new Error('--draft는 버전을 지정하지 않은 read, info에서만 쓸 수 있어요.')
  if ((from || previousSeq) && verb!=='diff') throw new Error('--from은 diff에서 사용해 주세요.')
  if ((version || seq) && !['read','info','diff'].includes(verb)) throw new Error('--version은 read, info, diff에서 사용해 주세요.')
  if ((from && previousSeq) || (version && seq)) throw new Error('버전 번호는 한 가지 방식으로 지정하세요.')
  if (options.project!==undefined && (!options.project || (!seq && verb!=='history' && verb!=='list'))) throw new Error('--project는 목록 조회 또는 --project-version과 함께 쓰세요.')
  let record, prepared, db, comparison, others
  try {
    if (existsSync(join(dataDir,'review.sqlite'))) db=storage(dataDir,session,{readOnly:true})
    const matches=row=>!options.project || options.project===row.projectKey
    if (verb==='list') return (db?.list(undefined,{withSources:true})??[]).filter(matches).map(({source,projectTitle,screen,...row})=>
      source?{...row,title:source.title,kind:source.kind}:row)
    if (verb==='history') return (db?.history(id,{discussionsOnly:true})??[]).filter(matches)
    if (seq) {
      const key=options.project || (id ? db?.list(id)[0]?.projectKey : db?.currentDiscussion()?.projectKey)
      if (!key || !db?.findVersion) throw new Error('history --json에서 프로젝트 키를 확인하고 --project 또는 --id를 지정하세요.')
      const ref=db.findVersion(key,seq)
      if (id && ref.id!==id) throw new Error('해당 프로젝트 버전의 시안 번호가 달라요. history를 확인하세요.')
      ;({id,version}=ref)
    }
    record=options.draft ? db?.get(id) : db?.review(id,version)
    if (!record) throw new Error(options.draft?'이 세션에 저장된 초안이 없어요.':'이 세션에 토론할 버전이 없어요. 시안 창에서 토론 준비를 눌러 주세요.')
    if (verb==='diff') {
      const earlier=previousSeq??(!from && record.resultOf)
      if (earlier) {
        if (!db.findVersion) throw new Error('시안 창을 한 번 열어 프로젝트 기록을 준비해 주세요.')
        const ref=db.findVersion(record.projectKey,earlier)
        return compareChanges(db.review(ref.id,ref.version,{withSnapshot:false}),record)
      }
      let previous=from??record.parent
      while (!from && previous) {
        const ancestor=db.versionMeta(record.id,previous)
        if (ancestor.kind==='discussion') break
        previous=ancestor.parent
      }
      if (!previous && record.projectVersion) {
        const prior=db.history(undefined,{discussionsOnly:true}).find(r=>r.projectKey===record.projectKey && r.projectVersion<record.projectVersion)
        if (prior) return compareChanges(db.review(prior.id,prior.version,{withSnapshot:false}),record)
      }
      if (!previous) throw new Error('이전 버전이 없어요. --from으로 비교할 버전을 지정해 주세요.')
      return compareChanges(db.review(record.id,previous,{withSnapshot:false}),record)
    }
    if (record.version && verb==='read') prepared=db.images(record.id,record.version)
    if (record.version && verb==='info') prepared={bounds:db.details(record.id,record.version).bounds}
    if (!options.draft && id===undefined && version===undefined) {
      const active=db.currentDiscussion()
      if (active?.comparison && active.id===record.id && active.version===record.version) {
        comparison=active.comparison
        others=comparison.items.slice(1).map(item=>({
          record:db.review(item.id,item.version),
          prepared:verb==='read'?db.images(item.id,item.version):{bounds:db.details(item.id,item.version).bounds}
        }))
      }
    }
  } finally {db?.close()}
  const result=await output(record,prepared,{dataDir,session,verb,render})
  if (comparison) {
    const items=[{...result,...comparison.items[0]}]
    for (const [i,other] of others.entries()) {
      const info=await output(other.record,other.prepared,{dataDir,session,verb,render})
      items.push({...info,...comparison.items[i+1]})
    }
    result.comparison={...comparison,items}
  }
  return result
}

async function output(record,prepared,{dataDir,session,verb,render}) {
  const files={}
  if (verb==='read') {
    const ref=record.id+'-'+(record.version?'v'+record.version:'draft')
    const output=join(dataDir,'preview','session-'+session,ref)
    prepared??=await renderImages(record,render)
    await mkdir(output,{recursive:true})
    for (const key of ['original','draft','marked']) {
      files[key]=join(output,key+'.png')
      await writeFile(files[key],prepared.images[key])
    }
  }
  const source=record.snapshot?.source
  return {session,...describeReview(record,prepared?.bounds),files,
    ...(source?{source:{kind:source.kind,title:source.title}}:{})}
}

export function formatResult(verb,result,projectName) {
  if (verb==='list') return result.map(row=>
    (row.active?'* ':'  ')+'#'+row.id+' '+(row.title||projectName(row.project))+' '+row.width+'×'+row.height+
    ' · '+row.count+'건 · 버전 '+(row.versions||0)+'개'+(row.pinned?' · 토론 v'+(row.pinnedProjectVersion??row.pinned):'')).join('\n') || '보관한 시안이 없습니다.'
  if (verb==='history') return result.map(row=>
    (row.pinned?'* ':'  ')+(row.projectTitle?row.projectTitle+' · '+row.screen+' · ':'')+'#'+row.id+' v'+(row.projectVersion??row.version)+
    (row.resultOf?' ← v'+row.resultOf+' 반영':row.parentProjectVersion?' ← v'+row.parentProjectVersion:'')+' · '+row.title+
    ' · '+row.count+'건 · '+row.created+(row.kind==='backup'?' [복원용]':'')).join('\n') || '저장한 버전이 없습니다.'
  if (verb==='diff' && result.differentScenes) return '#'+result.fromId+' v'+result.fromProjectVersion+' → #'+result.id+' v'+result.toProjectVersion+
    ' · 서로 다른 장면\n이전 '+JSON.stringify(result.before)+'\n이후 '+JSON.stringify(result.after)
  if (verb==='diff') return '#'+result.id+' v'+(result.fromProjectVersion??result.from)+' → v'+(result.toProjectVersion??result.to)+' · '+result.changes.length+'건'+(result.viewChanged?' · 스크롤 위치 변경':'')+'\n'+
    result.changes.map(c=>JSON.stringify(c)).join('\n')
  const lines=['세션 '+result.session+' · '+(result.source?.title||projectName(result.project))+' #'+result.id+(result.version?' v'+(result.projectVersion??result.version):' 초안')+' · '+result.width+'×'+result.height]
  if (result.previousBuild) lines.push('기존 빌드 · '+result.previousBuild)
  for (const [key,file] of Object.entries(result.files)) lines.push(key+' '+file)
  for (const change of result.changes) lines.push(JSON.stringify(change))
  if (!result.changes.length) lines.push('배치 변경과 메모가 없습니다.')
  if (result.comparison) {
    lines.push('비교 묶음 · '+result.comparison.title)
    for (const item of result.comparison.items) {
      lines.push((item.role==='base'?'기본안':'참고안')+' · '+item.screen+' #'+item.id+' v'+item.projectVersion+' · '+item.note)
      if (item.role!=='base') {
        for (const [key,file] of Object.entries(item.files)) lines.push(key+' '+file)
        for (const change of item.changes) lines.push(JSON.stringify(change))
      }
    }
  }
  return lines.join('\n')
}
