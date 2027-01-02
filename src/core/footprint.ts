import clipping, { type MultiPolygon } from 'polygon-clipping'
import type { Point } from './model'

/** Millimetres. Outer rings are counterclockwise; hole rings are clockwise. */
export type Footprint = { outer: Point[]; holes: Point[][] }[]
export const FOOTPRINT_AREA_EPSILON_MM2 = 1e-7
const MAX_POINTS = 5000, MAX_REGIONS = 128, MAX_RINGS = 256
const EPS = FOOTPRINT_AREA_EPSILON_MM2
function signed(ring: Point[]): number {
  // Translate before summation to reduce cancellation for large world coordinates.
  const origin = ring[0]
  return ring.reduce((sum,p,i) => {const q=ring[(i+1)%ring.length];return sum+(p.x-origin.x)*(q.y-origin.y)-(q.x-origin.x)*(p.y-origin.y)},0)/2
}
function ringArea(ring: Point[]): number { return Math.abs(signed(ring)) }
function closed(ring: Point[]): [number,number][] { return [...ring,ring[0]].map(p=>[p.x,p.y]) }
function toClip(footprint: Footprint): MultiPolygon { return footprint.map(region=>[closed(region.outer),...region.holes.map(closed)]) }
function clipArea(polygons: MultiPolygon): number {
  return polygons.reduce((sum,poly)=>sum+poly.reduce((area,ring,i)=>area+(i===0?1:-1)*Math.abs(ring.reduce((a,p,j)=>{const q=ring[(j+1)%ring.length],origin=ring[0];return a+(p[0]-origin[0])*(q[1]-origin[1])-(q[0]-origin[0])*(p[1]-origin[1])},0)/2),0),0)
}
function fromClip(polygons: MultiPolygon): Footprint {
  return polygons.map(poly=>{
    const rings=poly.map((ring,i)=>{
      const points=ring.map(([x,y])=>({x,y}))
      if(points.length>1&&points[0].x===points.at(-1)!.x&&points[0].y===points.at(-1)!.y)points.pop()
      if((signed(points)>0)!==(i===0))points.reverse()
      return points
    })
    return {outer:rings[0],holes:rings.slice(1)}
  })
}
export function footprintAreaMm2(footprint: Footprint): number { return footprint.reduce((sum,region)=>sum+ringArea(region.outer)-region.holes.reduce((s,hole)=>s+ringArea(hole),0),0) }
export function footprintAreaM2(footprint: Footprint): number { return footprintAreaMm2(footprint)/1e6 }

/** Throws instead of repairing invalid rings or replacing missing geometry. */
export function validateFootprint(value: unknown): asserts value is Footprint {
  const fail=()=>{throw new Error('The footprint must contain valid closed regions with non-overlapping holes and positive area. Simplify or re-export the CAD outline.')}
  if(!Array.isArray(value)||!value.length||value.length>MAX_REGIONS)fail()
  const footprint=value as Footprint
  let count=0,rings=0
  for(const region of footprint){
    if(!region||!Array.isArray(region.outer)||!Array.isArray(region.holes))fail()
    for(const ring of [region.outer,...region.holes]){
      if(!Array.isArray(ring)||ring.length<3)fail()
      count+=ring.length;rings++
      if(count>MAX_POINTS||rings>MAX_RINGS)throw new Error('The footprint is too complex. Simplify it to at most 5,000 points and 128 disconnected regions.')
      if(ring.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>1e9||Math.abs(p.y)>1e9)||ringArea(ring)<=EPS)fail()
      if(!simpleRing(ring))fail()
    }
    if(ringArea(region.outer)-region.holes.reduce((sum,hole)=>sum+ringArea(hole),0)<=EPS)fail()
    for(let i=0;i<region.holes.length;i++){
      const hole=region.holes[i]
      if(clipArea(clipping.difference([closed(hole)],[closed(region.outer)]))>EPS)fail()
      for(let j=0;j<i;j++)if(clipArea(clipping.intersection([closed(hole)],[closed(region.holes[j])]))>EPS)fail()
    }
  }
  for(let i=0;i<footprint.length;i++)for(let j=0;j<i;j++)if(clipArea(clipping.intersection(toClip([footprint[i]]),toClip([footprint[j]])))>EPS)fail()
  if(footprintAreaMm2(footprint)<=EPS)fail()
}
function simpleRing(ring: Point[]): boolean {
  const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
  const on=(p:Point,a:Point,b:Point)=>Math.abs(cross(a,b,p))<1e-9&&p.x>=Math.min(a.x,b.x)-1e-9&&p.x<=Math.max(a.x,b.x)+1e-9&&p.y>=Math.min(a.y,b.y)-1e-9&&p.y<=Math.max(a.y,b.y)+1e-9
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],previous=ring[(i-1+ring.length)%ring.length]
    if(a.x===b.x&&a.y===b.y)return false
    if(Math.abs(cross(previous,a,b))<1e-9&&(previous.x-a.x)*(b.x-a.x)+(previous.y-a.y)*(b.y-a.y)>0)return false
    for(let j=i+2;j<ring.length;j++){
      if(i===0&&j===ring.length-1)continue
      const c=ring[j],d=ring[(j+1)%ring.length]
      if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||on(c,a,b)||on(d,a,b)||on(a,c,d)||on(b,c,d))return false
    }
  }
  return true
}
export function footprintsOverlap(a: Footprint,b: Footprint): boolean { return clipArea(clipping.intersection(toClip(a),toClip(b)))>EPS }
/** Boundary contact is permitted; positive area outside the building is not. */
export function footprintWithin(a: Footprint,b: Footprint): boolean { return clipArea(clipping.difference(toClip(a),toClip(b)))<=EPS }
export function transformFootprint(footprint: Footprint, options: {x?:number;y?:number;angle?:number;scaleX?:number;scaleY?:number} = {}): Footprint {
  const {x=0,y=0,angle=0,scaleX=1,scaleY=1}=options
  if(![x,y,angle,scaleX,scaleY].every(Number.isFinite)||scaleX<=0||scaleY<=0)throw new Error('Footprint transforms require finite coordinates and positive scales.')
  const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians)
  const ring=(points:Point[])=>points.map(p=>({x:x+p.x*scaleX*c-p.y*scaleY*s,y:y+p.x*scaleX*s+p.y*scaleY*c}))
  return footprint.map(region=>({outer:ring(region.outer),holes:region.holes.map(ring)}))
}

