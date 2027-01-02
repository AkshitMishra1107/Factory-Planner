import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeProject } from '../../src/core/files'

async function downloadProject(page:Page){
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Save project',exact:true}).last().click()
  const download=await pending
  return decodeProject(await readFile((await download.path())!))
}

test('a local DXF floor outline opens as editable walls and preserves the original CAD reference',async({page})=>{
  const polyline=(layer:string,points:number[][])=>[0,'LWPOLYLINE',8,layer,90,points.length,70,1,...points.flatMap(([x,y])=>[10,x,20,y])]
  const source=[0,'SECTION',2,'HEADER',9,'$INSUNITS',70,4,0,'ENDSEC',0,'SECTION',2,'ENTITIES',
    ...polyline('BUILDING',[[1000,2000],[10000,2000],[10000,8000],[1000,8000]]),
    ...polyline('ROOM',[[1500,3000],[3500,3000],[3500,5000],[1500,5000]]),
    0,'LINE',8,'PARTITIONS',10,6000,20,2000,11,6000,21,8000,0,'ENDSEC',0,'EOF'].join('\n')+'\n'
  await page.goto('./')
  await page.getByRole('button',{name:'LayoutLab, new or open project',exact:true}).click()
  await page.getByRole('button',{name:'Import floor plan',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Import floor plan',exact:true})
  await dialog.getByLabel('Floor plan file',{exact:true}).setInputFiles({name:'Existing factory.dxf',mimeType:'application/dxf',buffer:Buffer.from(source)})
  const outlines=dialog.getByLabel('Building outline',{exact:true})
  await expect(outlines.getByRole('option',{name:/BUILDING.*54\.0 m²/})).toBeAttached()
  await expect(dialog.getByRole('button',{name:'Open imported plan',exact:true})).toBeDisabled()
  const buildingOption=await outlines.getByRole('option',{name:/BUILDING.*54\.0 m²/}).getAttribute('value')
  await outlines.selectOption(buildingOption!)
  await expect(dialog.getByRole('img',{name:'Imported floor outline',exact:true})).toBeVisible()
  await dialog.getByRole('button',{name:'Open imported plan',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Plan details',exact:true})).toBeVisible()
  const reference=page.getByRole('checkbox',{name:'CAD reference',exact:true})
  await expect(reference).toBeChecked()
  await reference.uncheck()
  await expect(reference).not.toBeChecked()
  const initial=await downloadProject(page)
  expect(initial.name).toBe('Existing factory')
  const originalFloor=initial.buildings[0].floors[0]
  expect(originalFloor.walls).toHaveLength(4)
  expect(originalFloor.cadReference?.segments.some(segment=>segment.layer==='PARTITIONS')).toBe(true)

  await page.getByRole('button',{name:'Building measurements',exact:true}).click()
  const measure=page.getByRole('dialog',{name:'Building measurements',exact:true})
  await measure.getByLabel('Wall A to B',{exact:true}).fill('9500 mm')
  await measure.getByLabel('Wall C to D',{exact:true}).fill('9500 mm')
  await measure.getByRole('button',{name:'Apply measurements',exact:true}).click()
  await expect(measure.getByText('Measurements applied.',{exact:true})).toBeVisible()
  await measure.getByRole('button',{name:'Done',exact:true}).click()
  const edited=(await downloadProject(page)).buildings[0].floors[0]
  expect(edited.measurements[0].parts[0]).toBe(9500)
  expect(edited.cadReference).toEqual(originalFloor.cadReference)
  expect(edited.corners).not.toEqual(originalFloor.corners)
})

test('a drawn packing area becomes a named material destination',async({page})=>{
  await page.goto('./')
  await page.getByRole('button',{name:'Area',exact:true}).click()
  const canvas=page.locator('[data-testid="map-canvas"] canvas')
  const box=(await canvas.boundingBox())!
  const k=Math.min((box.width-160)/24460,(box.height-170)/16460)
  const origin={x:box.x+(box.width-24000*k)/2,y:box.y+(box.height-16000*k)/2}
  for(const point of [{x:9500,y:11000},{x:15100,y:14400}])await page.mouse.click(origin.x+point.x*k,origin.y+point.y*k)
  const mark=page.getByRole('dialog',{name:'Mark an area',exact:true})
  await mark.getByLabel('Area name',{exact:true}).fill('Final carton marking')
  await mark.getByLabel('Purpose',{exact:true}).selectOption('packing')
  await mark.getByRole('button',{name:'Mark area',exact:true}).click()
  await page.getByRole('button',{name:'Material flow',exact:true}).click()
  const flow=page.getByRole('dialog',{name:'Material flow',exact:true})
  await flow.getByLabel('From',{exact:true}).selectOption({label:'Packing 01'})
  await flow.getByLabel('To',{exact:true}).selectOption({label:'Final carton marking'})
  await flow.getByRole('button',{name:'Add connection',exact:true}).click()
  await expect(flow.getByRole('button',{name:'Edit Packing 01 to Final carton marking',exact:true})).toBeVisible()
  await page.keyboard.press('Escape')
  const project=await downloadProject(page),layout=project.options[0].layouts.ground
  const area=layout.areas.find(item=>item.name==='Final carton marking')!
  expect(area.purpose).toBe('packing')
  expect(layout.flows?.[0].to).toEqual({kind:'area',id:area.id})
})
