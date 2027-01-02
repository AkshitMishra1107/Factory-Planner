import type { FlowEndpoint, Layout, MaterialLink, ObjectType, Point } from './model'
import { distance, isSimplePolygon, itemFootprint, pointInPolygon, signedArea } from './geometry'

export type ResolvedMaterialLink = { points: Point[]; distance: number; fromLabel: string; toLabel: string }
type Region = { outer: Point[]; holes: Point[][] }
type Endpoint = { regions: Region[]; center: Point; label: string }
const EPSILON = 1e-7
const cross = (a: Point, b: Point): number => a.x*b.y-a.y*b.x

/** Two wing points around a directional arrow's final vertex, in plan coordinates. */
export function arrowHead(points:Point[], size:number): [Point,Point,Point] | null {
  if(points.length<2)return null
  const tip=points[points.length-1],previous=points[points.length-2]
  const span=distance(tip,previous)
  if(span<=EPSILON)return null
  const depth=Math.min(size,span*.7),halfWidth=depth*.48,dx=(tip.x-previous.x)/span,dy=(tip.y-previous.y)/span
  const base={x:tip.x-dx*depth,y:tip.y-dy*depth}
  return [{x:base.x-dy*halfWidth,y:base.y+dx*halfWidth},tip,{x:base.x+dy*halfWidth,y:base.y-dx*halfWidth}]
}

/** Resolve from live geometry so links follow moved or rotated objects. Distances
 * are the visible boundary-to-boundary route in millimetres, including bends. */
