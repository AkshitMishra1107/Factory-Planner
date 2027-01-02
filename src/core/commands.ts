import { produce } from 'immer'
import type { Area, Floor, Item, Layout, MaterialLink, Note, ObjectType, Path, Project } from './model'
import { distance, footprintInside, isSimplePolygon, itemWithinFloor, pointInPolygon } from './geometry'
import { validateFootprint } from './footprint'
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
  | { type: 'put-flow'; floorId: string; link: MaterialLink }
  | { type: 'remove-flow'; floorId: string; id: string }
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
        if (layout) {
          layout.items = layout.items.filter(i => i.id !== command.id)
          if (layout.flows) layout.flows = layout.flows.filter(link => ![link.from,link.to].some(end => end.kind==='item'&&end.id===command.id))
        }
        break
      }
      case 'set-floor': {
        const current = project.buildings.flatMap(b => b.floors).find(f => f.id === command.floor.id)
        if (!current) throw new Error('The floor to edit is missing.')
        validateFloor(command.floor)
        for (const option of project.options) for (const item of option.layouts[command.floor.id]?.items ?? []) {
          const type = project.types.find(t => t.id === item.typeId)
          if (!type || !itemWithinFloor(item, type, command.floor.corners)) throw new Error(`${item.label} would be outside the building in ${option.name}. Move it before changing the outline.`)
          if (item.anchors.length) throw new Error('This build cannot recalculate anchored machines. Remove the anchors before changing the building.')
        }
        for (const b of draft.buildings) {
          const index = b.floors.findIndex(f => f.id === command.floor.id)
          if (index !== -1) b.floors[index] = command.floor
        }
        break
      }
      case 'rename': {
        if (!command.name.trim() || command.name.length > 200) throw new Error('Enter a project name between 1 and 200 characters.')
        draft.name = command.name.trim(); draft.info.factoryName = command.name.trim(); break
      }
      case 'set-unit': draft.unit = command.unit; break
      case 'put-type': {
        validateType(command.object)
        for (const option of project.options) for (const building of project.buildings) for (const floor of building.floors) {
          for (const item of option.layouts[floor.id]?.items ?? []) if (item.typeId === command.object.id && !itemWithinFloor(item, command.object, floor.corners)) throw new Error(`The new size would put ${item.label} outside the building. Move it before changing the card.`)
        }
        const i = draft.types.findIndex(t => t.id === command.object.id)
        if (i < 0) draft.types.push(command.object); else draft.types[i] = command.object
        break
      }
      case 'duplicate-option': {
        if (draft.options.some(o => o.id === command.id)) throw new Error('A plan option with that identifier already exists.')
        if (!command.name.trim()) throw new Error('Enter a name for this option.')
        const current = draft.options.find(o => o.id === draft.activeOptionId)!
        draft.options.push({ ...JSON.parse(JSON.stringify(current)), id: command.id, name: command.name }); draft.activeOptionId = command.id; break
      }
      case 'activate-option': {
        if (!draft.options.some(o => o.id === command.id)) throw new Error('Plan option not found.')
        draft.activeOptionId = command.id; break
      }
      case 'add-area': {
        if (!layout) throw new Error('Choose a floor first.')
        if (!isSimplePolygon(command.area.outline)) throw new Error('Draw an area without crossing its edges.')
        if (!command.area.name.trim()) throw new Error('Enter a name for this area.')
        if (layout.areas.some(a => a.id === command.area.id)) throw new Error('This area is already on the plan.')
        const floor = project.buildings.flatMap(b=>b.floors).find(f=>f.id===command.floorId)
        if (!floor||!footprintInside(command.area.outline,floor.corners)) throw new Error('Draw the marked area entirely inside the building.')
        layout.areas.push(command.area); break
      }
      case 'put-flow': {
        if (!layout) throw new Error('Choose a floor first.')
        const floor=project.buildings.flatMap(b=>b.floors).find(f=>f.id===command.floorId)
        validateMaterialLink(command.link,layout,floor)
        const links=layout.flows??(layout.flows=[])
        const index=links.findIndex(link=>link.id===command.link.id)
        if (index===-1) links.push(command.link); else links[index]=command.link
        break
      }
      case 'remove-flow': {
        if(layout?.flows) layout.flows=layout.flows.filter(link=>link.id!==command.id)
        break
      }
      case 'add-path': {
        if (!layout) throw new Error('Choose a floor first.')
        if (command.path.points.length < 2 || command.path.points.some(p => ![p.x,p.y,p.z].every(Number.isFinite)) || !Number.isFinite(command.path.width) || command.path.width < 0) throw new Error('A path needs two valid points and a non-negative width.')
        if (layout.paths.some(p => p.id === command.path.id)) throw new Error('This path is already on the plan.')
        layout.paths.push(command.path); break
      }
      case 'add-note': {
        if (!layout) throw new Error('Choose a floor first.')
        if (![command.note.x,command.note.y].every(Number.isFinite) || !command.note.text.trim()) throw new Error('Enter a note and a valid position.')
        if (layout.notes.some(n => n.id === command.note.id)) throw new Error('This note is already on the plan.')
        layout.notes.push(command.note); break
      }
      case 'revision': draft.revisions.push({ number: draft.revisions.length + 1, date: command.date, note: command.note, snapshotAssetId: '' }); break
    }
  })
}
function validatePlacement(project: Project, floorId: string, item: Item): void {
  const floor = project.buildings.flatMap(b => b.floors).find(f => f.id === floorId)
  const type = project.types.find(t => t.id === item.typeId)
  if (!floor || !type) throw new Error('The floor or machine card is missing.')
  if (item.label.length > 200) throw new Error('Machine labels must be 200 characters or fewer.')
  if (![item.x,item.y,item.angle,item.z].every(Number.isFinite)) throw new Error('Enter valid machine coordinates.')
  if (!itemWithinFloor(item, type, floor.corners)) throw new Error('Keep the machine inside the building.')
}
export function validateMaterialLink(link: MaterialLink, layout: Layout, floor?: Floor): void {
  const exists = (endpoint: MaterialLink['from']) => endpoint.kind==='item' ? layout.items.some(item=>item.id===endpoint.id) : layout.areas.some(area=>area.id===endpoint.id)
  const same = (a:MaterialLink['from'],b:MaterialLink['from']) => a.id===b.id&&a.kind===b.kind
  if(!link.id||same(link.from,link.to)||!exists(link.from)||!exists(link.to)) throw new Error('Connect two different machines or marked areas on this floor.')
  if(link.label!==undefined&&link.label.length>120) throw new Error('Use a material label of 120 characters or fewer.')
  if((link.via?.length??0)>20 || link.via?.some(p=>![p.x,p.y].every(Number.isFinite)||Math.abs(p.x)>10_000_000||Math.abs(p.y)>10_000_000||(floor&&!pointInPolygon(p,floor.corners)))) throw new Error('Use at most 20 route bends inside the building.')
  if(layout.flows?.some(other=>other.id!==link.id&&same(other.from,link.from)&&same(other.to,link.to))) throw new Error('Those stations already have a connection in this direction.')
}
export function validateType(type: ObjectType): void {
  if (type.outline && (type.outline.length > 1000 || !isSimplePolygon(type.outline) || type.outline.some(point => point.x < 0 || point.x > type.length || point.y < 0 || point.y > type.width))) throw new Error('The machine footprint must be a simple outline within its length and width.')
  const mesh = type.cadMesh
  if(type.footprint){
    validateFootprint(type.footprint)
    if(type.footprint.some(polygon=>[polygon.outer,...polygon.holes].some(ring=>ring.some(point=>point.x < -0.01 || point.y < -0.01 || point.x > type.length + 0.01 || point.y > type.width + 0.01)))) throw new Error('The projected footprint is outside its declared dimensions.')
  }
  if (mesh) {
    const { vertices, indices } = mesh
    const sizes = [type.length, type.height ?? 0, type.width]
    if (vertices.length < 9 || vertices.length > 45000 || vertices.length % 3 || indices.length < 3 || indices.length > 90000 || indices.length % 3
      || vertices.some((value, index) => !Number.isFinite(value) || value < 0 || value > sizes[index % 3] + 0.01)
      || indices.some(index => !Number.isInteger(index) || index < 0 || index >= vertices.length / 3)) throw new Error('The CAD mesh is outside its declared dimensions or contains invalid triangles.')
  }
  if (![type.length,type.width].every(v => Number.isFinite(v) && v > 0) || (type.height !== undefined && (!Number.isFinite(type.height) || type.height < 0))) throw new Error('Machine sizes must be valid numbers greater than zero.')
  if (Object.values(type.space).some(v => !Number.isFinite(v) || v < 0)) throw new Error('Working-space distances must be non-negative numbers.')
  if (!type.name.trim() || type.name.length > 200) throw new Error('Enter a machine name between 1 and 200 characters.')
}
export function validateFloor(floor: Floor): void {
  if (!isSimplePolygon(floor.corners)) throw new Error('The building outline must close without crossing or retracing walls.')
  if (!Number.isFinite(floor.height) || floor.height <= 0) throw new Error('Floor height must be greater than zero.')
  const corners = new Map(floor.corners.map(c => [c.id,c])), wallIds = new Set<string>()
  if (corners.size !== floor.corners.length) throw new Error('Every corner needs a different identifier.')
  for (const wall of floor.walls) {
    if (wallIds.has(wall.id) || !corners.has(wall.a) || !corners.has(wall.b) || wall.a === wall.b) throw new Error('A wall has a missing or repeated corner.')
    if (![wall.thickness,wall.height].every(v => Number.isFinite(v) && v > 0)) throw new Error('Wall sizes must be greater than zero.')
    wallIds.add(wall.id)
  }
  const walls = new Map(floor.walls.map(w => [w.id,w]))
  for (const opening of floor.openings) {
    const wall = walls.get(opening.wallId)
    if (!wall) throw new Error('An opening refers to a missing wall.')
    const length = distance(corners.get(wall.a)!,corners.get(wall.b)!)
    if (![opening.offset,opening.width,opening.height,opening.sill].every(Number.isFinite) || opening.offset < 0 || opening.width <= 0 || opening.height <= 0 || opening.sill < 0 || opening.offset + opening.width > length + .01 || opening.sill + opening.height > wall.height + .01) throw new Error('A door or window does not fit its wall. Check its offset, width and height.')
  }
}
