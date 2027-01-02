import { DxfImportError,dxfReader,type DxfUnit } from './dxf-import'
import { areaM2,isSimplePolygon } from './geometry'
import type { Point } from './model'

export type FloorDxfCandidate = { id:string;layer:string;pointCount:number;areaM2:number;length:number;width:number;valid:boolean;error?:string;points:Point[] }
export type FloorDxfLinework = { id:string;layer:string;points:Point[];closed:boolean }
export type FloorDxfSkipped = { type:string;count:number;reason:string }
export type FloorDxfInspection = { unit:DxfUnit;unitSource:'header'|'override';candidates:FloorDxfCandidate[];linework:FloorDxfLinework[];skipped:FloorDxfSkipped[];warnings:string[] }
export type SelectedFloorDxf = { outline:Point[];length:number;width:number;referenceSegments:{a:Point;b:Point;layer:string}[];sourceLayer:string;unit:DxfUnit;unitSource:'header'|'override';skipped:FloorDxfSkipped[];warnings:string[];omittedReferenceCount:number }
type Entity = ReturnType<typeof dxfReader.readEntities>[number]
const MAX_CONTOURS=128,MAX_SEGMENTS=10000,MAX_POINTS=20000,MAX_EXTENT=10_000_000
function fail(message:string):never{throw new DxfImportError('invalid-dxf',message)}