/** Union of actual projected triangle faces; vertical faces contribute no area. */
export function projectMeshFootprint(mesh: {vertices:number[];indices:number[]}): Footprint {
  if(!mesh||!Array.isArray(mesh.vertices)||!Array.isArray(mesh.indices)||mesh.vertices.length%3||mesh.indices.length%3||mesh.vertices.length<9||mesh.vertices.length>45000||mesh.indices.length<3||mesh.indices.length>90000)throw new Error('The CAD mesh is missing triangles or exceeds the 15,000 vertex / 30,000 triangle projection limit.')
  if(mesh.vertices.some(v=>!Number.isFinite(v)||Math.abs(v)>10_000_000))throw new Error('The CAD mesh contains invalid or out-of-range millimetre coordinates.')
  const vertexCount=mesh.vertices.length/3
  if(mesh.indices.some(i=>!Number.isInteger(i)||i<0||i>=vertexCount))throw new Error('The CAD mesh contains invalid triangle indices.')
  try { return unionProjectedFaces(mesh,0) }
  catch(error){
    if(error instanceof Error&&/too complex|exceeds 5,000|no positive-area/.test(error.message))throw error
    // Adjacent faces can differ in the last digits after tessellation. Retry
    // on a sub-millimetre grid rather than replacing the shape with its extents.
    for(const grid of [1000,100])try{return unionProjectedFaces(mesh,grid)}catch{ /* Try the next precision. */ }
    throw new Error(`The actual CAD footprint could not be projected: ${error instanceof Error?error.message:'polygon union failed'}. Simplify or re-export the CAD model.`)
  }
}

function unionProjectedFaces(mesh:{vertices:number[];indices:number[]},grid:number):Footprint {
  let polygons: MultiPolygon[]=[]
  const seen=new Set<string>()
  const coordinate=(value:number)=>grid?Math.round(value*grid):value
  for(let i=0;i<mesh.indices.length;i+=3){
    const points=mesh.indices.slice(i,i+3).map(index=>({x:coordinate(mesh.vertices[index*3]),y:coordinate(mesh.vertices[index*3+2])}))
    if(ringArea(points)<=EPS)continue
    const key=points.map(p=>`${p.x},${p.y}`).sort().join(';')
    if(seen.has(key))continue
    seen.add(key);polygons.push([[closed(points)]])
  }
  if(!polygons.length)throw new Error('The model has no positive-area top projection. Reorient it in CAD; no rectangle has been substituted.')
  // Balanced, bounded batches avoid a 30,000-argument call and reduce repeated
  // clipping against an ever-growing accumulator. Workers enforce the time limit.
  while(polygons.length>1){
    const next:MultiPolygon[]=[]
    for(let i=0;i<polygons.length;i+=32){
      const batch=polygons.slice(i,i+32),first=batch.shift()!
      const merged=clipping.union(first,...batch)
      if(merged.reduce((sum,p)=>sum+p.reduce((s,r)=>s+r.length,0),0)>20000)throw new Error('The projected outline is too complex. Simplify the CAD model before importing.')
      next.push(merged)
    }
    polygons=next
  }
  const raw=fromClip(polygons[0])
  const result=grid?transformFootprint(raw,{scaleX:1/grid,scaleY:1/grid}):raw
  validateFootprint(result)
  return result
}
