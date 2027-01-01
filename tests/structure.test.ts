import { expect,it } from 'vitest'
import { sampleProject,createProject } from '../data/sample'
import { parseProject } from '../src/core/files'
import { findIssues } from '../src/core/issues'
import { itemOutline, polygonsOverlap } from '../src/core/geometry'
it('starts small new factories without sample elements outside their walls',()=>{
  const p=createProject('Small workshop',10000,8000)
  expect(()=>parseProject(p)).not.toThrow()
  expect(p.buildings[0].floors[0].openings).toHaveLength(0)
  expect(p.buildings[0].floors[0].columns).toHaveLength(0)
})
it('marks machine intersections with structural columns',()=>{
  const p=sampleProject(),floor=p.buildings[0].floors[0],layout=p.options[0].layouts.ground
  floor.columns.push({id:'obstacle',x:2200,y:2700,width:400,depth:400,shape:'rect',angle:0})
  const issues=findIssues(layout.items,p.types,floor)
  expect(issues.some(i=>i.items.includes('lathe-1')&&i.message.includes('structural column'))).toBe(true)
})
it('preserves a valid custom footprint and refuses an out-of-bounds footprint',()=>{
  const p=sampleProject();p.types[0].outline=[{x:0,y:0},{x:1000,y:0},{x:500,y:1000}]
  expect(parseProject(p).types[0].outline).toEqual(p.types[0].outline)
  p.types[0].outline[2].y=1100
  expect(()=>parseProject(p)).toThrow('machine footprint')
})
it('leaves the empty notch of an imported L-shaped footprint available for other equipment',()=>{
  const p=sampleProject(), type=p.types[0], item=p.options[0].layouts.ground.items[0]
  type.outline=[{x:0,y:0},{x:2500,y:0},{x:2500,y:300},{x:500,y:300},{x:500,y:1000},{x:0,y:1000}]
  const outline=itemOutline(item,type)
  const box=(x:number,y:number)=>[{x,y},{x:x+400,y},{x:x+400,y:y+400},{x,y:y+400}].map(p=>({x:p.x+item.x,y:p.y+item.y}))
  expect(polygonsOverlap(outline,box(700,450))).toBe(false)
  expect(polygonsOverlap(outline,box(400,450))).toBe(true)
  expect(polygonsOverlap(outline,box(500,450))).toBe(false)
})
