import type { Point } from './model'
import { isSimplePolygon, signedArea } from './geometry'

export const DXF_UNITS = [
  { value: 'mm', label: 'Millimetres', millimetres: 1 },
  { value: 'cm', label: 'Centimetres', millimetres: 10 },
  { value: 'm', label: 'Metres', millimetres: 1000 },
  { value: 'in', label: 'Inches', millimetres: 25.4 },
  { value: 'ft', label: 'Feet', millimetres: 304.8 },
] as const
export type DxfUnit = typeof DXF_UNITS[number]['value']
export type DxfFootprint = {
  length: number
  width: number
  points: Point[]
  unit: DxfUnit
  unitSource: 'header' | 'override'
  sourceEntity: 'LWPOLYLINE' | 'POLYLINE'
  sourceLayer: string
  maxRoundingErrorMm: number
}
export type DxfImportErrorCode = 'units-required' | 'invalid-dxf' | 'unsupported-entity' | 'ambiguous-contours' | 'invalid-outline' | 'limit-exceeded'
export class DxfImportError extends Error {
  constructor(public readonly code: DxfImportErrorCode, message: string) { super(message); this.name = 'DxfImportError' }
}

const LIMITS = { characters: 8 * 1024 * 1024, pairs: 100_000, entities: 5000, vertices: 1000, lineLength: 4096, extentMm: 10_000_000, absoluteMm: 1_000_000_000_000 }
type Tag = { code: number; value: string; line: number }
type Entity = { type: string; tags: Tag[] }
type Contour = { entity: DxfFootprint['sourceEntity']; layer: string; points: Point[] }
function fail(code: DxfImportErrorCode, message: string): never { throw new DxfImportError(code, message) }
const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

/**
 * Imports one explicit closed, straight, model-space contour from local ASCII DXF.
 * No entity evaluation, external references, extraction or network access occurs.
 * Output keeps DXF XY orientation and normalizes the minimum X/Y to zero in mm.
 */
