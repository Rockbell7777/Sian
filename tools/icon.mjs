import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {home} from '../lib/runtime.mjs'
import {chromium,edgeOptions} from '../lib/projects.mjs'

// Encode the same SVG used by the editor at the icon sizes used by Explorer.
async function icon() {
  const svg=readFileSync(join(home,'web/logo.svg')).toString('base64')
  const browser=await chromium().launch({...edgeOptions(),headless:true})
  try {
    const page=await browser.newPage()
    await page.context().setOffline(true)
    const sizes=[16,24,32,48,64,128,256]
    const images=(await page.evaluate(async({svg,sizes})=>{
      const logo=new Image()
      logo.src='data:image/svg+xml;base64,'+svg
      await logo.decode()
      return sizes.map(size=>{
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=size
        canvas.getContext('2d').drawImage(logo,0,0,size,size)
        return canvas.toDataURL().split(',')[1]
      })
    },{svg,sizes})).map(data=>Buffer.from(data,'base64'))
    const header=Buffer.alloc(6+16*sizes.length)
    header.writeUInt16LE(1,2)
    header.writeUInt16LE(sizes.length,4)
    let offset=header.length
    sizes.forEach((side,i)=>{
      const pos=6+i*16
      header[pos]=header[pos+1]=side%256
      header.writeUInt16LE(1,pos+4)
      header.writeUInt16LE(32,pos+6)
      header.writeUInt32LE(images[i].length,pos+8)
      header.writeUInt32LE(offset,pos+12)
      offset+=images[i].length
    })
    const file=join(home,'web','logo.ico')
    writeFileSync(file,Buffer.concat([header,...images]))
    return file
  } finally {await browser.close()}
}

console.log(await icon())