export function resolveMaterialLink(layout: Layout, types: ObjectType[] | Map<string,ObjectType>, link: MaterialLink): ResolvedMaterialLink | null {
  if(link.from.kind===link.to.kind&&link.from.id===link.to.id)return null
  const cards=types instanceof Map?types:new Map(types.map(type=>[type.id,type]))
  const from=endpoint(layout,cards,link.from),to=endpoint(layout,cards,link.to)
  if(!from||!to)return null
  const route=[from.center,...(link.via??[]),to.center]
  if(route.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null
  const points=route.filter((p,i)=>i===0||distance(p,route[i-1])>EPSILON)
  if(points.length<2)return null
  const offsets=[0]
  for(let i=1;i<points.length;i++)offsets.push(offsets[i-1]+distance(points[i-1],points[i]))
  const total=offsets.at(-1)!
  const at=(position:number):Point=>{
    let i=1
    while(i<offsets.length-1&&offsets[i]<position)i++
    const t=(position-offsets[i-1])/(offsets[i]-offsets[i-1])
    return {x:points[i-1].x+(points[i].x-points[i-1].x)*t,y:points[i-1].y+(points[i].y-points[i-1].y)*t}
  }
  const cuts=(regions:Region[])=>{
    const result=[...offsets]
    for(const polygon of regions.flatMap(region=>[region.outer,...region.holes]))for(let i=1;i<points.length;i++)for(let j=0;j<polygon.length;j++){
      for(const t of intersections(points[i-1],points[i],polygon[j],polygon[(j+1)%polygon.length]))result.push(offsets[i-1]+t*(offsets[i]-offsets[i-1]))
    }
    return result.sort((a,b)=>a-b).filter((v,i,a)=>i===0||v-a[i-1]>EPSILON)
  }
  const sourceCuts=cuts(from.regions),targetCuts=cuts(to.regions)
  let start=total,end=0
  for(let i=1;i<sourceCuts.length;i++)if(!inRegions(at((sourceCuts[i-1]+sourceCuts[i])/2),from.regions)){start=sourceCuts[i-1];break}
  for(let i=targetCuts.length-1;i>0;i--)if(!inRegions(at((targetCuts[i-1]+targetCuts[i])/2),to.regions)){end=targetCuts[i];break}
  if(end-start<=EPSILON)return null
  const clipped=[at(start),...points.filter((_,i)=>offsets[i]>start+EPSILON&&offsets[i]<end-EPSILON),at(end)]
  const length=clipped.slice(1).reduce((sum,p,i)=>sum+distance(clipped[i],p),0)
  if(!Number.isFinite(length)||length<=EPSILON)return null
  return {points:clipped,distance:length,fromLabel:from.label,toLabel:to.label}
}
function endpoint(layout:Layout,types:Map<string,ObjectType>,ref:FlowEndpoint):Endpoint|null {
  let regions:Region[]|undefined,label:string|undefined
  if(ref.kind==='area'){
    const area=layout.areas.find(a=>a.id===ref.id);regions=area?[{outer:area.outline,holes:[]}]:undefined;label=area?.name
  }else{
    const item=layout.items.find(i=>i.id===ref.id),type=item&&types.get(item.typeId)
    if(item&&type){regions=itemFootprint(item,type);label=item.label}
  }
  if(!regions?.length||label===undefined||regions.some(r=>!isSimplePolygon(r.outer)||r.holes.some(h=>!isSimplePolygon(h))))return null
  const largest=[...regions].sort((a,b)=>Math.abs(signedArea(b.outer))-Math.abs(signedArea(a.outer)))[0]
  const center=interiorPoint(largest)
  return center?{regions,center,label}:null
}
const inRegions=(point:Point,regions:Region[]):boolean=>regions.some(region=>pointInPolygon(point,region.outer)&&!region.holes.some(hole=>pointInPolygon(point,hole)))
function interiorPoint(region:Region):Point|null {
  const polygon=region.outer
  const area=signedArea(polygon)
  let x=0,y=0
  for(let i=0;i<polygon.length;i++){
    const p=polygon[i],q=polygon[(i+1)%polygon.length],weight=p.x*q.y-q.x*p.y
    x+=(p.x+q.x)*weight;y+=(p.y+q.y)*weight
  }
  const centroid={x:x/(6*area),y:y/(6*area)}
  if(inRegions(centroid,[region]))return centroid
  // A concave area's centroid can be outside it. Scan between successive vertex
  // heights; an interval midpoint is safely inside an actual polygon section.
  const rings=[polygon,...region.holes]
  const heights=[...new Set(rings.flatMap(ring=>ring.map(p=>p.y)))].sort((a,b)=>a-b)
  let widest=0,best:Point|null=null
  for(let row=1;row<heights.length;row++){
    const scanY=(heights[row-1]+heights[row])/2,hits:number[]=[]
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const p=ring[i],q=ring[(i+1)%ring.length]
      if((p.y>scanY)!==(q.y>scanY))hits.push(p.x+(q.x-p.x)*(scanY-p.y)/(q.y-p.y))
    }
    hits.sort((a,b)=>a-b)
    for(let i=1;i<hits.length;i+=2)if(hits[i]-hits[i-1]>widest){widest=hits[i]-hits[i-1];best={x:(hits[i]+hits[i-1])/2,y:scanY}}
  }
  return best
}
function intersections(a:Point,b:Point,c:Point,d:Point):number[] {
  const r={x:b.x-a.x,y:b.y-a.y},s={x:d.x-c.x,y:d.y-c.y},q={x:c.x-a.x,y:c.y-a.y},denominator=cross(r,s)
  if(Math.abs(denominator)>EPSILON){
    const t=cross(q,s)/denominator,u=cross(q,r)/denominator
    return t>=-EPSILON&&t<=1+EPSILON&&u>=-EPSILON&&u<=1+EPSILON?[Math.max(0,Math.min(1,t))]:[]
  }
  if(Math.abs(cross(q,r))>EPSILON)return []
  const norm=r.x*r.x+r.y*r.y
  if(norm<=EPSILON)return []
  return [c,d].map(p=>((p.x-a.x)*r.x+(p.y-a.y)*r.y)/norm).filter(t=>t>=0&&t<=1)
}
