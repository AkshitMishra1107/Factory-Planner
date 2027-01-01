import { contextBridge, ipcRenderer } from 'electron'
contextBridge.exposeInMainWorld('desktop', {
  open: () => ipcRenderer.invoke('project:open'),
  save: (bytes: number[], name: string, saveAs: boolean) => ipcRenderer.invoke('project:save', bytes, name, saveAs),
  autosave: (bytes: number[]) => ipcRenderer.invoke('project:autosave', bytes),
  recovery: () => ipcRenderer.invoke('project:recovery'),
  discardRecovery: () => ipcRenderer.invoke('project:discard-recovery'),
  dirty: (value: boolean) => ipcRenderer.send('project:dirty', value),
})
