import {t,en} from './locale.mjs'
import {appearanceLabel} from './appearance.mjs'
export function round(n) { return Math.round(n * 10) / 10 }
export function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)) }
export function differs(e) {
  return !!(e.drawing || e.appearance || e.copyOf || e.dx || e.dy || Math.abs(e.sx - 1) > .0001 || Math.abs(e.sy - 1) > .0001 || e.note.trim())
}
export function dimensions(e) {
  return {x: round(e.box.x + e.dx), y: round(e.box.y + e.dy), w: round(e.box.w * e.sx), h: round(e.box.h * e.sy)}
}
// Movement is in viewport pixels. A transformed parent can change a
// child's actual bounds independently of its own stored edit.
export function move(e, dx, dy, width, height, current=dimensions(e)) {
  const {x,y,w,h} = current
  const visibleX = Math.min(w, 24)
  const visibleY = Math.min(h, 24)
  return {...e,
    dx: round(e.dx + clamp(dx, visibleX-w-x, width-visibleX-x)),
    dy: round(e.dy + clamp(dy, visibleY-h-y, height-visibleY-y))}
}
export function resize(e, side, dx, dy, lockRatio = false, current=dimensions(e)) {
  const {w,h} = current
  if (!(w>0 && h>0)) return e
  const baseW=w/e.sx, baseH=h/e.sy
  const left = side.includes('w')
  const top = side.includes('n')
  const minScale = Math.min(1, 8/Math.min(baseW,baseH))
  const limit = s => clamp(s, minScale, 20)
  let sx = limit((w + (left ? -dx : dx)) / baseW)
  let sy = limit((h + (top ? -dy : dy)) / baseH)
  if (lockRatio) {
    const k = Math.abs(dx/w) > Math.abs(dy/h) ? sx/e.sx : sy/e.sy
    sx = limit(e.sx*k)
    sy = limit(e.sy*k)
  }
  return {...e, sx, sy,
    dx: left ? round(e.dx + w - baseW*sx) : e.dx,
    dy: top ? round(e.dy + h - baseH*sy) : e.dy}
}
// Round only the human-readable labels. A subpixel edit is still a change.
export function movementParts(e,unit='') {
  const parts = []
  const amount=n=>{
    const pixels=Math.round(Math.abs(n))
    return pixels ? pixels+unit : en ? '<1'+unit : '1'+unit+' 미만'
  }
  if (e.dx) parts.push((e.dx > 0 ? t('오른쪽 ') : t('왼쪽 ')) + amount(e.dx))
  if (e.dy) parts.push((e.dy > 0 ? t('아래 ') : t('위 ')) + amount(e.dy))
  return parts
}
export function summary(e,actual=e.final,full=false) {
  if (e.drawing) return t('선 굵기')+' '+e.drawing.width+' px'
  const parts = movementParts(e,e.appearance && full?'px':'')
  if (e.copyOf) parts.unshift(t('복제본'))
  if (e.appearance) parts.push(appearanceLabel(e.appearance,en,full))
  if (Math.abs(e.sx-1) > .0001 || Math.abs(e.sy-1) > .0001) {
    const {w,h} = actual || dimensions(e)
    parts.push(Math.round(w) + ' × ' + Math.round(h)+(e.appearance && full?'px':''))
  }
  return parts.join(' · ') || t('메모')
}

export function sharedLabel(e) {
  const desc=summary(e,e.final,true)
  if (desc===t('메모')) return ''
  return desc+(e.drawing || e.appearance || desc===t('복제본')?'':' (px)')
}
