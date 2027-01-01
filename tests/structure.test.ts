import { expect,it } from 'vitest'
import { sampleProject,createProject } from '../data/sample'
import { parseProject } from '../src/core/files'
import { findIssues } from '../src/core/issues'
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
it('refuses footprints that the current canvas cannot represent faithfully',()=>{
  const p=sampleProject();p.types[0].outline=[{x:0,y:0},{x:1000,y:0},{x:500,y:1000}]
  expect(()=>parseProject(p)).toThrow('Custom machine footprints')
})
