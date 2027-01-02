import { test,expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('local OCCT worker imports genuine STEP units without changing the renderer CSP',async({page})=>{
  test.setTimeout(100000)
  await page.goto('./')
  const origin=new URL(page.url()).origin
  const originalCsp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  const requests:string[]=[]
  page.on('request',request=>requests.push(request.url()))
  for(const unit of ['mm','m','in']){
    const file=await readFile(`node_modules/occt-import-js/test/testfiles/cube-units/cube-${unit}.step`)
    await page.getByRole('button',{name:'Create machine card',exact:true}).click()
    const dialog=page.getByRole('dialog')
    await dialog.locator('summary').filter({hasText:'Import CAD geometry'}).click()
    await dialog.getByLabel('Machine CAD file',{exact:true}).setInputFiles({name:`cube-${unit}.step`,mimeType:'application/step',buffer:file})
    await expect(dialog.getByRole('img',{name:'Imported plan footprint',exact:true})).toBeVisible({timeout:45000})
    await expect(dialog.getByRole('textbox',{name:'Length',exact:true})).toHaveValue('1000')
    await expect(dialog.getByRole('textbox',{name:'Width',exact:true})).toHaveValue('1000')
    await expect(dialog.getByRole('textbox',{name:'Height (optional)',exact:true})).toHaveValue('1000')
    await expect(dialog.getByRole('button',{name:'Save machine card',exact:true})).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
  }
  expect(requests.some(url=>url.includes('occt-import-js')&&url.includes('.wasm'))).toBe(true)
  expect(requests.filter(url=>!url.startsWith(`${origin}/`))).toEqual([])
  expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toBe(originalCsp)
  expect(originalCsp).not.toContain('unsafe-eval')
})

test('STEP previews a curved footprint with its through-hole',async({page})=>{
  test.setTimeout(70000)
  await page.goto('./')
  const file=await readFile('node_modules/occt-import-js/test/testfiles/cax-if/sg1-c5-214.stp')
  await page.getByRole('button',{name:'Create machine card',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByText('Import CAD geometry',{exact:true}).click()
  await dialog.getByLabel('Machine CAD file',{exact:true}).setInputFiles({name:'Rounded housing.step',mimeType:'application/step',buffer:file})
  const outline=dialog.getByRole('img',{name:'Imported plan footprint',exact:true})
  await expect(outline).toBeVisible({timeout:50000})
  const path=await outline.locator('path').getAttribute('d')
  expect(path?.match(/ L /g)?.length).toBeGreaterThan(3)
  expect(path?.match(/ Z/g)?.length).toBeGreaterThan(1)
  await dialog.getByRole('button',{name:'Save machine card',exact:true}).click()
  await expect(page.getByRole('textbox',{name:'Machine label',exact:true})).toHaveValue('Rounded housing 01')
})
