export {captureDocument} from './tab/capture.mjs'

export async function mount(frame, snapshot, view) {
  const ready = new Promise((ok,fail) => {
    const timeout = setTimeout(() => fail(new Error('화면을 불러오는 시간이 너무 길어요.')),15000)
    frame.onload = () => {
      if (!frame.contentDocument?.querySelector('[data-sian]')) return
      clearTimeout(timeout)
      frame.onload = null
      ok()
    }
  })
  frame.srcdoc = snapshot.html
  await ready
  const doc = frame.contentDocument
  const byId = id => doc.querySelector('[data-sian="' + id + '"]')
  for (const id of snapshot.dialogs) {
    const dialog = byId(id)
    if (dialog?.showModal) {
      // The editing overlay keeps keyboard focus. Restore the modal layer
      // without asking a passive frame to focus one of its controls.
      const inert=dialog.inert
      dialog.inert=true
      try { dialog.removeAttribute('open'); dialog.showModal() }
      finally {dialog.inert=inert}
    }
  }
  await Promise.all([...doc.querySelectorAll('[data-sian-canvas]')].map(async canvas => {
    const img = new Image()
    img.src = canvas.getAttribute('data-sian-canvas')
    await img.decode().catch(()=>{})
    // Sandboxed documents without scripts may paint the canvas fallback content.
    // A CSS layer keeps the actual pixels visible without executing any game code.
    if (img.naturalWidth) {
      // Legacy captures may rely on the intrinsic size of an empty canvas.
      const css=doc.defaultView.getComputedStyle(canvas)
      if (css.display==='inline') canvas.style.setProperty('display','inline-block','important')
      if (!canvas.offsetWidth && !canvas.offsetHeight && css.display!=='none') {
        if (!canvas.style.width) canvas.style.width=img.naturalWidth+'px'
        if (!canvas.style.height) canvas.style.height=img.naturalHeight+'px'
      }
      canvas.style.setProperty('background-image','url("' + img.src + '")','important')
      canvas.style.setProperty('background-size','100% 100%','important')
      canvas.style.setProperty('background-repeat','no-repeat','important')
    }
  }))
  await doc.fonts.ready
  await Promise.all([...doc.images].map(img => img.decode().catch(()=>{})))
  const positions=view??snapshot
  for (const [id,x,y] of positions.scroll) byId(id)?.scrollTo(x,y)
  frame.contentWindow.scrollTo(positions.scrollX,positions.scrollY)
  return doc
}
