import { test, expect } from '@playwright/test'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const { strFromU8, unzipSync } = createRequire(import.meta.url)('fflate') as typeof import('fflate')

test('machine form previews mixed units and keeps typed dimensions after a rejected drop',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('./')
  await page.getByRole('button',{name:'Object library',exact:true}).click()
  await page.getByRole('button',{name:'Create machine card',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox',{name:'Machine name',exact:true}).fill('CNC milling fixture')
  await dialog.getByRole('textbox',{name:'Length',exact:true}).fill('8ft 2in')
  await dialog.getByRole('textbox',{name:'Width',exact:true}).fill('1.5 m')
  await expect(dialog.getByRole('img',{name:'Entered plan footprint'})).toBeVisible()
  const preview=dialog.getByRole('complementary',{name:'Plan footprint'})
  await expect(preview).toContainText('2,489 mm')
  await expect(preview).toContainText('1,500 mm')
  await dialog.getByText('Import CAD geometry',{exact:true}).click()
  const transfer=await page.evaluateHandle(()=>{
    const result=new DataTransfer()
    result.items.add(new File(['x'],'invalid.txt'))
    return result
  })
  await dialog.locator('.cad-dropzone').dispatchEvent('drop',{dataTransfer:transfer})
  await expect(dialog.getByRole('alert')).toContainText('Choose a DXF, STEP or GLB file.')
  await expect(dialog.getByRole('textbox',{name:'Length',exact:true})).toHaveValue('8ft 2in')
  await expect(dialog.getByRole('button',{name:'Save machine card',exact:true})).toBeInViewport()
  await page.screenshot({path:testInfo.outputPath('machine-card-mobile.png')})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390)
})

