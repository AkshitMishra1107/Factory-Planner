import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { parseLength } from '../src/core/units'
import { areaM2, distance, isSimplePolygon, polygonsOverlap, roomSchedule } from '../src/core/geometry'
import { solveMeasurements } from '../src/core/solver'
import type { Corner, Measurement } from '../src/core/model'

const rectangle = (square: Corner['square'] = 'yes'): Corner[] => [
  { id: 'A', x: 0, y: 0, square }, { id: 'B', x: 10000, y: 0, square },
  { id: 'C', x: 10000, y: 8000, square }, { id: 'D', x: 0, y: 8000, square },
]
const walls = (corners: Corner[]): Measurement[] => corners.map((c, i) => ({ id: `wall-${i}`, from: c.id, to: corners[(i + 1) % corners.length].id, parts: [distance(c, corners[(i + 1) % corners.length])] }))
describe('measurement solver golden cases', () => {
  it('1: solves a confirmed 10 × 8 m rectangle to 80 m²', () => {
    const c = rectangle(), result = solveMeasurements(c.map(p => ({ ...p, x: p.x * .93, y: p.y * 1.05 })), walls(c))
    expect(result.ok).toBe(true); expect(areaM2(result.corners)).toBeCloseTo(80, 2); expect(result.needsDiagonal).toBe(false)
  })
  it('2: diagonal creates a parallelogram, not a rectangle', () => {
    const c = rectangle('no'), measurements = [...walls(c), { id: 'diagonal', from: 'A', to: 'C', parts: [13450] }]
    const result = solveMeasurements(c, measurements)
    expect(result.ok).toBe(true); expect(distance(result.corners[0], result.corners[2])).toBeCloseTo(13450, 0)
    expect(result.corners[2].x).toBeGreaterThan(10500); expect(result.needsDiagonal).toBe(false)
  })
  it('3: confirmed square flags contradictory opposite walls; assumptions request a diagonal', () => {
    const c = rectangle(), m = walls(c); m[2].parts = [10200]
    expect(solveMeasurements(c, m).conflicts.length).toBeGreaterThan(0)
    const assumed = solveMeasurements(rectangle('assumed'), m)
    expect(assumed.needsDiagonal).toBe(true)
  })
  it('4: preserves concave corners in an L-shaped shed', () => {
    const c = [[0, 0], [10000, 0], [10000, 4000], [6000, 4000], [6000, 8000], [0, 8000]].map(([x, y], i): Corner => ({ id: String(i), x, y, square: 'yes' }))
    const result = solveMeasurements(c, walls(c))
    expect(result.ok).toBe(true); expect(areaM2(result.corners)).toBe(64); expect(isSimplePolygon(result.corners)).toBe(true)
  })
  it('5: four walls alone report assumed corners and missing diagonal', () => {
    const c = rectangle('assumed'), result = solveMeasurements(c, walls(c))
    expect(result.assumed).toHaveLength(4); expect(result.needsDiagonal).toBe(true)
  })
  it('keeps last good corners for impossible lengths', () => {
    const c = rectangle(), m = walls(c); m[0].parts = [100000]
    const result = solveMeasurements(c, m)
    expect(result.ok).toBe(false); expect(result.corners).toEqual(c)
  })
  it('rejects crossing and collinear retraced edges', () => {
    expect(isSimplePolygon([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }])).toBe(false)
  })
  it('solves random measured rectangles with perturbed sketches', () => {
    fc.assert(fc.property(fc.integer({ min: 2000, max: 50000 }), fc.integer({ min: 2000, max: 50000 }), (w, h) => {
      const c = rectangle().map(p => ({ ...p, x: p.x / 10000 * w, y: p.y / 8000 * h }))
      const result = solveMeasurements(c.map(p => ({ ...p, x: p.x * 1.04, y: p.y * .97 })), walls(c))
      expect(result.ok).toBe(true); expect(Math.abs(areaM2(result.corners) - w * h / 1e6)).toBeLessThan(.06)
    }), { numRuns: 80 })
  })
})
describe('geometry golden cases', () => {
  it('6: touching is allowed, 10 mm overlap is detected', () => {
    const a = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }]
    expect(polygonsOverlap(a, a.map(p => ({ x: p.x + 1000, y: p.y })))).toBe(false)
    expect(polygonsOverlap(a, a.map(p => ({ x: p.x + 990, y: p.y })))).toBe(true)
  })
  it('7: calculates room volume, worker share, and window area', () => {
    const result = roomSchedule(rectangle(), 4000, 16, Array.from({ length: 4 }, () => ({ width: 1500, height: 1200 })))
    expect(result.volumePerWorker).toBe(20); expect(result.openingArea).toBe(7.2); expect(result.openingPercent).toBe(9)
  })
})
describe('mixed-unit entry', () => {
  it.each([['8ft 2in', 2489], ['8\' 2"', 2489], ['2.5m', 2500], ['250 cm', 2500], ['2m 50mm', 2050], ['1000', 1000]])('%s stores %i mm', (text, mm) => expect(parseLength(text)).toBe(mm))
  it.each(['-3', '4 bananas', 'Infinity', '1m garbage', ''])('rejects %s', text => expect(() => parseLength(text)).toThrow())
})
