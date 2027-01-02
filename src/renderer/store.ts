import { create } from 'zustand'
import type { Point, Project } from '../core/model'
import type { Command } from '../core/commands'
import { applyCommand } from '../core/commands'
import { sampleProject } from '../../data/sample'
import { objectTypeSchema, upgradeMachineCard } from '../core/files'
export type Tool = 'select' | 'pan' | 'sketch' | 'route' | 'walkway' | 'area' | 'note'
export type Dialog = 'new' | 'machine' | 'export' | 'help' | 'issues' | 'revisions' | 'measure' | 'recovery' | 'flow' | 'area' | 'import-floor' | null
type State = {
  project: Project; floorId: string; selected: string | null; mode: 'measure' | 'plan' | '3d'; tool: Tool;
  panel: 'library' | 'objects'; dialog: Dialog; past: Project[]; future: Project[]; savedProject: Project;
  toast: string; toastError: boolean; grid: boolean; snap: boolean; clearances: boolean; dimensions: boolean;
  theme: 'light' | 'dark'; zoom: number; fitNonce: number; saving: boolean;
  areaDraft: Point[] | null; showFlows: boolean; showCadReference: boolean;
  execute(command: Command): boolean; undo(): void; redo(): void; load(project: Project, unsaved?: boolean): void;
  notify(message: string, error?: boolean): void
}
const initial = sampleProject()
export const useEditor = create<State>((set, get) => ({
  project: initial, floorId: initial.buildings[0].floors[0].id, selected: null, mode: 'plan', tool: 'select', panel: 'library', dialog: null,
  past: [], future: [], savedProject: initial, toast: '', toastError: false,
  areaDraft:null, showFlows:true, showCadReference:true,
  grid: true, snap: true, clearances: false, dimensions: true, theme: localStorage.getItem('factory-theme') === 'dark' ? 'dark' : 'light', zoom: 1, fitNonce: 0, saving: false,
  execute(command) {
    try {
      const current = get(), project = applyCommand(current.project, command)
      if (project === current.project) return true
      set({ project, past: [...current.past, current.project].slice(-200), future: [] })
      return true
    } catch (e) { get().notify(e instanceof Error ? e.message : 'Could not apply that change.', true); return false }
  },
  undo() { const s = get(); if (s.past.length) set({ project: s.past.at(-1)!, past: s.past.slice(0,-1), future: [s.project,...s.future], selected: null }) },
  redo() { const s = get(); if (s.future.length) set({ project: s.future[0], past: [...s.past,s.project], future: s.future.slice(1), selected: null }) },
  load(project,unsaved=false) {
    try {
      const saved = JSON.parse(localStorage.getItem('factory-library') ?? '[]') as unknown[]
      if(Array.isArray(saved)) {
        const cards = saved.flatMap(v=>{try{return [upgradeMachineCard(objectTypeSchema.parse(v))]}catch{return []}})
        project = { ...project, types: [...cards.filter(t=>!project.types.some(p=>p.id===t.id)),...project.types] }
      }
    } catch { /* A damaged personal library must not prevent opening a valid project. */ }
    set({ project, savedProject: unsaved ? get().savedProject : project, floorId: project.buildings[0].floors[0].id, selected: null, past: [], future: [], dialog: null, mode:'plan',tool:'select',areaDraft:null,showFlows:true,showCadReference:true,zoom: 1, fitNonce: get().fitNonce + 1 })
  },
  notify(message, error = false) { set({ toast: message, toastError: error }) },
}))
export function activeData(project = useEditor.getState().project, floorId = useEditor.getState().floorId) {
  const floor = project.buildings.flatMap(b => b.floors).find(f => f.id === floorId)!
  const option = project.options.find(o => o.id === project.activeOptionId)!
  return { floor, option, layout: option.layouts[floorId] }
}
export function placeMachine(typeId: string, position?: { x: number; y: number }): boolean {
  const s = useEditor.getState(), { floor, layout } = activeData(), type = s.project.types.find(t => t.id === typeId)
  if (!type) return false
  if(type.mount!=='floor'){s.notify('Wall and ceiling mounting is still in development. Choose a floor-mounted object for this preview.',true);return false}
  const id = crypto.randomUUID()
  const maxX = Math.max(...floor.corners.map(p => p.x)), maxY = Math.max(...floor.corners.map(p => p.y)),minX=Math.min(...floor.corners.map(p=>p.x)),minY=Math.min(...floor.corners.map(p=>p.y))
  const x = position?.x ?? Math.round(((minX+maxX) / 2 - type.length / 2 + (layout.items.length % 4) * 200) / 100) * 100
  const y = position?.y ?? Math.round(((minY+maxY) / 2 - type.width / 2 + (layout.items.length % 4) * 200) / 100) * 100
  const count = layout.items.filter(i => i.typeId === typeId).length + 1
  const ok = s.execute({ type: 'add-item', floorId: s.floorId, item: { id, typeId, label: `${type.name} ${String(count).padStart(2,'0')}`, x, y, z: 0, angle: 0, anchors: [], status: 'new', locked: false } })
  if (ok) { useEditor.setState({ selected: id, tool: 'select', mode: 'plan' }); s.notify(`${type.name} added to the plan.`) }
  return ok
}