test('unitless DXF prompts for units, shows a concave footprint and saves an editable item', async ({page})=>{
  await page.goto('./')
  await page.getByRole('button',{name:'Create machine card',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByText('Import CAD geometry',{exact:true}).click()
  const vertices=[[0,0],[240,0],[240,70],[110,70],[110,130],[0,130]]
  const geometry=vertices.flatMap(([x,y])=>[10,x,20,y])
  const values=[0,'SECTION',2,'HEADER',9,'$INSUNITS',70,0,0,'ENDSEC',0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',8,'CAD outline',90,6,70,1,...geometry,0,'ENDSEC',0,'EOF']
  await dialog.getByLabel('Machine CAD file').setInputFiles({name:'L-shaped fixture.dxf',mimeType:'application/dxf',buffer:Buffer.from(values.join('\n')+'\n')})
  await expect(dialog.getByRole('alert')).toContainText(/unit/i)
  await expect(dialog.getByRole('button',{name:'Save machine card',exact:true})).toBeDisabled()
  await dialog.getByLabel('DXF drawing units').selectOption('cm')
  await expect(dialog.getByRole('img',{name:'Imported plan footprint'})).toBeVisible()
  await expect(dialog.getByLabel('Length',{exact:true})).toHaveValue('2400')
  await expect(dialog.getByLabel('Width',{exact:true})).toHaveValue('1300')
  await dialog.getByLabel('Height (optional)',{exact:true}).fill('900 mm')
  await dialog.getByRole('button',{name:'Save machine card',exact:true}).click()
  await expect(page.getByRole('textbox',{name:'Machine label',exact:true})).toHaveValue('L-shaped fixture 01')
  await expect.poll(()=>page.evaluate(()=>{
    const value=localStorage.getItem('factory-recovery')
    return value?JSON.parse(value).types.find((type:{name:string})=>type.name==='L-shaped fixture')?.outline?.length:0
  })).toBe(6)
})

test('eye-level walk-through responds to movement and returns to orbit', async ({page})=>{
  await page.goto('./')
  await page.getByRole('button',{name:'3D view',exact:true}).click()
  const canvas=page.locator('.view3d canvas')
  await expect(canvas).toBeVisible({timeout:20000})
  await page.getByRole('button',{name:'Walk through',exact:true}).click()
  await expect(page.getByRole('button',{name:'Walk through',exact:true})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByText(/WASD or arrow keys/)).toBeVisible()
  await expect(canvas).toBeVisible()
  await page.screenshot({path:'test-results/walkthrough-preview.png'})
  const before=await canvas.screenshot()
  await page.keyboard.down('ArrowLeft')
  await page.waitForFunction(()=>new Promise(resolve=>setTimeout(()=>resolve(true),400)))
  await page.keyboard.up('ArrowLeft')
  expect(await canvas.screenshot()).not.toEqual(before)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button',{name:'Orbit',exact:true})).toHaveAttribute('aria-pressed','true')
})

test('a GLB imported through the machine card retains scale and mesh in a saved project',async({page})=>{
  // A local triangular surface spanning 2 × 3 m at 1 m tall, with a translated source origin.
  const binary=Buffer.alloc(44)
  ;[0,0,0,2,0,0,0,1,3].forEach((value,i)=>binary.writeFloatLE(value,i*4))
  ;[0,1,2].forEach((value,i)=>binary.writeUInt16LE(value,36+i*2))
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,translation:[7,2,4]}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],buffers:[{byteLength:42}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:6}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[2,1,3]},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}]}
  const json=Buffer.from(JSON.stringify(gltf)),jsonSize=Math.ceil(json.length/4)*4
  const file=Buffer.alloc(28+jsonSize+binary.length)
  file.writeUInt32LE(0x46546c67,0);file.writeUInt32LE(2,4);file.writeUInt32LE(file.length,8)
  file.writeUInt32LE(jsonSize,12);file.writeUInt32LE(0x4e4f534a,16);file.fill(32,20,20+jsonSize);json.copy(file,20)
  file.writeUInt32LE(binary.length,20+jsonSize);file.writeUInt32LE(0x004e4942,24+jsonSize);binary.copy(file,28+jsonSize)
  await page.goto('./')
  await page.getByRole('button',{name:'Create machine card',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByText('Import CAD geometry',{exact:true}).click()
  await dialog.getByLabel('Machine CAD file').setInputFiles({name:'Vendor fixture.glb',mimeType:'model/gltf-binary',buffer:file})
  await expect(dialog.getByLabel('Length',{exact:true})).toHaveValue('2000')
  await expect(dialog.getByLabel('Width',{exact:true})).toHaveValue('3000')
  await expect(dialog.getByLabel('Height (optional)',{exact:true})).toHaveValue('1000')
  await dialog.getByRole('button',{name:'Save machine card',exact:true}).click()
  await expect(page.getByRole('textbox',{name:'Machine label',exact:true})).toHaveValue('Vendor fixture 01')
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Save project',exact:true}).last().click()
  const download=await pending, archive=await readFile((await download.path())!)
  const project=JSON.parse(strFromU8(unzipSync(archive)['project.json']))
  const type=project.types.find((card:{name:string})=>card.name==='Vendor fixture')
  expect(type.cadMesh).toEqual({vertices:[0,0,0,2000,0,0,0,1000,3000],indices:[0,1,2]})
  expect(type.footprint).toEqual([{outer:[{x:0,y:0},{x:2000,y:0},{x:0,y:3000}],holes:[]}])
  const item=project.options[0].layouts.ground.items.find((entry:{typeId:string})=>entry.typeId===type.id)
  const box=(await page.locator('[data-testid="map-canvas"] canvas').boundingBox())!
  const k=Math.min((box.width-160)/24460,(box.height-170)/16460)
  const x=box.x+(box.width-24000*k)/2+item.x*k,y=box.y+(box.height-16000*k)/2+item.y*k
  await page.mouse.move(x+300*k,y+450*k)
  await expect(page.getByRole('tooltip')).toContainText('Vendor fixture 01')
  await page.mouse.move(x+1700*k,y+2500*k)
  await expect(page.getByRole('tooltip')).not.toBeVisible()
})
