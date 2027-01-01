import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { PDFDocument } = createRequire(import.meta.url)('pdf-lib') as typeof import('pdf-lib')

const placedCount = (page: Page) => page.locator('.plan-summary > div').nth(1).locator('strong')
async function start(page: Page) {
  await page.goto('./')
  await expect(page.getByTestId('map-canvas')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Object library', exact: true })).toBeVisible()
}
async function newProject(page: Page, name: string) {
  await page.getByRole('button', { name: 'Factory Planner, new or open project', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Factory name', exact: true }).fill(name)
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(dialog).not.toBeVisible()
}
async function addLathe(page: Page) {
  await page.getByTitle('Add Lathe', { exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Machine label', exact: true })).toHaveValue('Lathe 03')
}
async function commitDistance(page: Page, label: string, value: string) {
  const field = page.getByRole('textbox', { name: label, exact: true })
  await field.fill(value)
  await field.press('Tab')
}

test('sample opens with a rendered map and no browser errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await start(page)
  await expect(placedCount(page)).toContainText('13')
  await expect(page.locator('.plan-summary > div').first()).toContainText('384')
  await expect(page.locator('[data-testid="map-canvas"] canvas')).toBeVisible()
  await page.screenshot({ path: 'test-results/editor-desktop.png', fullPage: true })
  expect(errors).toEqual([])
})

test('library placement, mixed-unit coordinates and keyboard nudges retain exact millimetres', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await expect(placedCount(page)).toContainText('14')
  await commitDistance(page, 'X distance', '8ft 2in')
  await commitDistance(page, 'Y distance', '11000')
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('2489')
  await page.locator('#main-editor').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('2499')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByRole('textbox', { name: 'Y distance', exact: true })).toHaveValue('11100')
})

test('rotation and locking protect a machine from keyboard movement', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await commitDistance(page, 'X distance', '6000')
  await commitDistance(page, 'Y distance', '11000')
  await page.locator('#main-editor').focus()
  await page.keyboard.press('r')
  await expect(page.getByRole('textbox', { name: 'Rotation', exact: true })).toHaveValue('90')
  await page.getByRole('button', { name: 'Lock machine', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toBeDisabled()
  await page.locator('#main-editor').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('alert')).toContainText('Unlock this machine')
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('6000')
  await page.getByRole('button', { name: 'Unlock machine', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toBeEnabled()
})

test('undo and redo restore placed objects', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(placedCount(page)).toContainText('13')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(placedCount(page)).toContainText('14')
  await page.getByRole('button', { name: 'Objects on this floor', exact: true }).click()
  await expect(page.getByRole('button', { name: /Lathe 03/ })).toBeVisible()
})

test('a copied option can change without altering the original layout', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Objects on this floor', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 01/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('2000')
  await page.getByRole('button', { name: 'Duplicate layout as a new option', exact: true }).click()
  await commitDistance(page, 'X distance', '3000')
  await page.getByRole('button', { name: 'Option A', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 01/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('2000')
  await page.getByRole('button', { name: 'Option B', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 01/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('3000')
})

test('new factory solves mixed-unit wall measurements in its worker', async ({ page }) => {
  await start(page)
  await newProject(page, 'Worker test factory')
  await page.getByRole('button', { name: 'Building measurements', exact: true }).click()
  const dialog = page.getByRole('dialog')
  // Keep the sample door inside its wall while changing the rectangle length.
  await dialog.getByRole('textbox', { name: 'Wall A to B', exact: true }).fill('80ft')
  await dialog.getByRole('textbox', { name: 'Wall C to D', exact: true }).fill('80ft')
  for (const corner of ['A', 'B', 'C', 'D']) await dialog.getByRole('combobox', { name: `Corner ${corner} angle`, exact: true }).selectOption('yes')
  await dialog.getByRole('button', { name: 'Apply measurements', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('Measurements applied.')
  await expect(dialog.getByRole('textbox', { name: 'Wall A to B', exact: true })).toHaveValue('80ft')
  await dialog.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.locator('.plan-summary > div').first()).toContainText('390')
  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toBeVisible()
})

test('unsaved changes can be restored after reload', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await commitDistance(page, 'X distance', '5500')
  await expect.poll(() => page.evaluate(() => {
    const value=localStorage.getItem('factory-recovery')
    if(!value)return null
    const project=JSON.parse(value)
    return project.options[0].layouts.ground.items.find((item:{label:string})=>item.label==='Lathe 03')?.x
  })).toBe(5500)
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Restore your last session?')
  await dialog.getByRole('button', { name: 'Restore session', exact: true }).click()
  await expect(placedCount(page)).toContainText('14')
  await page.getByRole('button', { name: 'Objects on this floor', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 03/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('5500')
})

test('.factory download reopens with the same machine positions', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await commitDistance(page, 'X distance', '6500')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project', exact: true }).last().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('Precision Works.factory')
  const path = await download.path()
  const buffer = await readFile(path!)
  expect(buffer[0]).toBe(0x50)
  expect(buffer[1]).toBe(0x4b)
  await newProject(page, 'Temporary empty plan')
  await page.locator('summary').filter({ hasText: /^File$/ }).click()
  const choosePromise = page.waitForEvent('filechooser')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: /Open project/ }).click()
  const chooser = await choosePromise
  await chooser.setFiles({ name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer })
  await expect(placedCount(page)).toContainText('14')
  await page.getByRole('button', { name: 'Objects on this floor', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 03/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('6500')
})

test('PDF and CSV exports download actual parseable contents', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const pdfPromise = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export file', exact: true }).click()
  const pdfDownload = await pdfPromise
  const pdfBytes = await readFile((await pdfDownload.path())!)
  expect(pdfDownload.suggestedFilename()).toBe('Precision Works-map.pdf')
  const pdf = await PDFDocument.load(pdfBytes)
  expect(pdf.getPageCount()).toBeGreaterThan(0)
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(420 / 25.4 * 72, 1)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('dialog').getByRole('combobox', { name: 'Output', exact: true }).selectOption('csv')
  const csvPromise = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Export file', exact: true }).click()
  const csvDownload = await csvPromise
  const csv = await readFile((await csvDownload.path())!, 'utf8')
  expect(csvDownload.suggestedFilename()).toMatch(/machines\.csv$/)
  expect(csv).toContain('Lathe 01')
  expect(csv).toContain('2500')
  expect(csv.split(/\r?\n/).filter(Boolean).length).toBe(14)
})

test('theme preference persists and keyboard help is accessible', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Use dark theme', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Keyboard shortcuts', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Nudge 10 mm')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('mobile workspace stays within the viewport and its panels remain reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(page.getByTestId('map-canvas')).toBeVisible()
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width)
  await page.getByRole('button', { name: 'Object library', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Object library', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle object details', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Plan details', exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/editor-mobile.png', fullPage: true })
})

test('3D is read only and returns to a working 2D editor', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: '3D view', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeDisabled()
  await expect(page.locator('.view3d canvas').or(page.getByText('3D could not start on this computer.', { exact: true }))).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Plan', exact: true }).click()
  await expect(page.getByTestId('map-canvas')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeEnabled()
})

test('rejected coordinates reset to the actual machine position and remain undoable', async ({ page }) => {
  await start(page)
  await addLathe(page)
  await commitDistance(page, 'X distance', '6000')
  await commitDistance(page, 'X distance', '999999')
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).toHaveValue('6000')
  await expect(page.getByRole('alert').filter({hasText:'inside'})).toBeVisible()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(placedCount(page)).toContainText('14')
  await page.getByRole('button', { name: 'Objects on this floor', exact: true }).click()
  await page.getByRole('button', { name: /Lathe 03/ }).click()
  await expect(page.getByRole('textbox', { name: 'X distance', exact: true })).not.toHaveValue('6000')
})

test('a small new factory has valid geometry and saves a readable project', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Factory Planner, new or open project', exact: true }).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Factory name', exact: true }).fill('Small workshop')
  await dialog.getByRole('textbox', { name: 'Inside length', exact: true }).fill('5m')
  await dialog.getByRole('textbox', { name: 'Inside width', exact: true }).fill('4m')
  await dialog.getByRole('textbox', { name: 'Floor height', exact: true }).fill('3m')
  await dialog.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(page.locator('.plan-summary > div').first()).toContainText('20')
  const downloadPromise=page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project', exact: true }).last().click()
  const download=await downloadPromise
  expect(download.suggestedFilename()).toBe('Small workshop.factory')
  const buffer=await readFile((await download.path())!)
  expect(buffer[0]).toBe(0x50)
  expect(buffer.length).toBeGreaterThan(500)
  await expect(page.getByRole('alert')).not.toBeVisible()
})