export function parseDxfFootprint(text: string, unitOverride?: DxfUnit): DxfFootprint {
  const sections = readSections(readTags(text))
  const { unit, unitSource, factor } = readUnits(sections.get('HEADER') ?? [], unitOverride)
  const entityTags = sections.get('ENTITIES')
  if (!entityTags) fail('invalid-dxf', 'The DXF file has no ENTITIES section. Export a model-space outline as ASCII DXF.')
  const entities = readEntities(entityTags), contours: Contour[] = []
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i]
    if (entity.type === 'LWPOLYLINE') contours.push(readLightweight(entity))
    else if (entity.type === 'POLYLINE') {
      checkPlanar(entity, true)
      const flags = integer(entity.tags, 70, 0)
      checkClosedFlags(flags, entity.type)
      if (entity.tags.some(tag => [71,72,73,74,75].includes(tag.code) && numeric(tag) !== 0)) fail('unsupported-entity', 'Mesh and fitted-surface POLYLINE data is not supported. Export one straight 2D polyline.')
      // Group 66 is obsolete in DXF; Autodesk specifies that readers ignore it.
      rejectWidth(entity.tags)
      const points: Point[] = []
      let ended = false
      while (++i < entities.length) {
        const vertex = entities[i]
        if (vertex.type === 'SEQEND') { checkSpace(vertex.tags); ended = true; break }
        if (vertex.type !== 'VERTEX') fail('invalid-dxf', 'A POLYLINE vertex sequence is incomplete. Export a closed 2D polyline without fitted curves.')
        checkPlanar(vertex)
        if (integer(vertex.tags, 70, 0) !== 0) fail('unsupported-entity', 'Fitted, mesh and 3D POLYLINE vertices are not supported. Export a straight 2D polyline.')
        rejectWidth(vertex.tags); rejectBulges(vertex.tags)
        points.push({ x: requiredNumber(vertex.tags, 10), y: requiredNumber(vertex.tags, 20) })
        if (points.length > LIMITS.vertices) fail('limit-exceeded', `An outline may contain at most ${LIMITS.vertices} vertices. Simplify it in CAD before importing.`)
      }
      if (!ended) fail('invalid-dxf', 'The POLYLINE has no SEQEND marker. The DXF file may be incomplete.')
      contours.push({ entity: 'POLYLINE', layer: layerOf(entity), points })
    } else fail('unsupported-entity', `DXF entity ${entity.type} is not supported for footprints. Export only one closed, straight 2D polyline; remove unrelated lines, text, arcs, blocks and dimensions.`)
    if (contours.length > 1) fail('ambiguous-contours', 'The DXF contains multiple closed contours. Export only the required outer footprint on its own; holes and multiple parts cannot be imported as one machine.')
  }
  if (contours.length !== 1) fail('invalid-outline', 'No closed polyline footprint was found. Close the outline in CAD and export it as ASCII DXF.')
  const contour = contours[0], source = contour.points.slice()
  if (source.length > 1 && source[0].x === source.at(-1)!.x && source[0].y === source.at(-1)!.y) source.pop()
  if (source.length < 3) fail('invalid-outline', 'The footprint needs at least three different corners.')
  const converted = source.map(p => ({ x: p.x * factor, y: p.y * factor }))
  if (converted.some(p => ![p.x,p.y].every(Number.isFinite) || Math.abs(p.x) > LIMITS.absoluteMm || Math.abs(p.y) > LIMITS.absoluteMm)) fail('limit-exceeded', 'DXF coordinates are too large to retain millimetre precision. Move the outline closer to the CAD origin.')
  const minX = Math.min(...converted.map(p => p.x)), minY = Math.min(...converted.map(p => p.y))
  const normalized = converted.map(p => ({ x: p.x - minX, y: p.y - minY }))
  const extentX = Math.max(...normalized.map(p => p.x)), extentY = Math.max(...normalized.map(p => p.y))
  if (extentX > LIMITS.extentMm || extentY > LIMITS.extentMm) fail('limit-exceeded', 'The footprint exceeds 10,000 m. Check the source units before importing.')
  const points = normalized.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }))
  if (!isSimplePolygon(points) || Math.sign(signedArea(points)) !== Math.sign(signedArea(normalized))) fail('invalid-outline', 'The outline crosses or retraces itself, or contains details smaller than whole millimetres. Simplify it in CAD before importing.')
  const length = Math.max(...points.map(p => p.x)), width = Math.max(...points.map(p => p.y))
  if (length <= 0 || width <= 0) fail('invalid-outline', 'The footprint must have a positive length and width after conversion to millimetres.')
  return { length, width, points, unit, unitSource, sourceEntity: contour.entity, sourceLayer: contour.layer, maxRoundingErrorMm: Math.max(...points.map((p,i) => Math.hypot(p.x - normalized[i].x,p.y - normalized[i].y))) }
}

