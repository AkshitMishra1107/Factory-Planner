import type { Floor, Item, ObjectType } from './model'
import { footprintInside, itemOutline, polygonsOverlap } from './geometry'
export type Issue = { id: string; kind: 'overlap' | 'outside' | 'clearance'; items: string[]; message: string }
export function findIssues(items: Item[], types: ObjectType[], floor: Floor): Issue[] {
  const issues: Issue[] = [], cards = new Map(types.map(t => [t.id, t]))
  const shapes = items.filter(i => i.status !== 'removing' && cards.has(i.typeId)).map(item => ({ item, outline: itemOutline(item, cards.get(item.typeId)!), space: itemOutline(item, cards.get(item.typeId)!, true) }))
  for (let i = 0; i < shapes.length; i++) {
    const a = shapes[i]
    if (!footprintInside(a.outline, floor.corners)) issues.push({ id: `outside-${a.item.id}`, kind: 'outside', items: [a.item.id], message: `${a.item.label} is outside the building.` })
    for (let j = i + 1; j < shapes.length; j++) {
      const b = shapes[j], overlap = polygonsOverlap(a.outline, b.outline)
      if (overlap || polygonsOverlap(a.space, b.outline) || polygonsOverlap(b.space, a.outline)) issues.push({ id: `${a.item.id}-${b.item.id}`, kind: overlap ? 'overlap' : 'clearance', items: [a.item.id, b.item.id], message: overlap ? `${a.item.label} overlaps ${b.item.label}.` : `${a.item.label} and ${b.item.label} share working space.` })
    }
  }
  return issues
}
