import type { Floor, Item, ObjectType, Point } from './model'
import { itemFootprint, itemOutline, itemWithinFloor, polygonsOverlap, ringFootprint } from './geometry'
import { footprintsOverlap, type Footprint } from './footprint'
export type Issue = { id: string; kind: 'overlap' | 'outside' | 'clearance'; items: string[]; message: string }
type Bounds = { minX: number; maxX: number; minY: number; maxY: number }
type Entry = { kind: 'shape' | 'obstacle'; index: number; bounds: Bounds }

function boundsOf(points: Point[]): Bounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
  }
  return { minX, maxX, minY, maxY }
}

/** Conservative broad phase. Inclusive boxes leave contact decisions to exact SAT. */
function candidatePairs(entries: Entry[], visit: (a: Entry, b: Entry) => void): void {
  const sorted = entries.slice().sort((a, b) => a.bounds.minX - b.bounds.minX)
  let active: Entry[] = []
  for (const entry of sorted) {
    active = active.filter(previous => previous.bounds.maxX >= entry.bounds.minX)
    for (const previous of active) {
      if (entry.kind === 'obstacle' && previous.kind === 'obstacle') continue
      if (previous.bounds.maxY < entry.bounds.minY || entry.bounds.maxY < previous.bounds.minY) continue
      visit(previous, entry)
    }
    active.push(entry)
  }
}

export function findIssues(items: Item[], types: ObjectType[], floor: Floor): Issue[] {
  const issues: Issue[] = [], cards = new Map(types.map(t => [t.id, t]))
  const shapes = items.filter(i => i.status !== 'removing' && cards.has(i.typeId)).map(item => {
    const type=cards.get(item.typeId)!
    return { item,type,outline:itemOutline(item,type),space:itemOutline(item,type,true),projected:type.footprint?itemFootprint(item,type):undefined }
  })
  const overlaps=(a:Point[],b:Point[],projectedA?:Footprint,projectedB?:Footprint)=>projectedA||projectedB ? footprintsOverlap(projectedA??ringFootprint(a),projectedB??ringFootprint(b)) : polygonsOverlap(a,b)
  const obstacles: { id: string; name: string; outline: {x:number;y:number}[] }[] = floor.columns.filter(column=>column.width>0&&column.depth>0).map(column=>{
    const angle=column.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
    const points=column.shape==='round'?Array.from({length:24},(_,i)=>({x:column.width/2+Math.cos(i*Math.PI/12)*column.width/2,y:column.depth/2+Math.sin(i*Math.PI/12)*column.depth/2})):[{x:0,y:0},{x:column.width,y:0},{x:column.width,y:column.depth},{x:0,y:column.depth}]
    return {id:column.id,name:'a structural column',outline:points.map(p=>({x:column.x+p.x*c-p.y*s,y:column.y+p.x*s+p.y*c}))}
  })
  for(const wall of floor.walls.filter(w=>w.inner)){
    const a=floor.corners.find(p=>p.id===wall.a),b=floor.corners.find(p=>p.id===wall.b)
    if(!a||!b)continue
    const length=Math.hypot(b.x-a.x,b.y-a.y);if(!length)continue
    const nx=-(b.y-a.y)/length*wall.thickness/2,ny=(b.x-a.x)/length*wall.thickness/2
    obstacles.push({id:wall.id,name:'an internal wall',outline:[{x:a.x+nx,y:a.y+ny},{x:b.x+nx,y:b.y+ny},{x:b.x-nx,y:b.y-ny},{x:a.x-nx,y:a.y-ny}]})
  }
  const nearbyShapes = shapes.map(() => [] as number[])
  const nearbyObstacles = shapes.map(() => [] as number[])
  const entries: Entry[] = [
    // Include working space in both boxes: a large clearance on either machine
    // can reach the other's footprint even if the footprint boxes are disjoint.
    ...shapes.map((shape, index): Entry => ({ kind: 'shape', index, bounds: boundsOf([...shape.outline, ...shape.space]) })),
    ...obstacles.map((obstacle, index): Entry => ({ kind: 'obstacle', index, bounds: boundsOf(obstacle.outline) })),
  ]
  candidatePairs(entries, (a, b) => {
    if (a.kind === 'shape' && b.kind === 'shape') {
      const first = Math.min(a.index, b.index), second = Math.max(a.index, b.index)
      nearbyShapes[first].push(second)
    } else {
      const shape = a.kind === 'shape' ? a : b, obstacle = a.kind === 'obstacle' ? a : b
      nearbyObstacles[shape.index].push(obstacle.index)
    }
  })
  // Retain input ordering so the issue list does not jump as the sweep order changes.
  for (let i = 0; i < shapes.length; i++) {
    const a = shapes[i]
    if (!itemWithinFloor(a.item,a.type,floor.corners)) issues.push({ id: `outside-${a.item.id}`, kind: 'outside', items: [a.item.id], message: `${a.item.label} is outside the building.` })
    for (const j of nearbyShapes[i].sort((a, b) => a - b)) {
      const b = shapes[j], overlap = overlaps(a.outline,b.outline,a.projected,b.projected)
      const intrusion=!overlap&&((a.projected&&Object.values(a.type.space).every(v=>v===0) ? false : overlaps(a.space,b.outline,undefined,b.projected)) || (b.projected&&Object.values(b.type.space).every(v=>v===0) ? false : overlaps(b.space,a.outline,undefined,a.projected)))
      if (overlap || intrusion) issues.push({ id: `${a.item.id}-${b.item.id}`, kind: overlap ? 'overlap' : 'clearance', items: [a.item.id, b.item.id], message: overlap ? `${a.item.label} overlaps ${b.item.label}.` : `${a.item.label} and ${b.item.label} share working space.` })
    }
  }
  for (let i = 0; i < shapes.length; i++) for (const j of nearbyObstacles[i].sort((a, b) => a - b)) {
    const shape = shapes[i], obstacle = obstacles[j]
    if (overlaps(shape.outline,obstacle.outline,shape.projected)) issues.push({ id: `${shape.item.id}-${obstacle.id}`, kind: 'overlap', items: [shape.item.id], message: `${shape.item.label} overlaps ${obstacle.name}.` })
  }
  return issues
}