/** Supported model-space linework only. No blocks are exploded or curves approximated. */
export function inspectFloorDxf(text:string,unitOverride?:DxfUnit):FloorDxfInspection{
  const sections=dxfReader.readSections(dxfReader.readTags(text))
  const {unit,unitSource,factor}=dxfReader.readUnits(sections.get('HEADER')??[],unitOverride)
  const source=sections.get('ENTITIES');if(!source)fail('The floor DXF has no ENTITIES section.')
  const entities=dxfReader.readEntities(source,MAX_POINTS),candidates:FloorDxfCandidate[]=[],linework:FloorDxfLinework[]=[],skipped:FloorDxfSkipped[]=[],directLines=new Set<string>()
  let segmentCount=0,pointCount=0
  const skip=(type:string,reason:string)=>{const entry=skipped.find(s=>s.type===type&&s.reason===reason);if(entry)entry.count++;else skipped.push({type,count:1,reason})}
  for(let index=0;index<entities.length;index++){
    const entity=entities[index],id=`cad-${index+1}`
    let vertices:Entity[]=[]
    // Consume legacy vertex sequences even when unsupported, so their vertices
    // cannot become independent candidate boundaries by accident.
    if(entity.type==='POLYLINE'){
      let ended=false
      while(++index<entities.length){const child=entities[index];if(child.type==='SEQEND'){dxfReader.checkSpace(child.tags);ended=true;break}if(child.type!=='VERTEX')fail('A legacy POLYLINE has an incomplete vertex sequence.');vertices.push(child)}
      if(!ended)fail('A legacy POLYLINE is missing its SEQEND marker.')
    }
    if(['VERTEX','SEQEND'].includes(entity.type))fail('A DXF vertex record appears outside its POLYLINE sequence.')
    if(!['LINE','LWPOLYLINE','POLYLINE'].includes(entity.type)){skip(entity.type,'Unsupported entity; not displayed or converted to building elements.');continue}
    try{
      dxfReader.checkPlanar(entity,entity.type==='POLYLINE')
      const layer=dxfReader.layerOf(entity)
      let points:Point[],closed=false
      if(entity.type==='LINE'){
        if(dxfReader.optionalNumber(entity.tags,31,0)!==0)throw new DxfImportError('unsupported-entity','3D LINE endpoints are not supported.')
        points=[{x:dxfReader.requiredNumber(entity.tags,10),y:dxfReader.requiredNumber(entity.tags,20)},{x:dxfReader.requiredNumber(entity.tags,11),y:dxfReader.requiredNumber(entity.tags,21)}]
      }else{
        const flags=dxfReader.integer(entity.tags,70,0)
        if(![0,1,128,129].includes(flags))throw new DxfImportError('unsupported-entity','Fitted, curved, mesh or 3D polylines are not supported.')
        closed=flags===1||flags===129
        dxfReader.rejectWidth(entity.tags);dxfReader.rejectBulges(entity.tags)
        if(entity.type==='LWPOLYLINE')points=lightweightPoints(entity)
        else{
          if(entity.tags.some(t=>[71,72,73,74,75].includes(t.code)&&dxfReader.numeric(t)!==0))throw new DxfImportError('unsupported-entity','Fitted mesh POLYLINE data is not supported.')
          points=vertices.map(vertex=>{
            dxfReader.checkPlanar(vertex)
            if(dxfReader.integer(vertex.tags,70,0)!==0)throw new DxfImportError('unsupported-entity','Fitted or 3D vertices are not supported.')
            dxfReader.rejectWidth(vertex.tags);dxfReader.rejectBulges(vertex.tags)
            return{x:dxfReader.requiredNumber(vertex.tags,10),y:dxfReader.requiredNumber(vertex.tags,20)}
          })
        }
      }
      if(points.length>1000)throw new DxfImportError('limit-exceeded','A floor polyline may contain at most 1,000 corners. Simplify it in CAD.')
      if(points.length<2)fail('A line or polyline has fewer than two points.')
      points=points.map(p=>({x:p.x*factor,y:-p.y*factor}))
      if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>1e12||Math.abs(p.y)>1e12))throw new DxfImportError('limit-exceeded','The CAD coordinates are too large to preserve millimetre precision. Move the drawing nearer the CAD origin.')
      if(closed&&points.length>1&&points[0].x===points.at(-1)!.x&&points[0].y===points.at(-1)!.y)points.pop()
      pointCount+=points.length;segmentCount+=closed?points.length:points.length-1
      if(pointCount>MAX_POINTS||segmentCount>MAX_SEGMENTS)throw new DxfImportError('limit-exceeded','The floor drawing contains too much linework. Export at most 10,000 reference segments.')
      linework.push({id,layer,points,closed})
      if(entity.type==='LINE')directLines.add(id)
      if(closed){
        if(candidates.length>=MAX_CONTOURS)throw new DxfImportError('limit-exceeded','The drawing contains more than 128 closed contours. Export only the relevant floor layers.')
        const minX=Math.min(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),length=Math.max(...points.map(p=>p.x))-minX,width=Math.max(...points.map(p=>p.y))-minY
        const normalized=points.map(p=>({x:Math.round(p.x-minX),y:Math.round(p.y-minY)}))
        const valid=length<=MAX_EXTENT&&width<=MAX_EXTENT&&isSimplePolygon(normalized)
        candidates.push({id,layer,points,pointCount:points.length,length:Math.round(length),width:Math.round(width),areaM2:valid?areaM2(normalized):0,valid,...(!valid?{error:'This contour crosses, retraces, collapses at millimetre precision, or exceeds the supported floor size. It cannot become a building boundary.'}:{})})
      }
    }catch(error){
      if(error instanceof DxfImportError&&error.code==='unsupported-entity'){skip(entity.type,error.message);continue}
      throw error
    }
  }
  const warnings=skipped.length?[`${skipped.reduce((n,s)=>n+s.count,0)} unsupported entities were skipped. They are not shown or interpreted as walls, openings or other building elements.`]:[]
  stitchLineLoops(linework.filter(line=>directLines.has(line.id)),candidates,warnings)
  if(!candidates.length)warnings.push('No closed straight contour is available as a building boundary. Close a boundary in CAD and export it again.')
  return{unit,unitSource,candidates,linework,skipped,warnings}
}
/** Only exact endpoint matches within one layer; branches are never guessed. */
function stitchLineLoops(lines:FloorDxfLinework[],candidates:FloorDxfCandidate[],warnings:string[]):void{
  const layers=new Map<string,FloorDxfLinework[]>()
  for(const line of lines){const entries=layers.get(line.layer)??[];entries.push(line);layers.set(line.layer,entries)}
  let unresolved=0
  for(const [layer,entries] of layers){
    const nodes=new Map<string,{point:Point;links:{to:string;edge:number}[]}>()
    const key=(p:Point)=>`${p.x},${p.y}`
    entries.forEach((line,edge)=>{
      const a=key(line.points[0]),b=key(line.points[1])
      for(const [name,point,to] of [[a,line.points[0],b],[b,line.points[1],a]] as const){const node=nodes.get(name)??{point,links:[]};node.links.push({to,edge});nodes.set(name,node)}
    })
    const seen=new Set<string>()
    for(const start of nodes.keys()){
      if(seen.has(start))continue
      const component:string[]=[],pending=[start],edges=new Set<number>();seen.add(start)
      while(pending.length){const current=pending.pop()!;component.push(current);for(const link of nodes.get(current)!.links){edges.add(link.edge);if(!seen.has(link.to)){seen.add(link.to);pending.push(link.to)}}}
      if(component.length<3||edges.size!==component.length||component.some(name=>nodes.get(name)!.links.length!==2)){unresolved++;continue}
      if(component.length>1000)throw new DxfImportError('limit-exceeded','A stitched floor boundary exceeds 1,000 corners. Simplify the wall layer in CAD.')
      const points:Point[]=[],visitedEdges=new Set<number>();let current=start
      do{points.push(nodes.get(current)!.point);const next=nodes.get(current)!.links.find(link=>!visitedEdges.has(link.edge));if(!next)break;visitedEdges.add(next.edge);current=next.to}while(current!==start&&points.length<=component.length)
      if(current!==start||visitedEdges.size!==edges.size){unresolved++;continue}
      if(candidates.length>=MAX_CONTOURS)throw new DxfImportError('limit-exceeded','The drawing contains more than 128 closed contours.')
      const minX=Math.min(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),length=Math.max(...points.map(p=>p.x))-minX,width=Math.max(...points.map(p=>p.y))-minY
      const normalized=points.map(p=>({x:Math.round(p.x-minX),y:Math.round(p.y-minY)})),valid=length<=MAX_EXTENT&&width<=MAX_EXTENT&&isSimplePolygon(normalized)
      const first=Math.min(...edges)
      candidates.push({id:`cad-loop-${entries[first].id}`,layer,points,pointCount:points.length,length:Math.round(length),width:Math.round(width),areaM2:valid?areaM2(normalized):0,valid,...(!valid?{error:'This stitched LINE contour crosses, retraces or collapses at millimetre precision. Repair the boundary in CAD.'}:{})})
    }
  }
  if(unresolved)warnings.push(`${unresolved} open, branched or ambiguous LINE networks remain visible reference only. Endpoints must match exactly within one layer to form a boundary.`)
}
function lightweightPoints(entity:Entity):Point[]{
  const expected=dxfReader.integer(entity.tags,90)
  if(expected<2||expected>1000)throw new DxfImportError('limit-exceeded','A floor polyline must contain 2 to 1,000 points.')
  const points:Point[]=[];let x:number|undefined
  for(const tag of entity.tags){if(tag.code===10){if(x!==undefined)fail('A polyline vertex is missing its Y coordinate.');x=dxfReader.numeric(tag)}else if(tag.code===20){if(x===undefined)fail('A polyline vertex is missing its X coordinate.');points.push({x,y:dxfReader.numeric(tag)});x=undefined}}
  if(x!==undefined||points.length!==expected)fail('A floor polyline has mismatched coordinate pairs or vertex counts.')
  return points
}

