import type { Footprint } from '../core/footprint'

export function footprintPath(footprint: Footprint): string {
  return footprint.flatMap(polygon=>[polygon.outer,...polygon.holes]).map(ring=>
    `M ${ring.map(point=>`${point.x} ${point.y}`).join(' L ')} Z`,
  ).join(' ')
}
