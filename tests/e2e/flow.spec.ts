import { test,expect,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeProject } from '../../src/core/files'
import type { Project } from '../../src/core/model'
const latheDimensions=/2,?500\s*×\s*1,?000(?:\s*×\s*1,?400)?\s*mm/

async function start(page:Page){
  await page.goto('./')
  await expect(page.getByTestId('map-canvas')).toBeVisible()
}
async function save(page:Page){
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Save project',exact:true}).last().click()
  const download=await pending,buffer=await readFile((await download.path())!)
  return {project:decodeProject(buffer),buffer,name:download.suggestedFilename()}
}
function layout(project:Project){return project.options.find(option=>option.id===project.activeOptionId)!.layouts[project.buildings[0].floors[0].id]}
async function addConnection(page:Page,from:string,to:string,label:string){
  await page.getByRole('button',{name:'Material flow',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Material flow',exact:true})
  await dialog.getByLabel('From',{exact:true}).selectOption({label:from})
  await dialog.getByLabel('To',{exact:true}).selectOption({label:to})
  await dialog.getByLabel('Material or step (optional)',{exact:true}).fill(label)
  await dialog.getByRole('button',{name:'Add connection',exact:true}).click()
  return dialog
}

test('material connections keep machine identities when a machine moves and survive save/open',async({page})=>{
  await start(page)
  const dialog=await addConnection(page,'Lathe 01','Milling 01','Turned parts')
  await expect(dialog).toContainText('Turned parts')
  await page.keyboard.press('Escape')
  const initial=await save(page),before=layout(initial.project)
  expect(before.flows).toHaveLength(1)
  const connection=before.flows![0]
  expect(connection.from).toEqual({kind:'item',id:before.items.find(item=>item.label==='Lathe 01')!.id})
  expect(connection.to).toEqual({kind:'item',id:before.items.find(item=>item.label==='Milling 01')!.id})
  await page.getByRole('button',{name:'Objects on this floor',exact:true}).click()
  await page.getByRole('button',{name:/Lathe 01/}).click()
  const x=page.getByRole('textbox',{name:'X distance',exact:true})
  await x.fill('3000');await x.press('Tab')
  const saved=await save(page),after=layout(saved.project)
  expect(after.items.find(item=>item.id===connection.from.id)!.x).toBe(3000)
  expect(after.flows).toEqual(before.flows)
  // Reopen through the normal file chooser rather than reaching into the store.
  await page.locator('summary').filter({hasText:/^File$/}).click()
  const pending=page.waitForEvent('filechooser')
  await page.getByRole('button',{name:/Open project/}).click()
  await (await pending).setFiles({name:saved.name,mimeType:'application/octet-stream',buffer:saved.buffer})
  await page.getByRole('button',{name:'Material flow',exact:true}).click()
  await expect(page.getByRole('dialog',{name:'Material flow',exact:true})).toContainText('Turned parts')
})

test('a machine can connect to a named area and connection changes can be undone',async({page})=>{
  await start(page)
  const dialog=await addConnection(page,'Compressor','Packing & dispatch','Air supply')
  await expect(dialog).toContainText('Air supply')
  await page.keyboard.press('Escape')
  const initial=layout((await save(page)).project)
  expect(initial.flows).toHaveLength(1)
  expect(initial.flows![0].to).toEqual({kind:'area',id:initial.areas.find(area=>area.name==='Packing & dispatch')!.id})
  await page.getByRole('button',{name:'Undo',exact:true}).click()
  expect(layout((await save(page)).project).flows??[]).toHaveLength(0)
  await page.getByRole('button',{name:'Redo',exact:true}).click()
  expect(layout((await save(page)).project).flows).toHaveLength(1)
})

test('connections can be edited, reversed and removed without allowing a self connection',async({page})=>{
  await start(page)
  const dialog=await addConnection(page,'Lathe 01','Milling 01','Turned parts')
  await dialog.getByRole('button',{name:'Edit Lathe 01 to Milling 01',exact:true}).click()
  await expect(dialog.getByLabel('To',{exact:true}).getByRole('option',{name:'Lathe 01',exact:true})).toBeDisabled()
  await dialog.getByLabel('To',{exact:true}).selectOption({label:'Packing & dispatch'})
  await dialog.getByLabel('Material or step (optional)',{exact:true}).fill('To dispatch')
  await dialog.getByRole('button',{name:'Save connection',exact:true}).click()
  await expect(dialog).toContainText('To dispatch')
  await dialog.getByRole('button',{name:'Reverse Lathe 01 to Packing & dispatch',exact:true}).click()
  await page.keyboard.press('Escape')
  const reversed=layout((await save(page)).project)
  expect(reversed.flows![0].from.kind).toBe('area')
  expect(reversed.flows![0].to).toEqual({kind:'item',id:reversed.items.find(item=>item.label==='Lathe 01')!.id})
  await page.getByRole('button',{name:'Material flow',exact:true}).click()
  await dialog.getByRole('button',{name:'Remove Packing & dispatch to Lathe 01',exact:true}).click()
  await expect(dialog).toContainText('No connections on this floor yet.')
})

test('production example contains an actual linked process ending at its packing area',async({page})=>{
  await start(page)
  await page.getByRole('button',{name:'LayoutLab, new or open project',exact:true}).click()
  await page.getByRole('button',{name:'Explore the production line',exact:true}).click()
  const data=layout((await save(page)).project)
  const resolve=(endpoint:{kind:'item'|'area';id:string})=>endpoint.kind==='item'?data.items.find(item=>item.id===endpoint.id)?.label:data.areas.find(area=>area.id===endpoint.id)?.name
  const pairs=(data.flows??[]).map(flow=>[resolve(flow.from),resolve(flow.to)])
  expect(pairs).toEqual([
    ['Mixer','Conveyor'],['Conveyor','Oven'],['Oven','Cooling tunnel'],
    ['Cooling tunnel','Packing machine'],['Packing machine','Final packing area'],
  ])
  await page.getByRole('button',{name:'Material flow',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Material flow',exact:true})
  for(const name of ['Mixer','Conveyor','Oven','Cooling tunnel','Packing machine','Final packing area'])await expect(dialog).toContainText(name)
})

test('machine details are available on keyboard focus and pointer hover without selecting',async({page})=>{
  await start(page)
  await page.getByTitle('Add Lathe',{exact:true}).hover()
  await expect(page.getByRole('tooltip')).toContainText(latheDimensions)
  await expect(page.locator('.plan-summary > div').nth(1)).toContainText('13')
  await page.getByRole('button',{name:'Objects on this floor',exact:true}).click()
  const row=page.getByRole('button',{name:/Lathe 01/})
  await row.focus()
  const tooltip=page.getByRole('tooltip')
  await expect(tooltip).toContainText('Lathe 01')
  await expect(tooltip).toContainText(latheDimensions)
  await expect(tooltip).toContainText('7.5')
  await expect(page.getByRole('heading',{name:'Plan details',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Objects on this floor',exact:true}).focus()
  await row.hover()
  await expect(tooltip).toContainText('Lathe 01')
  await page.getByRole('button',{name:'Help',exact:true}).hover()
  await expect(tooltip).not.toBeVisible()
})

test('hovering an actual machine footprint on the canvas exposes quick details',async({page})=>{
  await start(page)
  const canvas=page.locator('[data-testid="map-canvas"] canvas')
  const bounds=await canvas.boundingBox();expect(bounds).not.toBeNull()
  // Aim at the known sample lathe's centre in the fitted 24 × 16 m drawing.
  // This projects a target for native pointer input; assertions use the user UI.
  const box=bounds!,scale=Math.min((box.width-160)/24460,(box.height-170)/16460)
  const x=box.x+(box.width-24000*scale)/2+3250*scale
  const y=box.y+(box.height-16000*scale)/2+3000*scale
  await page.mouse.move(x,y)
  await expect(page.getByRole('tooltip')).toContainText('Lathe 01')
  await expect(page.getByRole('tooltip')).toContainText(latheDimensions)
  await page.mouse.move(box.x+10,box.y+10)
  await expect(page.getByRole('tooltip')).not.toBeVisible()
})
