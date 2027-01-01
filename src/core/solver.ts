import type { Corner, Measurement, Point } from './model'
import { distance, isSimplePolygon, signedArea } from './geometry'

export type SolveResult = {
  corners: Corner[]; ok: boolean; conflicts: string[]; assumed: string[];
  needsDiagonal: boolean; notes: string[]; residuals: Record<string, number>; iterations: number
}
type Constraint = { id: string; kind: 'distance' | 'angle'; a: number; b: number; c?: number; target: number; sigma: number; assumed: boolean }

/** Weighted Levenberg–Marquardt. Gauge: first point at origin, first edge on +X. */
export function solveMeasurements(corners: Corner[], measurements: Measurement[]): SolveResult {
  const fallback = (message: string): SolveResult => ({ corners, ok: false, conflicts: measurements.slice(-1).map(m => m.id), assumed: [], needsDiagonal: false, notes: [message], residuals: {}, iterations: 0 })
  if (!isSimplePolygon(corners)) return fallback('The outline must close without crossing walls.')
  if (new Set(corners.map(c => c.id)).size !== corners.length || new Set(measurements.map(m => m.id)).size !== measurements.length) return fallback('Corner and measurement identifiers must be unique.')
  const index = new Map(corners.map((c, i) => [c.id, i]))
  const constraints: Constraint[] = []
  for (const m of measurements) {
    const a = index.get(m.from), b = index.get(m.to), target = m.parts.reduce((s, p) => s + p, 0)
    if (a === undefined || b === undefined || a === b || !m.parts.length || m.parts.some(p => !Number.isFinite(p) || p < 0) || !Number.isFinite(target) || target <= 0) return fallback('Check the measurement and its corners.')
    constraints.push({ id: m.id, kind: 'distance', a, b, target, sigma: 10, assumed: false })
  }
  const sideLengths = corners.map((_, i) => constraints.find(c => c.kind === 'distance' && ((c.a === i && c.b === (i + 1) % corners.length) || (c.b === i && c.a === (i + 1) % corners.length)))?.target)
  if (sideLengths.every((v): v is number => v !== undefined)) {
    const sum = sideLengths.reduce((a, b) => a + b, 0)
    if (sideLengths.some(v => v * 2 >= sum)) return fallback('These lengths cannot form a closed building. Check the latest value.')
  }
  for (let i = 0; i < corners.length; i++) if (corners[i].square !== 'no') {
    constraints.push({ id: corners[i].id, kind: 'angle', a: (i - 1 + corners.length) % corners.length, b: i, c: (i + 1) % corners.length, target: 0, sigma: corners[i].square === 'yes' ? .0005 : .15, assumed: corners[i].square === 'assumed' })
  }
  const origin = corners[0], theta = Math.atan2(corners[1].y - origin.y, corners[1].x - origin.x)
  const start = corners.map(p => ({ x: (p.x - origin.x) * Math.cos(theta) + (p.y - origin.y) * Math.sin(theta), y: -(p.x - origin.x) * Math.sin(theta) + (p.y - origin.y) * Math.cos(theta) }))
  let x = [start[1].x, ...start.slice(2).flatMap(p => [p.x, p.y])]
  const unpack = (v: number[]): Point[] => [{ x: 0, y: 0 }, { x: v[0], y: 0 }, ...corners.slice(2).map((_, i) => ({ x: v[1 + 2 * i], y: v[2 + 2 * i] }))]
  const rawAt = (pts: Point[], constraint: Constraint): number => {
    const a = pts[constraint.a], b = pts[constraint.b]
    if (constraint.kind === 'distance') return distance(a, b) - constraint.target
    const c = pts[constraint.c!], ab = distance(a, b), cb = distance(c, b)
    return ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / Math.max(1, ab * cb)
  }
  const residual = (v: number[]) => { const pts = unpack(v); return constraints.map(c => rawAt(pts, c) / c.sigma) }
  // Analytic sparse derivatives avoid rebuilding every corner for every variable
  // and every constraint. Each distance touches 4 coordinates, each angle 6.
  const derivatives = (pts: Point[], constraint: Constraint): [number, number][] => {
    const terms: [number,number][] = []
    const add = (index: number, dx: number, dy: number) => {
      if (index === 1) terms.push([0,dx / constraint.sigma])
      else if (index >= 2) { terms.push([1 + (index - 2) * 2,dx / constraint.sigma]); terms.push([2 + (index - 2) * 2,dy / constraint.sigma]) }
    }
    const a = pts[constraint.a], b = pts[constraint.b]
    if (constraint.kind === 'distance') {
      const len = Math.max(1e-12,distance(a,b)), dx = (a.x-b.x)/len, dy = (a.y-b.y)/len
      add(constraint.a,dx,dy); add(constraint.b,-dx,-dy)
    } else {
      const c = pts[constraint.c!], ux = a.x-b.x, uy = a.y-b.y, vx = c.x-b.x, vy = c.y-b.y
      const u2 = Math.max(1e-12,ux*ux+uy*uy), v2 = Math.max(1e-12,vx*vx+vy*vy), uv = Math.sqrt(u2*v2), cosine = (ux*vx+uy*vy)/uv
      const ax = vx/uv-cosine*ux/u2, ay = vy/uv-cosine*uy/u2, cx = ux/uv-cosine*vx/v2, cy = uy/uv-cosine*vy/v2
      add(constraint.a,ax,ay); add(constraint.c!,cx,cy); add(constraint.b,-ax-cx,-ay-cy)
    }
    return terms
  }
  const cost = (r: number[]) => r.reduce((s, v) => s + v * v, 0)
  let r = residual(x), score = cost(r), lambda = .001, iterations = 0
  for (; iterations < 120; iterations++) {
    if (score < 1e-14) break
    const pts = unpack(x), normal = x.map(() => Array<number>(x.length).fill(0)), rhs = Array<number>(x.length).fill(0)
    for (let j = 0; j < constraints.length; j++) {
      const row = derivatives(pts,constraints[j])
      for (const [a,da] of row) {
        rhs[a] -= da * r[j]
        for (const [b,db] of row) normal[a][b] += da * db
      }
    }
    normal.forEach((row, k) => { row[k] += lambda * Math.max(row[k], 1e-6) })
    const step = linearSolve(normal, rhs)
    if (!step) break
    const candidate = x.map((v, k) => v + step[k]), rr = residual(candidate), nextScore = cost(rr)
    if (nextScore < score) {
      const improvement = score - nextScore
      x = candidate; r = rr; score = nextScore; lambda = Math.max(1e-10, lambda / 3)
      if (improvement < 1e-9 || Math.max(...step.map(Math.abs)) < .001) break
    } else lambda *= 10
    if (lambda > 1e12) break
  }
  const points = unpack(x)
  if (!isSimplePolygon(points) || Math.sign(signedArea(points)) !== Math.sign(signedArea(start))) return fallback('These values would fold or cross the building. The last good map is kept.')
  const residuals = Object.fromEntries(constraints.filter(c => c.kind === 'distance').map(c => [c.id, rawAt(points, c)]))
  const conflicts = constraints.filter(c => !c.assumed && (c.kind === 'distance' ? Math.abs(rawAt(points, c)) > 20 : Math.abs(rawAt(points, c)) > .00873)).map(c => c.id)
  const assumed = constraints.filter(c => c.assumed).map(c => c.id)
  const bent = constraints.filter(c => c.assumed && Math.abs(rawAt(points, c)) > Math.sin(.5 * Math.PI / 180))
  const hard = constraints.filter(c => !c.assumed)
  const hardJac = hard.map(c => { const row = Array<number>(x.length).fill(0); for (const [i,value] of derivatives(points,c)) row[i] += value; return row })
  const needsDiagonal = matrixRank(hardJac) < x.length
  const notes = bent.map(c => `Corner ${corners[c.b].id} is no longer square. Measure a diagonal to confirm its position.`)
  if (needsDiagonal) notes.push('Measure a diagonal between non-adjacent corners to replace an assumed angle.')
  const rounded = corners.map((c, i) => ({ ...c, x: Math.round(points[i].x), y: Math.round(points[i].y) }))
  if (!isSimplePolygon(rounded) || rounded[1].x <= 0) return fallback('These values make the building too small or reverse its first wall. The last good map is kept.')
  return { corners: conflicts.length ? corners : rounded, ok: conflicts.length === 0, conflicts, assumed, needsDiagonal, notes, residuals, iterations }
}

