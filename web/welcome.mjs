import {en,t,errorText} from './locale.mjs'
const $=id=>document.getElementById(id)
export function welcome(config,currentScene) {
  const guide=$('quickStart'),field=$('firstScreen'),feedback=$('startStatus')
  const tabs=[...guide.querySelectorAll('[data-start]')]
  const mode=key=>{
    for (const b of tabs) b.setAttribute('aria-pressed',String(b.dataset.start===key))
    $('startLocal').hidden=key!=='local'
    $('startChat').hidden=key!=='chat'
    feedback.textContent=''
  }
  for (const b of tabs) b.onclick=()=>mode(b.dataset.start)
  guide.open=config.welcome && !config.showHome
  guide.ontoggle=()=>{
    if (!guide.open) {
      feedback.textContent=''
      if (config.welcome) window.sian('dismissWelcome').then(()=>config.welcome=false)
        .catch(err=>{feedback.textContent=errorText(err)})
    }
  }
  $('skipGuide').onclick=()=>{guide.open=false;$('sourceInput').focus()}
  $('tryChat').onclick=()=>$('demo').click()
  $('startCopy').onclick=async()=>{
    const value=field.value.trim() || field.placeholder
    const screen=JSON.stringify(value)
    const info=await window.sian('connection',{id:currentScene()})
    const label="'"+value.replaceAll("'","''")+"'"
    const flags='--screen '+label+' --session '+info.session+' --json'+(info.profile||'')
    const prompt=en?
      'In the project we are developing, show '+screen+' in Sian. Read this local guide in PowerShell first:\n'+info.guide+
      '\nPrepare the state using a local URL or a separate temporary HTML file, then open it with '+flags+'. Keep the original code unchanged. If you cannot run local tools, tell me what to open.':
      '지금 개발 중인 프로젝트에서 '+screen+' 화면을 시안(Sian)으로 띄워 줘. 먼저 PowerShell에서 이 로컬 사용법을 확인해 줘.\n'+info.guide+
      '\n로컬 주소나 별도 임시 HTML로 그 상태를 준비하고 '+flags+'으로 열어 줘. 원본 코드는 그대로 둬. 로컬 실행 권한이 없으면 내가 열 주소나 파일을 알려 줘.'
    try {
      await navigator.clipboard.writeText(prompt)
      feedback.textContent=t('복사했어요. 개발하던 AI 대화에 붙여 넣으세요.')
      $('promptFallback').hidden=true
    } catch {
      $('promptFallback').hidden=false
      $('promptFallback').value=prompt
      $('promptFallback').select()
      feedback.textContent=t('텍스트를 선택했어요. Ctrl+C로 복사하세요.')
    }
  }
  return ()=>{
    feedback.textContent=''
    $('promptFallback').hidden=true
  }
}
