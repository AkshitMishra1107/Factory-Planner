import type { Item, ObjectType, Point } from './model'
import { footprintAreaM2, footprintWithin, transformFootprint, type Footprint } from './footprint'
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)
export function signedArea(points: Point[]): number {
  return points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y }, 0) / 2
}
export const areaM2 = (points: Point[]): number => Math.abs(signedArea(points)) / 1e6
export const machineAreaM2 = (type: ObjectType): number => type.footprint ? footprintAreaM2(type.footprint) : type.outline ? areaM2(type.outline) : type.length * type.width / 1e6
const cross = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0
}
export function isSimplePolygon(points: Point[]): boolean {
  if (points.length < 3 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)) || Math.abs(signedArea(points)) < 1) return false
  for (let i = 0; i < points.length; i++) {
    if (distance(points[i], points[(i + 1) % points.length]) < 1) return false
    const previous = points[(i - 1 + points.length) % points.length], current = points[i], next = points[(i + 1) % points.length]
    // Collinear continuation is fine; doubling back along an adjacent wall is not.
    if (Math.abs(cross(previous, current, next)) < .01 && (previous.x - current.x) * (next.x - current.x) + (previous.y - current.y) * (next.y - current.y) > 0) return false
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue
      if (segmentsIntersect(points[i], points[(i + 1) % points.length], points[j], points[(j + 1) % points.length])) return false
    }
  }
  return true
}
function onSegment(p: Point, a: Point, b: Point): boolean {
  return Math.abs(cross(a, b, p)) < 0.01 && p.x >= Math.min(a.x, b.x) - .01 && p.x <= Math.max(a.x, b.x) + .01 && p.y >= Math.min(a.y, b.y) - .01 && p.y <= Math.max(a.y, b.y) + .01
}
function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  return segmentsCross(a, b, c, d) || onSegment(a, c, d) || onSegment(b, c, d) || onSegment(c, a, b) || onSegment(d, a, b)
}
export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if (onSegment(p, a, b)) return true
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
export function itemOutline(item: Item, type: ObjectType, space = false): Point[] {
  const left = space ? type.space.left : 0, right = space ? type.space.right : 0
  const back = space ? type.space.back : 0, front = space ? type.space.front : 0
  const angle = item.angle * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle)
  const local = !space && type.outline?.length ? type.outline : [{ x: -left, y: -back }, { x: type.length + right, y: -back }, { x: type.length + right, y: type.width + front }, { x: -left, y: type.width + front }]
  return local
    .map(p => ({ x: item.x + p.x * c - p.y * s, y: item.y + p.x * s + p.y * c }))
}
export const ringFootprint = (outer: Point[]): Footprint => [{ outer, holes: [] }]
export function itemFootprint(item: Item, type: ObjectType): Footprint {
  return type.footprint ? transformFootprint(type.footprint, item) : ringFootprint(itemOutline(item, type))
}
export function itemWithinFloor(item: Item, type: ObjectType, boundary: Point[]): boolean {
  return type.footprint ? footprintWithin(itemFootprint(item, type), ringFootprint(boundary)) : footprintInside(itemOutline(item, type), boundary)
}
export function polygonsOverlap(a: Point[], b: Point[]): boolean {
  const first = convexPieces(a), second = convexPieces(b)
  return first.some(piece => second.some(other => convexOverlap(piece, other)))
}
const piecesCache = new WeakMap<Point[], Point[][]>()
function convexPieces(points: Point[]): Point[][] {
  const cached = piecesCache.get(points)
  if (cached) return cached
  const turn = Math.sign(signedArea(points))
  if (points.every((p, i) => turn * cross(points[(i + points.length - 1) % points.length], p, points[(i + 1) % points.length]) >= -1e-7)) {
    const pieces = [points]
    piecesCache.set(points, pieces)
    return pieces
  }
  const remaining = [...points], triangles: Point[][] = []
  while (remaining.length > 3) {
    let clipped = false
    for (let i = 0; i < remaining.length; i++) {
      const previous = remaining[(i + remaining.length - 1) % remaining.length], vertex = remaining[i], next = remaining[(i + 1) % remaining.length]
      const angle = turn * cross(previous, vertex, next)
      if (Math.abs(angle) < 1e-7) { remaining.splice(i, 1); clipped = true; break }
      if (angle < 0) continue
      const containsVertex = remaining.some(p => p !== previous && p !== vertex && p !== next && turn * cross(previous, vertex, p) >= -1e-7 && turn * cross(vertex, next, p) >= -1e-7 && turn * cross(next, previous, p) >= -1e-7)
      if (containsVertex) continue
      triangles.push([previous, vertex, next]); remaining.splice(i, 1); clipped = true; break
    }
    if (!clipped) throw new Error('A machine outline could not be triangulated.')
  }
  if (Math.abs(signedArea(remaining)) > 1e-7) triangles.push(remaining)
  piecesCache.set(points, triangles)
  return triangles
}
/** Edge contact is not overlap. */
function convexOverlap(a: Point[], b: Point[]): boolean {
  for (const polygon of [a, b]) for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], axis = { x: -(q.y - p.y), y: q.x - p.x }
    const pa = a.map(v => v.x * axis.x + v.y * axis.y), pb = b.map(v => v.x * axis.x + v.y * axis.y)
    if (Math.max(...pa) <= Math.min(...pb) + .001 || Math.max(...pb) <= Math.min(...pa) + .001) return false
  }
  return true
}
export function footprintInside(outline: Point[], boundary: Point[]): boolean {
  if (!outline.length || boundary.length < 3 || !outline.every(p => pointInPolygon(p, boundary))) return false
  // Corner containment alone misses footprints crossing the notch of a concave shed.
  for (let i = 0; i < outline.length; i++) for (let j = 0; j < boundary.length; j++) {
    if (segmentsCross(outline[i], outline[(i + 1) % outline.length], boundary[j], boundary[(j + 1) % boundary.length])) return false
  }
  // A footprint edge can pass exactly through two concave corners without a strict
  // crossing. Split it at boundary vertices and test every intervening interval.
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], dx = b.x - a.x, dy = b.y - a.y, lengthSquared = dx * dx + dy * dy
    if (!lengthSquared) continue
    const cuts = [0, 1, ...boundary.filter(p => onSegment(p, a, b)).map(p => ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)].sort((x, y) => x - y)
    for (let j = 1; j < cuts.length; j++) {
      const t = (cuts[j - 1] + cuts[j]) / 2
      if (!pointInPolygon({ x: a.x + dx * t, y: a.y + dy * t }, boundary)) return false
    }
  }
  return true
}
export function roomSchedule(outline: Point[], height: number, workers: number, openings: { width: number; height: number }[]) {
  const area = areaM2(outline), volume = area * height / 1000
  const openingArea = openings.reduce((sum, o) => sum + o.width * o.height / 1e6, 0)
  return { area, volume, volumePerWorker: workers > 0 ? volume / workers : null, openingArea, openingPercent: area ? openingArea / area * 100 : 0 }
}
