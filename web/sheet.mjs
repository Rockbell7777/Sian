import {t,editCount,en} from './locale.mjs'
import {sharedLabel} from './geometry.mjs'
import {editName} from './drawing.mjs'
import {slotNote} from './scene.mjs'

// Render a single clipboard image from the saved, numbered version. All text
// sits outside the screenshot. No extra files or scene revisions are created.
const family='"Segoe UI", "Malgun Gothic", sans-serif'
const font=(size,weight=400)=>weight+' '+size+'px '+family
const accent='#6345e9'
const ink='#222738'
const muted='#555d73'
const tooLong=()=>new RangeError(t('한 장에 담기엔 내용이 많아요. 요청과 번호 이미지를 따로 복사하세요.'))
const segmenter=new Intl.Segmenter('ko',{granularity:'grapheme'})

export function wrapLines(text,width,measure) {
  const lines=[]
  for (const paragraph of text.replace(/\r\n?/g,'\n').split('\n')) {
    let line=''
    for (const {segment} of segmenter.segment(paragraph)) {
      if (line && measure(line+segment)>width) {
        // Keep short words together. Long tokens such as URLs can break
        // across lines, but emoji and other graphemes always stay intact.
        const space=line.lastIndexOf(' ')
        if (space>line.length/2 && segment!==' ') {
          lines.push(line.slice(0,space))
          line=line.slice(space+1)
        } else {
          lines.push(line.trimEnd())
          line=''
        }
      }
      if (line || segment!==' ') line+=segment
    }
    lines.push(line.trimEnd())
  }
  return lines
}

export async function sheetPng(url,record) {
  const img=new Image()
  img.src=url
  await img.decode()
  const w=img.naturalWidth,h=img.naturalHeight
  if (!w || !h || w!==record.width || h!==record.height) throw new Error(t('이미지 크기를 확인해 주세요.'))
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  const side=w<=640 && w<h
  const width=side?w+530:Math.max(w,780)
  const size=Math.max(17,Math.round(width/72))
  const pad=Math.round(size*1.7)
  const line=Math.round(size*1.55)
  const x=side?w:0
  const bodyX=x+pad
  const contentX=bodyX+size*2.35
  const commands=[]
  let y=(side?0:h)+pad
  const put=(text,x,y,face,color,align='left')=>{
    commands.push(()=>{
      ctx.fillStyle=color
      ctx.textAlign=align
      ctx.font=face
      ctx.fillText(text,x,y)
    })
  }
  const block=(text,left,face,color)=>{
    ctx.font=face
    const lines=wrapLines(text,width-left-pad,s=>ctx.measureText(s).width)
    for (const text of lines) {
      put(text,left,y+line/2,face,color)
      y+=line
    }
  }
  const rule=at=>commands.push(()=>{
    ctx.fillStyle='#e0e3ed'
    ctx.fillRect(bodyX,at,width-bodyX-pad,1)
  })
  const title=t('시안 ')+String(record.id).padStart(2,'0')+'   v'+(record.comparisonLabel?record.version:record.projectVersion??record.version)
  put(title,bodyX,y+line/2,font(size*1.18,700),accent)
  put(w+' × '+h+'   ·   '+editCount(record.edits.length),width-pad,y+line/2,font(size*.92),muted,'right')
  y+=line+Math.round(size*.65)
  if (record.comparisonLabel) block(record.comparisonLabel+(en?' · Project v':' · 프로젝트 v')+record.projectVersion,bodyX,font(size,700),accent)
  if (record.candidateNote) block(record.candidateNote,bodyX,font(size),ink)
  block(t('배치와 메모를 검토해 주세요. 원본 코드는 그대로 두세요.'),bodyX,font(size),ink)
  if (record.edits.some(e=>e.drawing)) block(t('직접 그린 선과 도형은 편집용 표시예요. 실제 화면에는 추가하지 마세요.'),bodyX,font(size*.9),muted)
  y+=size
  for (const [i,e] of record.edits.entries()) {
    if (y>8192) throw tooLong()
    rule(y)
    y+=size
    const mid=y+line/2
    commands.push(()=>{
      ctx.fillStyle=accent
      ctx.beginPath()
      ctx.arc(bodyX+size*.83,mid,size*.83,0,2*Math.PI)
      ctx.fill()
    })
    put(String(i+1),bodyX+size*.83,mid,font(size*(i>98 ? .65 : .84),700),'white','center')
    const change=sharedLabel(e)
    const descriptor=(e.visible===false?t('화면 밖 · '):'')+editName(e)+
      (change?'   ·   '+change:'')+slotNote(e,record.edits)
    block(descriptor,contentX,font(size*.96,600),ink)
    if (e.note.trim()) {
      y+=Math.round(size*.27)
      block(e.note.trim(),contentX,font(size),muted)
    }
    y+=size
  }
  const height=Math.max(h,Math.ceil(y+pad-size))
  if (height>8192 || width*height>18_000_000) throw tooLong()
  canvas.width=width
  canvas.height=height
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.fillStyle='#f3f4f8'
  ctx.fillRect(0,0,side?w:width,side?height:h)
  ctx.drawImage(img,side?0:Math.floor((width-w)/2),0)
  ctx.fillStyle='#dce0eb'
  if (side) ctx.fillRect(w,0,1,height)
  else ctx.fillRect(0,h,width,1)
  ctx.textBaseline='middle'
  for (const draw of commands) draw()
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(tooLong()),'image/png'))
}

// Combine only the immutable versions selected for this handoff. Layout is
// bounded so a long review cannot silently lose candidates or clip notes.
export async function comparisonPng(records,combined,read) {
  const images=[]
  let pixels=0
  try {
    for (const record of records) {
      const url=await read(record)
      const blob=combined?await sheetPng(url,record):await (await fetch(url)).blob()
      const image=record.width>1400?await createImageBitmap(blob,{resizeWidth:1400,resizeQuality:'high'}):await createImageBitmap(blob)
      images.push(image)
      pixels+=image.width*image.height
      if (pixels>22000000) throw tooLong()
    }
    const columns=images.length===1?1:2
    const gap=16
    const scale=Math.min(1,1400/Math.max(...images.map(img=>img.width)))
    const width=Math.ceil(Math.max(...images.map(img=>img.width))*scale)
    const rows=[]
    for(let i=0;i<images.length;i+=columns) {
      rows.push(Math.ceil(Math.max(...images.slice(i,i+columns).map(img=>img.height))*scale))
    }
    const w=(width+gap)*columns+gap,h=rows.reduce((sum,r)=>sum+r+gap,gap)
    if (h>10000 || w*h>22000000) throw tooLong()
    const canvas=document.createElement('canvas')
    canvas.width=w
    canvas.height=h
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#e4e5ed'
    ctx.fillRect(0,0,w,h)
    let y=gap
    images.forEach((img,i)=>{
      const x=gap+(i%columns)*(width+gap)
      ctx.drawImage(img,x,y,img.width*scale,img.height*scale)
      if ((i+1)%columns===0) y+=rows[Math.floor(i/columns)]+gap
    })
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(tooLong()),'image/png'))
  } finally {for (const image of images) image.close()}
}
