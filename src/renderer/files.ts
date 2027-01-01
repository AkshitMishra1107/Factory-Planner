import { decodeProject, encodeProject } from '../core/files'
import { useEditor } from './store'
export function download(bytes: Uint8Array | string, name: string, type = 'application/octet-stream'): void {
  const blob = new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], { type })
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export async function saveProject(saveAs = false): Promise<void> {
  const s = useEditor.getState()
  useEditor.setState({ saving: true })
  try {
    const bytes = encodeProject(s.project)
    if (window.desktop) {
      const path = await window.desktop.save(Array.from(bytes), s.project.name, saveAs)
      if (!path) return
    } else download(bytes, `${s.project.name}.factory`)
    useEditor.setState({ savedProject: s.project }); localStorage.removeItem('factory-recovery'); void window.desktop?.discardRecovery(); s.notify('Project saved.')
  } catch (e) { s.notify(e instanceof Error ? e.message : 'Could not save the project.', true) }
  finally { useEditor.setState({ saving: false }) }
}
export async function openProject(): Promise<void> {
  const s = useEditor.getState()
  if (s.project !== s.savedProject && !window.confirm('Open another project? Save your current project first to keep its changes.')) return
  try {
    if (window.desktop) {
      const file = await window.desktop.open()
      if (file) s.load(decodeProject(Uint8Array.from(file.bytes)))
    } else {
      const input = document.createElement('input'); input.type = 'file'; input.accept = '.factory'
      input.onchange = async () => {
        try { const file = input.files?.[0]; if (!file) return; if (file.size > 64 * 1024 * 1024) throw new Error('Project files must be smaller than 64 MB.'); s.load(decodeProject(new Uint8Array(await file.arrayBuffer()))); s.notify('Project opened.') }
        catch (e) { s.notify(e instanceof Error ? e.message : 'Could not open this file.', true) }
      }; input.click()
    }
  } catch (e) { s.notify(e instanceof Error ? e.message : 'Could not open the project.', true) }
}