/** All reference segments use the exact same reflection and translation as the boundary. */
export function selectFloorDxf(inspection:FloorDxfInspection,candidateId:string):SelectedFloorDxf{
  const selected=inspection.candidates.find(c=>c.id===candidateId)
  if(!selected)throw new DxfImportError('invalid-outline','Choose one of the closed CAD boundary contours.')
  if(!selected.valid)throw new DxfImportError('invalid-outline',selected.error??'This CAD boundary is not a valid simple polygon.')
  if(selected.points.length<3||selected.points.length>1000||inspection.linework.length>MAX_SEGMENTS)throw new DxfImportError('limit-exceeded','The selected CAD floor exceeds the supported complexity.')
  const minX=Math.min(...selected.points.map(p=>p.x)),minY=Math.min(...selected.points.map(p=>p.y))
  const shift=(p:Point)=>({x:Math.round(p.x-minX),y:Math.round(p.y-minY)})
  const outline=selected.points.map(shift)
  if(!isSimplePolygon(outline)||Math.max(...outline.map(p=>p.x))>MAX_EXTENT||Math.max(...outline.map(p=>p.y))>MAX_EXTENT)throw new DxfImportError('invalid-outline','The selected CAD contour is not a valid floor boundary at millimetre precision.')
  const referenceSegments:SelectedFloorDxf['referenceSegments']=[]
  let omittedReferenceCount=0,total=0
  for(const item of inspection.linework){
    if(!Array.isArray(item.points)||item.points.length>1000)throw new DxfImportError('limit-exceeded','CAD reference linework exceeds the supported complexity.')
    const count=item.closed?item.points.length:item.points.length-1
    for(let i=0;i<count;i++){
      if(++total>MAX_SEGMENTS)throw new DxfImportError('limit-exceeded','The floor drawing contains more than 10,000 reference segments.')
      const a=shift(item.points[i]),b=shift(item.points[(i+1)%item.points.length])
      if(![a.x,a.y,b.x,b.y].every(Number.isFinite)||[a.x,a.y,b.x,b.y].some(n=>Math.abs(n)>MAX_EXTENT)){omittedReferenceCount++;continue}
      if(a.x===b.x&&a.y===b.y)continue
      referenceSegments.push({a,b,layer:item.layer})
    }
  }
  const warnings=[...inspection.warnings]
  if(omittedReferenceCount)warnings.push(`${omittedReferenceCount} reference segments outside the supported 10,000 m local range were omitted.`)
  return{outline,length:Math.max(...outline.map(p=>p.x)),width:Math.max(...outline.map(p=>p.y)),referenceSegments,sourceLayer:selected.layer,unit:inspection.unit,unitSource:inspection.unitSource,skipped:inspection.skipped,warnings,omittedReferenceCount}
}
