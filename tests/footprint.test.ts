import { describe,expect,it } from 'vitest'
import { footprintAreaMm2,footprintsOverlap,footprintWithin,projectMeshFootprint,transformFootprint,validateFootprint,type Footprint } from '../src/core/footprint'
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
function meshOfRects(rectangles:number[][]){
  const vertices:number[]=[],indices:number[]=[]
  for(const [x,z,w,d] of rectangles){const n=vertices.length/3;vertices.push(x,0,z,x+w,0,z,x+w,0,z+d,x,0,z+d);indices.push(n,n+1,n+2,n,n+2,n+3)}
  return {vertices,indices}
}
describe('actual orthographic CAD footprint',()=>{
  it('projects a slanted triangle without replacing it by its bounding rectangle',()=>{
    const footprint=projectMeshFootprint({vertices:[0,0,0,2000,0,0,0,1000,3000],indices:[0,1,2]})
    expect(footprint).toHaveLength(1);expect(footprint[0].outer).toHaveLength(3);expect(footprintAreaMm2(footprint)).toBe(3_000_000)
  })
  it('unions faces into a concave L with an empty notch',()=>{
    const footprint=projectMeshFootprint(meshOfRects([[0,0,3000,1000],[0,1000,1000,2000]]))
    expect(footprint).toHaveLength(1);expect(footprint[0].outer).toHaveLength(6);expect(footprintAreaMm2(footprint)).toBe(5e6)
    expect(footprintsOverlap(footprint,[{outer:rect(1500,1500,500,500),holes:[]}])).toBe(false)
  })
  it('preserves a real through-hole and disconnected islands',()=>{
    const footprint=projectMeshFootprint(meshOfRects([[0,0,4000,1000],[0,3000,4000,1000],[0,1000,1000,2000],[3000,1000,1000,2000],[6000,0,1000,1000]]))
    expect(footprint).toHaveLength(2);expect(footprint.reduce((n,r)=>n+r.holes.length,0)).toBe(1);expect(footprintAreaMm2(footprint)).toBe(13e6)
    expect(footprintsOverlap(footprint,[{outer:rect(1500,1500,1000,1000),holes:[]}])).toBe(false)
    expect(footprintsOverlap(footprint,[{outer:rect(5000,0,500,500),holes:[]}])).toBe(false)
    expect(footprintsOverlap(footprint,[{outer:rect(6200,200,100,100),holes:[]}])).toBe(true)
  })
  it('does not fill fractional-mm openings during projection',()=>{
    const footprint=projectMeshFootprint(meshOfRects([[0,0,10,4.9],[0,5.1,10,4.9],[0,4.9,4.9,.2],[5.1,4.9,4.9,.2]]))
    expect(footprint[0].holes).toHaveLength(1);expect(footprintAreaMm2(footprint)).toBeCloseTo(99.96,6)
  })
  it('deduplicates reverse-wound top/bottom faces and ignores vertical faces',()=>{
    const mesh=meshOfRects([[0,0,1000,1000]])
    mesh.indices.push(2,1,0,3,2,0);mesh.vertices.push(0,1000,0);mesh.indices.push(0,1,4)
    expect(footprintAreaMm2(projectMeshFootprint(mesh))).toBe(1e6)
  })
  it('refuses invalid, excessive or zero-area projections rather than fallback rectangles',()=>{
    expect(()=>projectMeshFootprint({vertices:[0,0,0,1,0,0,2,0,0],indices:[0,1,2]})).toThrow('no positive-area')
    expect(()=>projectMeshFootprint({vertices:[0,0,0,1,0,0,0,1,1],indices:[0,1,99]})).toThrow('invalid triangle')
    expect(()=>projectMeshFootprint({vertices:Array(45003).fill(0),indices:[0,1,2]})).toThrow('limit')
    expect(()=>projectMeshFootprint({vertices:[NaN,0,0,1,0,0,0,1,1],indices:[0,1,2]})).toThrow('invalid')
  })
})
describe('footprint topology and operations',()=>{
  const donut:Footprint=[{outer:rect(0,0,4000,4000),holes:[rect(1000,1000,2000,2000)]}]
  it('validates holes and rejects outside/overlapping holes and overlapping regions',()=>{
    expect(()=>validateFootprint(donut)).not.toThrow()
    expect(()=>validateFootprint([{outer:rect(0,0,10,10),holes:[rect(9,9,5,5)]}])).toThrow('footprint')
    expect(()=>validateFootprint([{outer:rect(0,0,10,10),holes:[rect(1,1,5,5),rect(2,2,5,5)]}])).toThrow('footprint')
    expect(()=>validateFootprint([{outer:rect(0,0,10,10),holes:[]},{outer:rect(2,2,3,3),holes:[]}])).toThrow('footprint')
    expect(()=>validateFootprint([{outer:[{x:0,y:0},{x:10,y:10},{x:0,y:10},{x:10,y:0}],holes:[]}])).toThrow('footprint')
    expect(()=>validateFootprint([])).toThrow('footprint')
  })
  it('permits contact and detects positive-area overlap, respecting voids',()=>{
    expect(footprintsOverlap(donut,[{outer:rect(4000,0,100,100),holes:[]}])).toBe(false)
    expect(footprintsOverlap(donut,[{outer:rect(3990,0,100,100),holes:[]}])).toBe(true)
    expect(footprintsOverlap(donut,[{outer:rect(1000,1000,2000,2000),holes:[]}])).toBe(false)
    const far=transformFootprint(donut,{x:100_000_000,y:100_000_000})
    expect(footprintsOverlap(far,[{outer:rect(100_004_000,100_000_000,100,100),holes:[]}])).toBe(false)
    expect(footprintsOverlap(far,[{outer:rect(100_003_990,100_000_000,100,100),holes:[]}])).toBe(true)
  })
  it('tests containment through holes and concavity using filled area',()=>{
    expect(footprintWithin([{outer:rect(0,0,100,100),holes:[]}],donut)).toBe(true)
    expect(footprintWithin([{outer:rect(1500,1500,100,100),holes:[]}],donut)).toBe(false)
    const l=projectMeshFootprint(meshOfRects([[0,0,3000,1000],[0,1000,1000,2000]]))
    expect(footprintWithin([{outer:rect(500,500,2000,2000),holes:[]}],l)).toBe(false)
  })
  it('translates, rotates and scales every ring without changing hole topology',()=>{
    const transformed=transformFootprint(donut,{x:200,y:500,angle:90,scaleX:2,scaleY:3})
    expect(footprintAreaMm2(transformed)).toBeCloseTo(footprintAreaMm2(donut)*6,5)
    expect(transformed[0].outer[1].x).toBeCloseTo(200,8);expect(transformed[0].outer[1].y).toBeCloseTo(8500,8)
    expect(transformed[0].holes).toHaveLength(1)
    expect(()=>transformFootprint(donut,{scaleX:0})).toThrow('positive')
  })
})
