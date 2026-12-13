import {en,t,errorText} from './locale.mjs'
const $=id=>document.getElementById(id)
const count=n=>en?n+' version'+(n===1?'':'s'):'버전 '+n+'개'
export function cleanupReport(result) {
  if (result?.failed) return t('자동 정리를 완료하지 못했어요. 보관함에서 확인하세요.')
  if (result?.pending) return t('일부 임시 이미지 파일이 남아 있어요.')
  if (result?.count) return count(result.count)+t(' 정리 완료')
  return ''
}

export function cleanupDialog({confirm,sizeText,refresh}) {
  const dialog=$('cleanupDialog')
  const days=$('expiryDays'),mb=$('maxSize'),apply=$('applyCleanup')
  const group=$('cleanupGroup')
  let generation=0,preview,groups
  const owner=()=>Number(group.value)||undefined
  async function update() {
    const token=++generation
    apply.disabled=true
    preview=null
    $('cleanupCandidates').replaceChildren()
    $('cleanupWarning').hidden=true
    const summary=$('cleanupSummary')
    if (!days.checkValidity() || !mb.checkValidity()) {
      summary.textContent=t('기간과 용량을 확인해 주세요.')
      return
    }
    const rules={days:days.valueAsNumber,mb:mb.valueAsNumber}
    try {
      const next=await window.sian('planCleanup',{...rules,id:owner()})
      if (generation!==token || !dialog.open) return
      preview=next
      const {items,total,remaining,over}=next
      summary.textContent=!rules.days && !rules.mb?t('자동 정리 꺼짐'):
        count(items.length)+t(' 삭제 예정')+' · '+sizeText(total)+' → '+sizeText(remaining)
      $('cleanupWarning').hidden=!over
      for (const item of items) {
        const li=document.createElement('li')
        li.textContent=item.project+' · '+item.screen+' · v'+item.seq+' · '+sizeText(item.bytes)
        $('cleanupCandidates').append(li)
      }
      apply.textContent=items.length?t('삭제 목록 확인'):t('설정 저장')
      apply.disabled=false
    } catch(err) {if (generation===token) summary.textContent=errorText(err)}
  }
  days.oninput=mb.oninput=update
  $('closeCleanup').onclick=$('cancelCleanup').onclick=()=>dialog.close()
  $('cleanupForm').onsubmit=async event=>{
    event.preventDefault()
    if (!preview || apply.disabled) return
    const {items,token,rules}=preview
    apply.disabled=true
    try {
      if (items.length && !await confirm(t('이전 버전을 삭제할까요?'),
        count(items.length)+t('를 지금 삭제하고 선택한 범위에 같은 기준을 적용해요. 되돌릴 수 없어요.'),t('삭제'),true)) return
      const result=await window.sian('applyCleanup',{rules,token,id:owner()})
      dialog.close()
      await refresh(cleanupReport(result)||t('정리 설정을 저장했어요.'))
    } catch(err) {
      await update()
      $('cleanupSummary').textContent=errorText(err)
    } finally {apply.disabled=!preview}
  }
  async function selectGroup() {
    const token=++generation
    apply.disabled=days.disabled=mb.disabled=true
    preview=null
    $('cleanupCandidates').replaceChildren()
    $('cleanupSummary').textContent=''
    $('cleanupWarning').hidden=true
    $('cleanupProjects').textContent=[...groups.get(Number(group.value))].join(' · ')
    try {
      const policy=await window.sian('retention',{id:owner()})
      if (token!==generation || !dialog.open) return
      days.value=policy.days
      mb.value=policy.mb
      days.disabled=mb.disabled=false
      await update()
    } catch(err) {if (token===generation) $('cleanupSummary').textContent=errorText(err)}
  }
  group.onchange=selectGroup
  return async index=>{
    groups=index.groups
    group.replaceChildren()
    for (const [id,projects] of groups) {
      const [first,...rest]=projects
      const title=rest.length?first+(en?' +'+rest.length:' 외 '+rest.length+'개'):first||t('내 프로젝트')
      group.add(new Option(title,String(id)))
    }
    $('cleanupTarget').hidden=groups.size<2
    if (index.selected!==undefined) group.value=String(index.selected)
    dialog.showModal()
    await selectGroup()
  }
}
