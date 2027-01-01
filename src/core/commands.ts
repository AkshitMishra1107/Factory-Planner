import { produce } from 'immer'
import type { Area, Floor, Item, Note, ObjectType, Path, Project } from './model'
import { footprintInside, itemOutline } from './geometry'
export type Command =
  | { type: 'add-item'; floorId: string; item: Item }
  | { type: 'update-item'; floorId: string; id: string; patch: Partial<Item> }
  | { type: 'remove-item'; floorId: string; id: string }
  | { type: 'set-floor'; floor: Floor }
  | { type: 'rename'; name: string }
  | { type: 'set-unit'; unit: Project['unit'] }
  | { type: 'put-type'; object: ObjectType }
  | { type: 'duplicate-option'; id: string; name: string }
  | { type: 'activate-option'; id: string }
  | { type: 'add-area'; floorId: string; area: Area }
  | { type: 'add-path'; floorId: string; path: Path }
  | { type: 'add-note'; floorId: string; note: Note }
  | { type: 'revision'; note: string; date: string }

export function applyCommand(project: Project, command: Command): Project {
  return produce(project, draft => {
    const layout = 'floorId' in command ? draft.options.find(o => o.id === draft.activeOptionId)?.layouts[command.floorId] : undefined
    switch (command.type) {
      case 'add-item': {
        if (!layout) throw new Error('Choose a floor first.')
        validatePlacement(project, command.floorId, command.item)
        if (layout.items.some(i => i.id === command.item.id)) throw new Error('This machine is already placed.')
        layout.items.push(command.item); break
      }
      case 'update-item': {
        const item = layout?.items.find(i => i.id === command.id)
        if (!item) throw new Error('Machine not found.')
        if (item.locked && Object.keys(command.patch).some(k => k !== 'locked')) throw new Error('Unlock this machine before editing it.')
        const next = { ...item, ...command.patch, id: item.id }
        validatePlacement(project, command.floorId, next)
        Object.assign(item, next); break
      }
      case 'remove-item': {
        const item = layout?.items.find(i => i.id === command.id)
        if (item?.locked) throw new Error('Unlock this machine before removing it.')
        if (layout) layout.items = layout.items.filter(i => i.id !== command.id); break
      }
      case 'set-floor': {
        for (const b of draft.buildings) {
          const index = b.floors.findIndex(f => f.id === command.floor.id)
          if (index !== -1) b.floors[index] = command.floor
        }
        break
      }
      case 'rename': draft.name = command.name; draft.info.factoryName = command.name; break
      case 'set-unit': draft.unit = command.unit; break
      case 'put-type': {
        if (command.object.length <= 0 || command.object.width <= 0) throw new Error('Machine sizes must be greater than zero.')
        const i = draft.types.findIndex(t => t.id === command.object.id)
        if (i < 0) draft.types.push(command.object); else draft.types[i] = command.object
        break
      }
      case 'duplicate-option': {
        const current = draft.options.find(o => o.id === draft.activeOptionId)!
        draft.options.push({ ...JSON.parse(JSON.stringify(current)), id: command.id, name: command.name }); draft.activeOptionId = command.id; break
      }
      case 'activate-option': if (draft.options.some(o => o.id === command.id)) draft.activeOptionId = command.id; break
      case 'add-area': layout?.areas.push(command.area); break
      case 'add-path': layout?.paths.push(command.path); break
      case 'add-note': layout?.notes.push(command.note); break
      case 'revision': draft.revisions.push({ number: draft.revisions.length + 1, date: command.date, note: command.note, snapshotAssetId: '' }); break
    }
  })
}
function validatePlacement(project: Project, floorId: string, item: Item): void {
  const floor = project.buildings.flatMap(b => b.floors).find(f => f.id === floorId)
  const type = project.types.find(t => t.id === item.typeId)
  if (!floor || !type) throw new Error('The floor or machine card is missing.')
  if (![item.x,item.y,item.angle,item.z].every(Number.isFinite)) throw new Error('Enter valid machine coordinates.')
  if (!footprintInside(itemOutline(item, type), floor.corners)) throw new Error('Keep the machine inside the building.')
}
