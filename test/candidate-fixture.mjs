// Self-contained, offline pack lists. These four layouts use identical content.
export function englishPrototype(i) {
  const phrases={
    'lang="ko"':'lang="en"','희귀 재료':'Rare material','원정대':'Expedition','소지품':'Inventory','기록실':'Archive','지도':'Map',
    '여행 가방':'Travel pack','전체':'All','재료':'Materials','소모품':'Consumables','등급순':'Rarity',
    '달빛나루':'Moonstone','기억의 산호':'Echo coral','이끼 구슬':'Moss orb','노을석':'Ember rock',
    '안개 열매':'Haze berry','별빛 파편':'Star shard','푸른 깃털':'Blue plume','해무 수정':'Sea glass',
    '그믐날의 해변에서 채집한 산호.':'Gathered under a new moon.',
    '물결의 기억을 간직하고 있다.':'It holds the memory of a wave.',
    '획득처 보기':'Find source','사용 완료':'Used','사용하기':'Use item','정렬하기':'Sort','보관함 이동':'Store','현재 무게':'Weight'
  }
  return Object.entries(phrases).reduce((html,[ko,en])=>html.replaceAll(ko,en),prototype(i))
}

export function prototype(i) {
  const names=['달빛나루','기억의 산호','이끼 구슬','노을석','안개 열매','별빛 파편','푸른 깃털','해무 수정']
  const hues=['#e5bc68','#ec8178','#95d8b5','#f49758','#c19be7','#f8d779','#93c7de','#81d5cb']
  const crystal=n=>`<svg viewBox="0 0 100 100" width="58" height="58" fill="none">
    <path d="M50 3 82 38 69 75 42 92 16 61 24 25Z" fill="${hues[n]}"/>
    <path d="m50 3 7 36L24 25l-8 36 41-22-15 53 27-17 13-37-25 1" fill="#11223c" opacity=".36"/>
    <path d="m24 25 26-22 7 36-41 22Z" fill="white" opacity=".38"/>
    <path d="m16 61 41-22 25-1M24 25l33 14-15 53" stroke="white" opacity=".6"/>
    <path d="M80 2v21M70 12h21M14 65v19m-9-10h19" stroke="white" stroke-width="2"/>
  </svg>`
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;background:#142333;color:#eef3ee;font-family:"Malgun Gothic",sans-serif;--accent:${['#ddc28d','#92dbc7','#ecd09d','#a7cbe5'][i%4]};overflow:hidden}
  header,.bar,.tabs,footer{display:flex;align-items:center;gap:18px}
  header{padding:0 5%;height:84px;background:#101c2a;border-bottom:1px solid #ffffff22}
  header b{font:26px Georgia;letter-spacing:5px;color:var(--accent);margin-right:4%}
  header span{color:#91a4b4;font-size:15px;margin-right:14px}header .current{color:white;font-weight:bold}
  header small{margin-left:auto;color:#f6d595;font:17px Georgia}
  main{padding:32px 5%}.bar{justify-content:space-between;margin-bottom:25px}
  h1{margin:0;font-size:34px;letter-spacing:-1px}h1 small{font-size:16px;color:#9cacbc;margin-left:18px;font-weight:400}
  .tabs{gap:10px}button{border:1px solid #94a5ba55;border-radius:7px;padding:10px 17px;font:600 15px "Malgun Gothic";color:#d9e2eb;background:#233448}
  button:first-child{background:var(--accent);color:#142334}button svg{width:14px;height:14px;vertical-align:middle;margin-right:6px}
  .body{display:grid;grid-template-columns:2fr 1fr;gap:26px}
  .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
  .cell{background:linear-gradient(135deg,#2f4357,#203246);border:1px solid #b2bdc42b;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;height:186px;gap:10px;position:relative}
  .cell strong{font-size:16px}.cell svg{height:82px;width:82px}.cell em{color:#b9c9d7;font-style:normal;font:14px Georgia}
  .cell:nth-child(2){border:2px solid var(--accent);box-shadow:inset 0 0 32px #ffffff0f}
  aside{background:linear-gradient(140deg,#364153,#263548);border:1px solid #ffffff29;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:23px}
  aside svg{width:120px;height:120px}aside strong{font-size:26px;margin-top:8px}aside b{font-size:14px;color:var(--accent);margin-top:6px}
  aside p{font-size:15px;text-align:center;color:#c1cdd8;line-height:1.7}aside button{padding:11px 24px;color:var(--accent)}
  footer{margin-top:32px;padding-top:24px;border-top:1px solid #ffffff23;gap:14px}
  footer button{width:136px}footer small{margin-left:auto;color:#aec1ce;font-size:14px}
  .v1 .grid{grid-template-columns:repeat(2,1fr);gap:8px}
  .v1 .cell{height:94px;flex-direction:row;padding:12px;justify-content:flex-start}
  .v1 .cell svg{width:62px}.v1 em{margin-left:auto}
  .v2 .body{grid-template-columns:1fr 1.6fr}.v2 aside{grid-area:1/1;background:radial-gradient(ellipse at 55% 30%,#784455,#283047 65%)}
  .v2 aside svg{width:166px;height:166px}.v2 .cell{height:200px}
  .v3 .body{display:flex;flex-direction:column-reverse}
  .v3 aside{height:165px;flex-direction:row;justify-content:space-around;gap:16px}
  .v3 .grid{grid-template-columns:repeat(8,1fr)}
  .v3 .cell{height:185px}.v3 .cell strong{font-size:14px}
  @media(max-width:750px){header{height:50px}header b{font-size:15px}header span{display:none}.bar{align-items:flex-start;flex-direction:column}h1{font-size:23px}.body,.v2 .body{display:flex;flex-direction:column}.grid,.v3 .grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}.cell,.v2 .cell,.v3 .cell,.v1 .cell{height:95px;border-radius:5px;gap:2px}.cell svg,.v1 .cell svg{width:42px;height:42px}.cell strong,.v3 .cell strong,.cell em{font-size:10px}aside,.v3 aside{height:190px;padding:8px;flex-direction:column;gap:3px}aside svg,.v2 aside svg{width:44px;height:44px}aside strong{font-size:15px}aside p{font-size:11px;margin:5px}button{font-size:12px;padding:6px 10px}footer small{display:none}}
  </style><body class="v${i%4}">
  <header><b>ALDENA</b><span>원정대</span><span class="current">소지품</span><span>기록실</span><span>지도</span><small>◆ &nbsp; 2,840 &nbsp; · &nbsp; Lv 24</small></header>
  <main><div class="bar"><h1>여행 가방<small>8 / 32</small></h1><div class="tabs"><button>전체</button><button>재료</button><button>소모품</button><button>등급순 ↓</button></div></div>
  <div class="body"><div class="grid">${names.map((n,j)=>`<div class="cell">${crystal(j)}<strong>${n}</strong><em>× ${[2,12,28,7,5,3,23,1][j]}</em></div>`).join('')}</div>
  <aside>${crystal(1)}<strong>기억의 산호</strong><b>희귀 재료</b><p>그믐날의 해변에서 채집한 산호.<br>물결의 기억을 간직하고 있다.</p><button>획득처 보기</button></aside></div>
  <footer><button id="use" onclick="this.lastChild.data='사용 완료'"><svg viewBox="0 0 10 10"><path d="M0 5 4 9 10 1" stroke="#142334" stroke-width="2" fill="none"/></svg>사용하기</button><button id="sort">정렬하기</button><button id="move">보관함 이동</button><small>현재 무게 &nbsp; 14.5 / 30 kg</small></footer>
  </main></body></html>`
}
