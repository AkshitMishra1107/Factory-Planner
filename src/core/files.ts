import { z } from 'zod'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Project } from './model'
import { validateFloor, validateMaterialLink, validateType } from './commands'
import { projectMeshFootprint } from './footprint'
import type { ObjectType } from './model'
import { isSimplePolygon } from './geometry'
const num = z.number().finite().min(-10_000_000).max(10_000_000)
const size = num.nonnegative()
const id = z.string().min(1).max(160)
const text = z.string().max(10000)
const point = z.object({ x: num, y: num })
const line = z.object({ points: z.array(point).max(10000), width: size })
const measurement = z.object({ id, from: id, to: id, parts: z.array(size).min(1).max(1000) })
export const objectTypeSchema = z.object({
  id, name: text.min(1).max(200), length: size.positive(), width: size.positive(), height: size.optional(), outline: z.array(point).max(1000).optional(),
  appearance: z.enum(['lathe','mill','press','rack','bench','tank','cabinet','conveyor']).optional(),
  cadMesh: z.object({ vertices: z.array(size).min(9).max(45000), indices: z.array(z.number().int().min(0).max(14999)).min(3).max(90000) }).optional(),
  footprint: z.array(z.object({outer:z.array(point).min(3).max(10000),holes:z.array(z.array(point).min(3).max(10000)).max(1000)})).min(1).max(1000).optional(),
  space: z.object({ front: size, back: size, left: size, right: size }), mount: z.enum(['floor','wall','ceiling']),
  points: z.array(z.object({ kind: z.enum(['power','water','air','gas','drain','exhaust','bolt']), x: num, y: num, z: num, note: text.optional() })).max(10000),
  foundation: z.object({ length: size, width: size, depth: size, x: num, y: num, note: text.optional() }).optional(),
  powerKw: size.optional(), weightKg: size.optional(), photoId: id.optional(), modelAssetId: id.optional(), attachmentIds: z.array(id).max(1000), note: text.optional(),
})
const floorSchema = z.object({
  id, name: text.max(200), elevation: num, height: size,
  corners: z.array(point.extend({ id, square: z.enum(['assumed','yes','no']) })).min(3).max(1000),
  walls: z.array(z.object({ id, a: id, b: id, thickness: size, height: size, inner: z.boolean() })).max(5000),
  measurements: z.array(measurement).max(10000),
  openings: z.array(z.object({ id, wallId: id, kind: z.enum(['door','shutter','window','ventilator']), offset: size, width: size, height: size, sill: size, swing: z.enum(['left','right','none']), openablePercent: z.number().min(0).max(100), isExit: z.boolean() })).max(5000),
  columns: z.array(point.extend({ id, shape: z.enum(['rect','round']), width: size, depth: size, angle: num })).max(10000),
  stairs: z.array(z.object({ id, kind: z.enum(['stair','lift']), fromFloorId: id, toFloorId: id, outline: z.array(point).max(1000) })).max(1000),
  cadReference:z.object({sourceName:z.string().max(220),boundaryLayer:z.string().max(200),segments:z.array(z.object({a:point,b:point,layer:z.string().max(200)})).max(20000)}).optional(),
  backdrop: z.object({ assetId: id, x: num, y: num, mmPerPixel: size, angle: num, opacity: z.number().min(0).max(1) }).optional(),
})
const flowEndpointSchema = z.object({ kind:z.enum(['item','area']),id })
const layoutSchema = z.object({
  items: z.array(z.object({ id, typeId: id, label: text.max(200), x: num, y: num, z: num, angle: num, anchors: z.array(z.object({ refId: id, distance: size })).max(2), status: z.enum(['existing','new','moving','removing']), locked: z.boolean() })).max(10000),
  areas: z.array(z.object({ id, name: text, outline: z.array(point).min(3).max(1000), tags: z.array(z.enum(['hot','cold','clean','hazardous'])), isRoom: z.boolean(), maxWorkers: size.optional(), purpose:z.enum(['production','staging','packing','storage','dispatch']).optional() })).max(1000),
  paths: z.array(z.object({ id, kind: z.enum(['walkway','line','pipe','duct','cable','conveyor','route','drain','escape']), points: z.array(point.extend({ z: num })).min(2).max(10000), width: size })).max(5000),
  notes: z.array(point.extend({ id, text })).max(5000), dimensions: z.array(z.object({ id, from: point, to: point })).max(5000),
  flows:z.array(z.object({id,from:flowEndpointSchema,to:flowEndpointSchema,via:z.array(point).max(20).optional(),label:z.string().max(120).optional()})).max(2000).optional(),
})
export const projectSchema = z.object({
  schemaVersion: z.union([z.literal(1),z.literal(2)]), id, name: text.min(1).max(200), unit: z.enum(['metric','imperial']),
  info: z.object({ factoryName: text.optional(), address: text.optional(), occupier: text.optional(), drawnBy: text.optional() }),
  site: z.object({ north: num, boundary: z.array(point).max(10000), roads: z.array(line).max(1000), drains: z.array(line).max(1000), neighbours: z.array(z.object({ outline: z.array(point).max(1000), label: text })).max(1000), gates: z.array(point.extend({ width: size })).max(1000) }),
  processFlow: z.object({ description: text, nodes: z.array(z.object({ id, kind: z.enum(['raw','step','intermediate','product']), label: text, quantity: text.optional(), x: num, y: num })).max(1000), links: z.array(z.object({ from: id, to: id })).max(1000) }),
  buildings: z.array(z.object({ id, name: text, x: num, y: num, angle: num, floors: z.array(floorSchema).min(1).max(100), roof: z.object({ type: z.enum(['flat','single','double']), eaves: size, ridge: size, ridgeAlong: z.enum(['x','y']), parapet: size }), sectionLines: z.array(z.object({ id, a: point, b: point, look: z.enum(['left','right']) })).max(1000) })).min(1).max(100),
  ties: z.array(measurement).max(10000), options: z.array(z.object({ id, name: text, layouts: z.record(z.string(), layoutSchema) })).min(1).max(100), activeOptionId: id,
  types: z.array(objectTypeSchema).max(10000), revisions: z.array(z.object({ number: size, date: text, note: text, snapshotAssetId: text })).max(1000),
  assets: z.array(z.object({ id, kind: z.enum(['image','pdf','dxf','glb','step','snapshot']), path: z.string().max(1024) })).max(1000),
})
export function upgradeMachineCard(type:ObjectType):ObjectType {
  validateType(type)
  if(!type.cadMesh||type.footprint)return type
  const upgraded={...type,footprint:projectMeshFootprint(type.cadMesh)}
  validateType(upgraded)
  return upgraded
}
export function parseProject(value: unknown): Project {
  if (value && typeof value === 'object' && 'schemaVersion' in value && value.schemaVersion !== 1 && value.schemaVersion !== 2) throw new Error('This file uses a different version. Open it with the matching LayoutLab version.')
  const result = projectSchema.safeParse(value)
  if (!result.success) throw new Error(`The project file is invalid: ${result.error.issues[0]?.path.join('.') || 'project'}.`)
  const p = result.data
  // This development format stores project.json only. Refuse bundled assets
  // explicitly rather than accepting a file whose images/models would be lost.
  if (p.assets.length || p.types.some(t => t.photoId || t.modelAssetId || t.attachmentIds.length) || p.buildings.some(b => b.floors.some(f => f.backdrop))) throw new Error('This build cannot open projects with image, model or attachment assets yet. Keep the original file unchanged.')
  p.types=p.types.map(upgradeMachineCard)
  if (!p.options.some(o => o.id === p.activeOptionId)) throw new Error('The active plan option is missing.')
  const unique = (ids: string[]) => new Set(ids).size === ids.length
  if (!unique(p.types.map(t => t.id)) || !unique(p.options.map(o => o.id)) || !unique(p.buildings.map(b => b.id))) throw new Error('The file contains duplicate identifiers.')
  const typeIds = new Set(p.types.map(t => t.id))
  const floors = p.buildings.flatMap(b => b.floors)
  if (!unique(floors.map(f => f.id))) throw new Error('The file contains duplicate floors.')
  const floorIds = new Set(floors.map(f => f.id))
  for (const option of p.options) if (Object.keys(option.layouts).some(floorId => !floorIds.has(floorId))) throw new Error('A plan contains a layout for a missing floor.')
  for (const f of floors) {
    validateFloor(f)
    const corners = new Set(f.corners.map(c => c.id)), walls = new Set(f.walls.map(w => w.id))
    if (!unique(f.corners.map(c => c.id)) || !unique(f.walls.map(w => w.id)) || !unique(f.columns.map(c => c.id)) || !unique(f.openings.map(o => o.id)) || !unique(f.measurements.map(m => m.id)) || f.walls.some(w => !corners.has(w.a) || !corners.has(w.b)) || f.measurements.some(m => !corners.has(m.from) || !corners.has(m.to) || m.from === m.to || m.parts.reduce((sum,v) => sum + v,0) <= 0) || f.openings.some(o => !walls.has(o.wallId))) throw new Error('A building refers to a missing, duplicate or invalid element.')
    if (f.stairs.some(stair => !floorIds.has(stair.fromFloorId) || !floorIds.has(stair.toFloorId))) throw new Error('A stair refers to a missing floor.')
    const references = new Set([...walls,...f.columns.map(c => c.id)])
    for (const option of p.options) {
      const layout = option.layouts[f.id]
      if (!layout || !unique(layout.items.map(i => i.id)) || layout.items.some(i => !typeIds.has(i.typeId))) throw new Error('A plan refers to a missing machine card or floor.')
      if (layout.items.some(i => i.anchors.some(a => !references.has(a.refId)))) throw new Error('A machine is anchored to a missing wall or column.')
      if (!unique(layout.areas.map(a => a.id)) || !unique(layout.paths.map(a => a.id)) || !unique(layout.notes.map(a => a.id))) throw new Error('A plan contains duplicate area, path or note identifiers.')
      if (layout.areas.some(a => !isSimplePolygon(a.outline))) throw new Error('A plan area has a crossing or invalid outline.')
      if(layout.flows){
        if(!unique(layout.flows.map(link=>link.id)))throw new Error('Material connections must have unique identifiers.')
        for(const link of layout.flows)validateMaterialLink(link,layout,f)
      }
    }
  }
  return p
}
export function encodeProject(project: Project): Uint8Array {
  const checked=parseProject(project)
  if(checked.types.some(type=>type.footprint)||checked.buildings.some(building=>building.floors.some(floor=>floor.cadReference))||checked.options.some(option=>Object.values(option.layouts).some(layout=>layout.flows?.length||layout.areas.some(area=>area.purpose))))checked.schemaVersion=2
  const bytes = strToU8(JSON.stringify(checked))
  if (bytes.length > 8 * 1024 * 1024) throw new Error('This project exceeds 8 MB of project data. Remove some CAD geometry or use simpler models before saving.')
  return zipSync({ 'project.json': bytes }, { level: 6 })
}
export function decodeProject(bytes: Uint8Array): Project {
  if (bytes.length > 64 * 1024 * 1024) throw new Error('Project files must be smaller than 64 MB.')
  let entries: Record<string, Uint8Array>
  let unsupportedEntries = false
  try {
    entries = unzipSync(bytes, { filter: file => {
      if (file.name !== 'project.json') unsupportedEntries = true
      if (file.name === 'project.json' && file.originalSize > 8 * 1024 * 1024) throw new Error('Project data is too large.')
      return file.name === 'project.json'
    } })
  } catch { throw new Error('This is not a supported .factory file, or the archive is damaged.') }
  if (unsupportedEntries) throw new Error('This build cannot open archive asset bundles yet. Keep the original file unchanged.')
  if (!entries['project.json']) throw new Error('The archive has no project.json file.')
  return parseProject(JSON.parse(strFromU8(entries['project.json'])))
}