function readTags(text: string): Tag[] {
  if (typeof text !== 'string' || text.length > LIMITS.characters) fail('limit-exceeded', 'DXF files must be smaller than 8 MB.')
  if (text.includes('\0') || /^AutoCAD Binary DXF/i.test(text)) fail('invalid-dxf', 'Binary DXF is not supported. Export the drawing as ASCII DXF.')
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  while (lines.length && lines.at(-1)!.trim() === '') lines.pop()
  if (lines.length % 2) fail('invalid-dxf', 'The DXF ends inside a group-code pair. Export the complete file again.')
  if (lines.length / 2 > LIMITS.pairs) fail('limit-exceeded', 'This DXF contains too many records. Export only the required footprint.')
  const tags: Tag[] = []
  for (let i = 0; i < lines.length; i += 2) {
    const codeText = lines[i].trim(), value = lines[i + 1].trim()
    if (lines[i].length > LIMITS.lineLength || lines[i + 1].length > LIMITS.lineLength) fail('limit-exceeded', `DXF line ${i + 1} is too long.`)
    if (!/^\d+$/.test(codeText)) fail('invalid-dxf', `Invalid DXF group code at line ${i + 1}.`)
    const code = Number(codeText)
    if (code > 1071) fail('invalid-dxf', `Unsupported DXF group code at line ${i + 1}.`)
    if (code !== 999) tags.push({ code, value, line: i + 1 })
  }
  return tags
}
function readSections(tags: Tag[]): Map<string, Tag[]> {
  const sections = new Map<string, Tag[]>()
  let section: Tag[] | null = null, ended = false
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]
    if (ended) fail('invalid-dxf', 'The DXF has records after its EOF marker.')
    if (tag.code === 0 && tag.value === 'SECTION') {
      if (section || tags[i + 1]?.code !== 2) fail('invalid-dxf', 'The DXF contains a malformed SECTION header.')
      const name = tags[++i].value
      if (!name || sections.has(name)) fail('invalid-dxf', 'The DXF contains a missing or repeated section name.')
      section = []; sections.set(name, section)
    } else if (tag.code === 0 && tag.value === 'ENDSEC') {
      if (!section) fail('invalid-dxf', 'The DXF contains ENDSEC outside a section.')
      section = null
    } else if (tag.code === 0 && tag.value === 'EOF') {
      if (section) fail('invalid-dxf', 'The DXF ended before its section was closed.')
      ended = true
    } else if (section) section.push(tag)
    else fail('invalid-dxf', 'The DXF contains records outside a section.')
  }
  if (!ended || section) fail('invalid-dxf', 'The DXF file is incomplete: ENDSEC or EOF is missing.')
  return sections
}
function readUnits(header: Tag[], override?: DxfUnit): { unit: DxfUnit; unitSource: 'header' | 'override'; factor: number } {
  if (override !== undefined) {
    const selected = DXF_UNITS.find(unit => unit.value === override)
    if (!selected) fail('units-required', 'Choose source units: mm, cm, m, in or ft.')
    return { unit: selected.value, unitSource: 'override', factor: selected.millimetres }
  }
  const locations = header.flatMap((tag,i) => tag.code === 9 && tag.value === '$INSUNITS' ? [i] : [])
  if (locations.length > 1) fail('invalid-dxf', 'The DXF defines INSUNITS more than once. Confirm source units explicitly or repair the header.')
  const tag = locations.length ? header[locations[0] + 1] : undefined
  if (tag && (tag.code !== 70 || !/^\d+$/.test(tag.value))) fail('invalid-dxf', 'The DXF INSUNITS header is malformed. Confirm source units explicitly or repair the header.')
  const code = tag ? Number(tag.value) : 0
  const known: Record<number, DxfUnit> = { 1:'in',2:'ft',4:'mm',5:'cm',6:'m' }
  const unit = known[code]
  if (!unit) fail('units-required', 'The DXF is unitless or uses unsupported INSUNITS. Choose source units explicitly: mm, cm, m, in or ft. No size has been assumed.')
  return { unit, unitSource: 'header', factor: DXF_UNITS.find(entry => entry.value === unit)!.millimetres }
}
function readEntities(tags: Tag[], maxEntities = LIMITS.entities): Entity[] {
  const entities: Entity[] = []
  for (const tag of tags) {
    if (tag.code === 0) {
      if (!tag.value || !/^[A-Z0-9_]+$/.test(tag.value)) fail('invalid-dxf', `Invalid DXF entity name at line ${tag.line}.`)
      if (entities.length >= maxEntities) fail('limit-exceeded', `This DXF may contain at most ${maxEntities.toLocaleString()} entities.`)
      entities.push({ type: tag.value, tags: [] })
    } else {
      if (!entities.length) fail('invalid-dxf', 'The ENTITIES section starts without an entity name.')
      entities.at(-1)!.tags.push(tag)
    }
  }
  return entities
}
function readLightweight(entity: Entity): Contour {
  checkPlanar(entity)
  checkClosedFlags(integer(entity.tags,70,0),entity.type)
  rejectWidth(entity.tags); rejectBulges(entity.tags)
  const expected = integer(entity.tags,90)
  if (expected < 3 || expected > LIMITS.vertices) fail('limit-exceeded', `A closed footprint needs 3 to ${LIMITS.vertices} vertices.`)
  const points: Point[] = []
  let pendingX: number | undefined
  for (const tag of entity.tags) {
    if (tag.code === 10) {
      if (pendingX !== undefined) fail('invalid-dxf', 'An LWPOLYLINE vertex is missing its Y coordinate.')
      pendingX = numeric(tag)
    } else if (tag.code === 20) {
      if (pendingX === undefined) fail('invalid-dxf', 'An LWPOLYLINE vertex is missing its X coordinate.')
      points.push({ x: pendingX, y: numeric(tag) }); pendingX = undefined
      if (points.length > LIMITS.vertices) fail('limit-exceeded', `An outline may contain at most ${LIMITS.vertices} vertices.`)
    }
  }
  if (pendingX !== undefined || points.length !== expected) fail('invalid-dxf', 'The LWPOLYLINE vertex count or coordinate pairs do not match.')
  return { entity:'LWPOLYLINE',layer:layerOf(entity),points }
}
function numeric(tag: Tag): number {
  if (!numericPattern.test(tag.value)) fail('invalid-dxf', `Invalid numeric value in DXF at line ${tag.line + 1}.`)
  const value = Number(tag.value)
  if (!Number.isFinite(value)) fail('invalid-dxf', `Non-finite coordinate in DXF at line ${tag.line + 1}.`)
  return value
}
function optionalNumber(tags: Tag[], code: number, fallback = 0): number {
  const matches = tags.filter(tag => tag.code === code)
  if (matches.length > 1) fail('invalid-dxf', `DXF group ${code} is repeated where a single value is required.`)
  return matches.length ? numeric(matches[0]) : fallback
}
function requiredNumber(tags: Tag[], code: number): number {
  if (!tags.some(tag => tag.code === code)) fail('invalid-dxf', `A DXF vertex is missing coordinate group ${code}.`)
  return optionalNumber(tags,code)
}
function integer(tags: Tag[], code: number, fallback?: number): number {
  if (fallback === undefined && !tags.some(tag => tag.code === code)) fail('invalid-dxf', `The DXF is missing required group ${code}.`)
  const value = optionalNumber(tags,code,fallback ?? 0)
  if (!Number.isSafeInteger(value) || value < 0) fail('invalid-dxf', `DXF group ${code} must be a non-negative integer.`)
  return value
}
function checkSpace(tags: Tag[]): void {
  if (integer(tags,67,0) !== 0 || tags.some(tag => tag.code === 410 && tag.value.toLowerCase() !== 'model')) fail('unsupported-entity', 'Paper-space geometry cannot be imported as a machine footprint. Export the model-space outline only.')
}
function checkPlanar(entity: Entity, polylineHeader = false): void {
  checkSpace(entity.tags)
  for (const code of [30,38,39]) if (optionalNumber(entity.tags,code,0) !== 0) fail('unsupported-entity', 'Elevated, thick or 3D geometry is not supported. Export a flat outline at Z = 0.')
  if (optionalNumber(entity.tags,210,0) !== 0 || optionalNumber(entity.tags,220,0) !== 0 || optionalNumber(entity.tags,230,1) !== 1) fail('unsupported-entity', 'A rotated extrusion plane is not supported. Export a flat XY outline with the standard +Z normal.')
  if (polylineHeader && (optionalNumber(entity.tags,10,0) !== 0 || optionalNumber(entity.tags,20,0) !== 0)) fail('unsupported-entity', 'A POLYLINE header with an offset origin is not supported. Export a standard 2D polyline.')
}
function checkClosedFlags(flags: number, entity: string): void {
  if (!(flags & 1)) fail('invalid-outline', `The ${entity} is open. Close it in CAD before importing.`)
  // Exact allowed values avoid JavaScript's 32-bit bitwise truncation accepting
  // a malicious high flag such as 2^32 + 1 as an ordinary closed polyline.
  if (flags !== 1 && flags !== 129) fail('unsupported-entity', 'Curved, fitted, mesh and 3D polylines are not supported. Export one straight closed 2D polyline.')
}
function rejectWidth(tags: Tag[]): void {
  if (tags.some(tag => [40,41,43].includes(tag.code) && numeric(tag) !== 0)) fail('unsupported-entity', 'Wide polylines are not supported because their stroke is not the true footprint. Export a zero-width outline.')
}
function rejectBulges(tags: Tag[]): void {
  if (tags.some(tag => tag.code === 42 && numeric(tag) !== 0)) fail('unsupported-entity', 'Arc segments are not supported. Export a closed outline containing straight segments only.')
}
function layerOf(entity: Entity): string {
  const tags = entity.tags.filter(tag => tag.code === 8)
  if (tags.length > 1) fail('invalid-dxf', 'A DXF entity declares more than one layer.')
  return tags[0]?.value || '0'
}

/** Shared bounded ASCII reader. Floor import applies its own supported-entity policy. */
export const dxfReader = { readTags, readSections, readUnits, readEntities, checkPlanar, checkSpace, integer, numeric, requiredNumber, optionalNumber, rejectWidth, rejectBulges, layerOf }