test('personal machine cards survive creating another project and browser reload', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name:'Create machine card',exact:true }).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('textbox', { name:'Machine name',exact:true }).fill('Custom test fixture')
  await dialog.getByRole('textbox', { name:'Length',exact:true }).fill('1200 mm')
  await dialog.getByRole('textbox', { name:'Width',exact:true }).fill('800 mm')
  await dialog.getByRole('checkbox', { name:'Place on the current plan',exact:true }).uncheck()
  await dialog.getByRole('button', { name:'Save machine card',exact:true }).click()
  page.once('dialog',dialog=>dialog.accept())
  await newProject(page,'Library persistence')
  await page.getByRole('button', { name:'My machines',exact:true }).click()
  await expect(page.getByTitle('Add Custom test fixture', { exact:true })).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>{
    const value=localStorage.getItem('factory-recovery')
    return value?JSON.parse(value).name:null
  })).toBe('Library persistence')
  page.once('dialog',dialog=>dialog.accept())
  await page.reload()
  await page.getByRole('dialog').getByRole('button', { name:'Restore session',exact:true }).click()
  await page.getByRole('button', { name:'My machines',exact:true }).click()
  await expect(page.getByTitle('Add Custom test fixture', { exact:true })).toBeVisible()
})

test('continuous edits retain a bounded recovery snapshot without waiting for idle time', async ({ page }) => {
  await page.clock.install()
  await start(page)
  const now=await page.evaluate(()=>Date.now())
  await page.clock.pauseAt(now+1000)
  await addLathe(page)
  // Change the project every half-second, continually cancelling the idle save.
  // The independent periodic recovery timer must still record the current plan.
  for(let i=0;i<32;i++) {
    await commitDistance(page,'X distance',String(5000+i*10))
    await page.clock.fastForward(500)
  }
  const savedX=await page.evaluate(()=>{
    const value=localStorage.getItem('factory-recovery')
    if(!value)return null
    const project=JSON.parse(value)
    return project.options[0].layouts.ground.items.find((item:{label:string})=>item.label==='Lathe 03')?.x
  })
  // Timer phase depends on app startup; any snapshot made during these edits
  // proves periodic recovery runs while the 1-second idle timer is cancelled.
  expect(savedX).toBeGreaterThanOrEqual(5000)
  expect(savedX).toBeLessThanOrEqual(5310)
})
