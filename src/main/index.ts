import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { join, basename } from 'node:path'
import { readFile, writeFile, rename, copyFile, stat, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { decodeProject } from '../core/files'
let win: BrowserWindow | null = null
let currentFile: { path: string; projectId: string } | null = null
let dirty = false
if(process.env.FACTORY_TEST==='1'&&process.env.FACTORY_TEST_DATA)app.setPath('userData',process.env.FACTORY_TEST_DATA)
else if(app.isPackaged){
  const legacyProfile=join(app.getPath('appData'),'Factory Planner')
  if(existsSync(legacyProfile)&&!existsSync(app.getPath('userData')))app.setPath('userData',legacyProfile)
}
const recoveryPath = () => join(app.getPath('userData'), 'recovery.factory')
async function atomicWrite(path: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${path}.tmp`
  try { await copyFile(path, `${path}.bak`) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
  await writeFile(temporary, bytes)
  await rename(temporary, path)
}
function checkedProject(value: unknown): { bytes: Uint8Array; projectId: string } {
  if (!Array.isArray(value) || value.length > 64 * 1024 * 1024 || !value.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) throw new Error('Invalid project data.')
  const bytes = Uint8Array.from(value)
  return { bytes, projectId: decodeProject(bytes).id }
}
function trustedSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) throw new Error('Untrusted request.')
}
function registerFiles(): void {
  ipcMain.handle('project:open', async event => {
    trustedSender(event)
    const result = await dialog.showOpenDialog(win!, { filters: [{ name: 'Factory project', extensions: ['factory'] }], properties: ['openFile'] })
    if (result.canceled) return null
    const path = result.filePaths[0]
    if ((await stat(path)).size > 64 * 1024 * 1024) throw new Error('Project files must be smaller than 64 MB.')
    const bytes = await readFile(path)
    currentFile = { path, projectId: decodeProject(bytes).id }; dirty = false
    return { bytes: Array.from(bytes), path }
  })
  ipcMain.handle('project:save', async (event, value: unknown, name: unknown, saveAs: unknown) => {
    trustedSender(event)
    const { bytes, projectId } = checkedProject(value)
    if (typeof name !== 'string' || name.length > 200 || typeof saveAs !== 'boolean') throw new Error('Invalid save request.')
    let path = currentFile?.projectId === projectId ? currentFile.path : undefined
    if (!path || saveAs) {
      const result = await dialog.showSaveDialog(win!, { defaultPath: `${basename(name).replace(/[<>:"/\\|?*]/g, '_')}.factory`, filters: [{ name: 'Factory project', extensions: ['factory'] }] })
      if (result.canceled || !result.filePath) return null
      path = result.filePath
    }
    await atomicWrite(path, bytes); currentFile = { path, projectId }; dirty = false
    return path
  })
  ipcMain.handle('project:autosave', async (event, value: unknown) => { trustedSender(event); await atomicWrite(recoveryPath(), checkedProject(value).bytes) })
  ipcMain.handle('project:recovery', async event => {
    trustedSender(event)
    try { const bytes = await readFile(recoveryPath()); decodeProject(bytes); return Array.from(bytes) }
    catch { return null }
  })
  ipcMain.handle('project:discard-recovery', async event => { trustedSender(event); try { await unlink(recoveryPath()) } catch { /* no recovery file */ } })
  ipcMain.on('project:dirty', (event, value: unknown) => { trustedSender(event); if (typeof value === 'boolean') dirty = value })
}
function createWindow(): void {
  win = new BrowserWindow({ width: 1540, height: 960, minWidth: 1280, minHeight: 720, show: false, backgroundColor: '#f3f5f8', autoHideMenuBar: true,
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } })
  win.setMenu(null)
  win.once('ready-to-show', () => { if(process.env.FACTORY_TEST!=='1')win?.show() })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => { if (url !== win?.webContents.getURL()) event.preventDefault() })
  win.on('close', event => {
    if (dirty) {
      const choice = dialog.showMessageBoxSync(win!, { type: 'question', buttons: ['Keep editing', 'Close and keep recovery copy'], defaultId: 0, cancelId: 0, message: 'There are unsaved changes.', detail: 'Save the project before closing, or keep the recovery copy for next time.' })
      if (choice === 0) event.preventDefault()
    }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}
app.whenReady().then(() => { registerFiles(); createWindow() })
app.on('window-all-closed', () => app.quit())
