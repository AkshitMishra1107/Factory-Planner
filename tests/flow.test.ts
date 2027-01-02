import { describe, expect, it } from 'vitest'
import { emptyLayout, productionLineProject, sampleProject } from '../data/sample'
import { library } from '../data/library'
import { resolveMaterialLink } from '../src/core/flow'
import { distance, pointInPolygon } from '../src/core/geometry'
import { findIssues } from '../src/core/issues'
import { parseProject } from '../src/core/files'
import type { Item, Layout, MaterialLink, ObjectType } from '../src/core/model'

const card:ObjectType={id:'square',name:'Square machine',length:1000,width:1000,height:1000,space:{front:600,back:300,left:300,right:300},mount:'floor',points:[],attachmentIds:[]}
const item=(id:string,x:number,y=0):Item=>({id,typeId:card.id,label:`Machine ${id}`,x,y,z:0,angle:0,anchors:[],status:'existing',locked:false})
const link:MaterialLink={id:'a-b',from:{kind:'item',id:'a'},to:{kind:'item',id:'b'}}
const layout=():Layout=>({...emptyLayout(),items:[item('a',0),item('b',5000)]})

describe('linked material routes',()=>{
  it('clips to actual machine boundaries and measures the visible gap, not centre spacing',()=>{
    const result=resolveMaterialLink(layout(),[card],link)!
    expect(result.points).toEqual([{x:1000,y:500},{x:5000,y:500}])
    expect(result.distance).toBe(4000)
    expect(result.fromLabel).toBe('Machine a');expect(result.toLabel).toBe('Machine b')
  })
  it('recomputes after translation or rotation and accepts a shared type map',()=>{
    const plan=layout(),types=new Map([[card.id,card]])
    plan.items[1].x=6000
    expect(resolveMaterialLink(plan,types,link)?.distance).toBe(5000)
    plan.items[1].angle=90
    const rotated=resolveMaterialLink(plan,types,link)!
    expect(rotated.points.at(-1)?.x).toBeCloseTo(5000,8)
    expect(rotated.points.at(-1)?.y).toBeCloseTo(500,8)
    expect(rotated.distance).toBeCloseTo(4000,8)
  })
  it('keeps boundary gaps invariant across general rotations and translations',()=>{
    for(let angle=0;angle<360;angle+=15){
      const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians),plan=layout()
      for(const station of plan.items){const x=station.x,y=station.y;station.x=12000+x*c-y*s;station.y=-8000+x*s+y*c;station.angle=angle}
      const result=resolveMaterialLink(plan,[card],link)!
      expect(result.distance).toBeCloseTo(4000,6)
      expect(result.points[0].x).toBeCloseTo(12000+1000*c-500*s,6)
      expect(result.points[0].y).toBeCloseTo(-8000+1000*s+500*c,6)
    }
  })
  it('links a machine into the boundary of a named packing area',()=>{
    const plan=layout()
    plan.areas=[{id:'packing',name:'Final packing',purpose:'packing',outline:[{x:5000,y:0},{x:7000,y:0},{x:7000,y:2000},{x:5000,y:2000}],tags:[],isRoom:false}]
    const result=resolveMaterialLink(plan,[card],{...link,to:{kind:'area',id:'packing'}})!
    expect(result.toLabel).toBe('Final packing')
    expect(result.points.at(-1)?.x).toBe(5000)
    expect(pointInPolygon(result.points.at(-1)!,plan.areas[0].outline)).toBe(true)
  })
  it('retains user bends, strips repeated points and sums exact segment lengths',()=>{
    const result=resolveMaterialLink(layout(),[card],{...link,via:[{x:500,y:500},{x:2000,y:500},{x:2000,y:500},{x:2000,y:3000},{x:4500,y:3000}]})!
    expect(result.points).toContainEqual({x:2000,y:3000})
    expect(result.points).toContainEqual({x:4500,y:3000})
    expect(result.points.slice(1).every((p,i)=>distance(result.points[i],p)>0)).toBe(true)
    expect(result.distance).toBeCloseTo(result.points.slice(1).reduce((sum,p,i)=>sum+distance(p,result.points[i]),0),8)
  })
  it('resolves a concave named area whose centroid falls in its notch',()=>{
    const plan=layout(),outline=[[5000,0],[8000,0],[8000,3000],[7000,3000],[7000,1000],[6000,1000],[6000,3000],[5000,3000]].map(([x,y])=>({x,y}))
    plan.areas=[{id:'u',name:'U-shaped storage',outline,tags:[],isRoom:false}]
    const result=resolveMaterialLink(plan,[card],{...link,to:{kind:'area',id:'u'}})!
    expect(result).not.toBeNull();expect(pointInPolygon(result.points.at(-1)!,outline)).toBe(true)
  })
  it('uses real island edges without constructing a polygon bridge',()=>{
    const multipart={...card,length:3000,footprint:[
      {outer:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1000},{x:0,y:1000}],holes:[]},
      {outer:[{x:2500,y:0},{x:3000,y:0},{x:3000,y:500},{x:2500,y:500}],holes:[]},
    ]}
    const result=resolveMaterialLink(layout(),[multipart],link)!
    expect(result.points[0]).toEqual({x:1000,y:500})
    expect(result.points.at(-1)).toEqual({x:5000,y:500})
  })
  it('does not choose a machine hole as its interior anchor',()=>{
    const hollow={...card,length:2000,width:2000,footprint:[{outer:[{x:0,y:0},{x:2000,y:0},{x:2000,y:2000},{x:0,y:2000}],holes:[[{x:500,y:500},{x:1500,y:500},{x:1500,y:1500},{x:500,y:1500}]]}]}
    const result=resolveMaterialLink(layout(),[hollow],link)!
    expect(result).not.toBeNull()
    expect(result.points[0].x).toBe(2000)
    expect(result.distance).toBeGreaterThan(0)
  })
  it('refuses missing endpoints/cards, self-links, nonfinite bends and zero gaps',()=>{
    const plan=layout()
    expect(resolveMaterialLink(plan,[],link)).toBeNull()
    expect(resolveMaterialLink(plan,[card],{...link,to:{kind:'item',id:'missing'}})).toBeNull()
    expect(resolveMaterialLink(plan,[card],{...link,to:link.from})).toBeNull()
    expect(resolveMaterialLink(plan,[card],{...link,via:[{x:NaN,y:0}]})).toBeNull()
    plan.items[1].x=1000
    expect(resolveMaterialLink(plan,[card],link)).toBeNull()
    plan.items[1].x=500
    expect(resolveMaterialLink(plan,[card],link)).toBeNull()
  })
})
describe('production-line example',()=>{
  it('preserves existing preset IDs and the original 13-object sample',()=>{
    expect(library.find(t=>t.id==='builtin-0-13')?.name).toBe('Packing machine')
    expect(library.find(t=>t.id==='builtin-0-14')?.name).toBe('Conveyor')
    expect(library.find(t=>t.id==='builtin-0-15')?.name).toBe('Cooling tunnel')
    expect(sampleProject().options[0].layouts.ground.items).toHaveLength(13)
  })
  it('provides five linked machines ending at a final packing area with valid geometry',()=>{
    const project=productionLineProject(),plan=project.options[0].layouts.ground
    expect(plan.items.map(i=>i.label)).toEqual(['Mixer','Conveyor','Oven','Cooling tunnel','Packing machine'])
    expect(plan.flows).toHaveLength(5)
    expect(plan.areas.find(a=>a.id==='final-packing')?.purpose).toBe('packing')
    expect(findIssues(plan.items,project.types,project.buildings[0].floors[0])).toEqual([])
    expect(plan.flows!.every(flow=>resolveMaterialLink(plan,project.types,flow)!==null)).toBe(true)
    expect(()=>parseProject(project)).not.toThrow()
  })
})