function linearSolve(matrix: number[][], vector: number[]): number[] | null {
  const a = matrix.map((row, i) => [...row, vector[i]]), n = vector.length
  for (let i = 0; i < n; i++) {
    let pivot = i
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j
    if (Math.abs(a[pivot][i]) < 1e-16) return null
    ;[a[i], a[pivot]] = [a[pivot], a[i]]
    const value = a[i][i]
    for (let k = i; k <= n; k++) a[i][k] /= value
    for (let j = 0; j < n; j++) if (j !== i) {
      const factor = a[j][i]
      for (let k = i; k <= n; k++) a[j][k] -= factor * a[i][k]
    }
  }
  return a.map(row => row[n])
}
function matrixRank(matrix: number[][]): number {
  if (!matrix.length) return 0
  const a = matrix.map(row => [...row]), cols = a[0].length
  let rank = 0
  for (let col = 0; col < cols && rank < a.length; col++) {
    let pivot = rank
    for (let j = rank + 1; j < a.length; j++) if (Math.abs(a[j][col]) > Math.abs(a[pivot][col])) pivot = j
    if (Math.abs(a[pivot][col]) < 1e-7) continue
    ;[a[rank], a[pivot]] = [a[pivot], a[rank]]
    const divisor = a[rank][col]
    for (let k = col; k < cols; k++) a[rank][k] /= divisor
    for (let j = rank + 1; j < a.length; j++) {
      const factor = a[j][col]
      for (let k = col; k < cols; k++) a[j][k] -= factor * a[rank][k]
    }
    rank++
  }
  return rank
}
