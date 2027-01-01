import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import type { Floor, Item, ObjectType, Point } from '../src/core/model'
import { footprintInside, itemOutline, polygonsOverlap } from '../src/core/geometry'
import { findIssues, type Issue } from '../src/core/issues'

function floorFixture(): Floor {
  const corners = [{ id:'A',x:0,y:0,square:'yes' as const },{ id:'B',x:50000,y:0,square:'yes' as const },{ id:'C',x:50000,y:50000,square:'yes' as const },{ id:'D',x:0,y:50000,square:'yes' as const }]
  return { id:'floor',name:'Test floor',elevation:0,height:4000,corners,walls:corners.map((p,i)=>({id:`wall-${i}`,a:p.id,b:corners[(i+1)%4].id,thickness:230,height:4000,inner:false})),measurements:[],openings:[],columns:[],stairs:[] }
}
const card = (id='small',length=500,width=400,space=100):ObjectType => ({ id,name:id,length,width,height:1000,space:{front:space,back:space,left:space,right:space},mount:'floor',points:[],attachmentIds:[] })
const item = (id:string,x:number,y:number,typeId='small',angle=0,status:Item['status']='existing'):Item => ({id,typeId,label:id,x,y,z:0,angle,status,locked:false,anchors:[]})

/** Independent exhaustive oracle: no bounding boxes and no spatial index. */
function bruteIssues(items:Item[],types:ObjectType[],floor:Floor):Issue[] {
  const issues:Issue[]=[],cards=new Map(types.map(type=>[type.id,type]))
  const shapes=items.filter(i=>i.status!=='removing'&&cards.has(i.typeId)).map(i=>({item:i,outline:itemOutline(i,cards.get(i.typeId)!),space:itemOutline(i,cards.get(i.typeId)!,true)}))
  for(let i=0;i<shapes.length;i++){
    const a=shapes[i]
    if(!footprintInside(a.outline,floor.corners))issues.push({id:`outside-${a.item.id}`,kind:'outside',items:[a.item.id],message:`${a.item.label} is outside the building.`})
    for(let j=i+1;j<shapes.length;j++){
      const b=shapes[j],overlap=polygonsOverlap(a.outline,b.outline)
      if(overlap||polygonsOverlap(a.space,b.outline)||polygonsOverlap(b.space,a.outline))issues.push({id:`${a.item.id}-${b.item.id}`,kind:overlap?'overlap':'clearance',items:[a.item.id,b.item.id],message:overlap?`${a.item.label} overlaps ${b.item.label}.`:`${a.item.label} and ${b.item.label} share working space.`})
    }
  }
  const obstacles:{id:string;name:string;outline:Point[]}[]=floor.columns.map(column=>{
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
  for(const shape of shapes)for(const obstacle of obstacles)if(polygonsOverlap(shape.outline,obstacle.outline))issues.push({id:`${shape.item.id}-${obstacle.id}`,kind:'overlap',items:[shape.item.id],message:`${shape.item.label} overlaps ${obstacle.name}.`})
  return issues
}

describe('issue broad phase correctness',()=>{
  it('matches the exhaustive oracle on randomized rotated layouts and structural obstacles',()=>{
    const coordinate=fc.oneof(fc.integer({min:-1000,max:52000}),fc.integer({min:-500,max:6000}))
    const entry=fc.record({x:coordinate,y:coordinate,angle:fc.integer({min:-360,max:360}),kind:fc.integer({min:0,max:2}),status:fc.constantFrom<Item['status']>('existing','new','moving','removing')})
    fc.assert(fc.property(fc.array(entry,{minLength:0,maxLength:45}),fc.array(entry,{maxLength:12}),fc.integer({min:0,max:1600}),(entries,columns,clearance)=>{
      const floor=floorFixture(),types=[card('t0',500,400,0),card('t1',1700,600,clearance),card('t2',800,2200,300)]
      floor.columns=columns.map((p,i)=>({id:`column-${i}`,x:p.x,y:p.y,shape:i%2?'round':'rect',width:800,depth:1000,angle:p.angle}))
      floor.walls.push({id:'diagonal-wall',a:'A',b:'C',thickness:300,height:4000,inner:true})
      const items=entries.map((p,i)=>item(`item-${i}`,p.x,p.y,`t${p.kind}`,p.angle,p.status))
      expect(findIssues(items,types,floor)).toEqual(bruteIssues(items,types,floor))
    }),{numRuns:160,seed:20270101})
  })
  it('keeps exact edge contact clear and preserves asymmetric working-space checks',()=>{
    const floor=floorFixture(),types=[card('a',1000,1000,0),card('b',1000,1000,0)]
    const a=item('A',1000,1000,'a'),b=item('B',2000,1000,'b')
    expect(findIssues([a,b],types,floor)).toEqual([])
    b.x=1990;expect(findIssues([a,b],types,floor)[0]?.kind).toBe('overlap')
    b.x=2400;types[1].space.left=500
    expect(findIssues([a,b],types,floor)).toEqual(bruteIssues([a,b],types,floor))
    expect(findIssues([a,b],types,floor)[0]?.kind).toBe('clearance')
    expect(findIssues([b,a],types,floor)[0]?.kind).toBe('clearance')
    b.x=2500;expect(findIssues([a,b],types,floor)).toEqual([])
  })
  it('preserves rotated column and internal-wall collision checks',()=>{
    const floor=floorFixture(),types=[card()],items=[item('on-column',5000,5000),item('on-wall',100,5000)]
    floor.columns=[{id:'round-column',x:5000,y:5000,shape:'round',width:400,depth:400,angle:45}]
    floor.walls.push({id:'inner',a:'A',b:'D',thickness:600,height:4000,inner:true})
    expect(findIssues(items,types,floor)).toEqual(bruteIssues(items,types,floor))
    expect(findIssues(items,types,floor).map(v=>v.id)).toEqual(['on-column-round-column','on-wall-inner'])
  })
  it('skips removing objects and missing cards without changing issue order',()=>{
    const floor=floorFixture(),types=[card()],items=[item('a',-10,0),item('b',10,0),item('removed',10,0,'small',0,'removing'),item('missing',10,0,'absent'),item('c',20,0)]
    expect(findIssues(items,types,floor)).toEqual(bruteIssues(items,types,floor))
  })
})

describe('bounded 500-item issue-detection benchmark',()=>{
  it('reports median timings for a spaced grid and clustered neighbours',()=>{
    const floor=floorFixture(),types=[card()]
    const spaced=Array.from({length:500},(_,i)=>item(`item-${i}`,1000+(i%25)*1800,1000+Math.floor(i/25)*1800))
    const mixed=Array.from({length:500},(_,i)=>{
      const cluster=Math.floor(i/5),local=i%5
      return item(`item-${i}`,1000+(cluster%10)*4300+local*300,1000+Math.floor(cluster/10)*4300, 'small',local===4?45:0)
    })
    floor.columns=Array.from({length:30},(_,i)=>({id:`column-${i}`,x:900+(i%10)*4300,y:900+Math.floor(i/10)*4300,shape:'rect',width:400,depth:400,angle:0}))
    const median=(fn:()=>unknown)=>{
      fn();const times=Array.from({length:7},()=>{const start=performance.now();fn();return performance.now()-start}).sort((a,b)=>a-b)
      return times[Math.floor(times.length/2)]
    }
    for(const [name,items] of [['spaced',spaced],['mixed-neighbours',mixed]] as const){
      const actual=findIssues(items,types,floor),expected=bruteIssues(items,types,floor)
      expect(actual).toEqual(expected)
      const fast=median(()=>findIssues(items,types,floor)),brute=median(()=>bruteIssues(items,types,floor))
      console.info(`500-item ${name}: broad phase ${fast.toFixed(2)} ms median; brute force ${brute.toFixed(2)} ms; ${actual.length} issues (7 timed runs after warmup).`)
      // Timings are reported rather than asserted: CI machine load is not a functional invariant.
      expect(Number.isFinite(fast)&&Number.isFinite(brute)).toBe(true)
    }
  },15000)
})
