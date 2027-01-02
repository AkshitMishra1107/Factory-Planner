import {describe,expect,it}from'vitest'
import {inspectFloorDxf,selectFloorDxf}from'../src/core/floor-dxf'
import {parseDxfFootprint}from'../src/core/dxf-import'
type Pair=[number,string|number]
const file=(entities:Pair[],units=4)=>[[0,'SECTION'],[2,'HEADER'],[9,'$INSUNITS'],[70,units],[0,'ENDSEC'],[0,'SECTION'],[2,'ENTITIES'],...entities,[0,'ENDSEC'],[0,'EOF']].map(([c,v])=>`${c}\n${v}`).join('\n')+'\n'
const poly=(layer:string,points:number[][],closed=true,extras:Pair[]=[]):Pair[]=>[[0,'LWPOLYLINE'],[8,layer],[90,points.length],[70,closed?1:0],...extras,...points.flatMap(([x,y]):Pair[]=>[[10,x],[20,y]])]
const boundary=[[100,200],[10100,200],[10100,8200],[100,8200]]
describe('floor CAD inspection and selection',()=>{
  it('offers multiple contours by id and layer, preserving extra LINE/open polyline reference',()=>{
    const inspection=inspectFloorDxf(file([...poly('Building',boundary),...poly('Room',[[1100,1200],[2100,1200],[2100,2200],[1100,2200]]),[0,'LINE'],[8,'Doors'],[10,1100],[20,200],[11,2100],[21,200],...poly('Reference',[[1100,2200],[2100,3200]],false)]))
    expect(inspection.candidates.map(c=>c.layer)).toEqual(['Building','Room']);expect(inspection.linework).toHaveLength(4)
    const selected=selectFloorDxf(inspection,inspection.candidates[0].id)
    expect(selected.length).toBe(10000);expect(selected.width).toBe(8000);expect(selected.referenceSegments).toHaveLength(10)
    expect(selected.outline).toEqual([{x:0,y:8000},{x:10000,y:8000},{x:10000,y:0},{x:0,y:0}])
    expect(selected.referenceSegments.find(s=>s.layer==='Doors')).toEqual({a:{x:1000,y:8000},b:{x:2000,y:8000},layer:'Doors'})
    expect(selectFloorDxf(inspection,inspection.candidates[1].id)).toMatchObject({length:1000,width:1000,sourceLayer:'Room'})
  })
  it('converts units and reflects Y consistently without changing machine DXF behavior',()=>{
    const source=file(poly('Building',[[0,0],[10,0],[10,8],[0,8]]),6)
    const inspection=inspectFloorDxf(source),selected=selectFloorDxf(inspection,inspection.candidates[0].id)
    expect(selected.outline[0]).toEqual({x:0,y:8000});expect(selected.outline[2]).toEqual({x:10000,y:0})
    expect(parseDxfFootprint(source).points[0]).toEqual({x:0,y:0})
    expect(()=>inspectFloorDxf(file(poly('Building',boundary),0))).toThrow('units')
    expect(inspectFloorDxf(file(poly('Building',boundary),0),'cm').candidates[0].length).toBe(100000)
  })
  it('preserves a concave selectable building boundary',()=>{
    const inspection=inspectFloorDxf(file(poly('L',[[0,0],[10000,0],[10000,4000],[6000,4000],[6000,8000],[0,8000]])))
    expect(inspection.candidates[0].areaM2).toBe(64);expect(selectFloorDxf(inspection,inspection.candidates[0].id).outline).toHaveLength(6)
  })
  it('reports skipped curves, blocks, text and paper-space geometry instead of faking them',()=>{
    const inspection=inspectFloorDxf(file([...poly('Building',boundary),[0,'ARC'],[0,'INSERT'],[0,'TEXT'],...poly('Curved',boundary,true,[[42,.5]]),...poly('Paper',boundary,true,[[67,1]])]))
    expect(inspection.candidates).toHaveLength(1);expect(inspection.linework).toHaveLength(1)
    expect(inspection.skipped.reduce((n,e)=>n+e.count,0)).toBe(5);expect(inspection.warnings.join(' ')).toContain('not shown')
  })
  it('lists invalid closed contours but rejects selecting them; malformed numeric data fails inspection',()=>{
    const inspection=inspectFloorDxf(file([...poly('Good',boundary),...poly('Crossed',[[0,0],[100,100],[0,100],[100,0]])]))
    expect(inspection.candidates[1].valid).toBe(false);expect(()=>selectFloorDxf(inspection,inspection.candidates[1].id)).toThrow('crosses')
    expect(()=>selectFloorDxf(inspection,'not-there')).toThrow('Choose')
    expect(()=>inspectFloorDxf(file(poly('Bad',boundary)).replace('10\n100\n','10\nNaN\n'))).toThrow('numeric')
  })
  it('imports legacy open and closed POLYLINE sequences',()=>{
    const legacy:Pair[]=[[0,'POLYLINE'],[8,'Legacy'],[70,1],...boundary.flatMap(([x,y]):Pair[]=>[[0,'VERTEX'],[10,x],[20,y],[30,0]]),[0,'SEQEND']]
    const inspection=inspectFloorDxf(file(legacy));expect(inspection.candidates[0].layer).toBe('Legacy');expect(selectFloorDxf(inspection,inspection.candidates[0].id).referenceSegments).toHaveLength(4)
    expect(()=>inspectFloorDxf(file(legacy.slice(0,-1)))).toThrow('SEQEND')
  })
  it('can inspect references without a selectable boundary and bounds distant references on selection',()=>{
    const only=inspectFloorDxf(file(poly('Reference',[[0,0],[100,0]],false)));expect(only.candidates).toHaveLength(0);expect(only.warnings.join(' ')).toContain('No closed')
    const inspection=inspectFloorDxf(file([...poly('Building',boundary),...poly('Far',[[1e9,0],[1e9+100,0]],false)]))
    const selected=selectFloorDxf(inspection,inspection.candidates[0].id);expect(selected.omittedReferenceCount).toBe(1);expect(selected.warnings.join(' ')).toContain('omitted')
  })
  it('preserves a drawing with over 5,000 separate reference entities within the segment limit',()=>{
    const reference=Array.from({length:5100},(_,i)=>poly('Details',[[i,500],[i,700]],false)).flat()
    const inspection=inspectFloorDxf(file([...poly('Building',boundary),...reference]))
    expect(selectFloorDxf(inspection,inspection.candidates[0].id).referenceSegments).toHaveLength(5104)
  })
  it('stitches shuffled, reversed LINE edges only when their same-layer graph is a simple loop',()=>{
    const line=(a:number[],b:number[],layer='Walls'):Pair[]=>[[0,'LINE'],[8,layer],[10,a[0]],[20,a[1]],[11,b[0]],[21,b[1]]]
    const source=[...line([10000,8000],[10000,0]),...line([0,0],[0,8000]),...line([0,8000],[10000,8000]),...line([10000,0],[0,0])]
    const inspection=inspectFloorDxf(file(source));expect(inspection.candidates).toHaveLength(1)
    expect(inspection.candidates[0]).toMatchObject({layer:'Walls',valid:true,areaM2:80})
    expect(selectFloorDxf(inspection,inspection.candidates[0].id).referenceSegments).toHaveLength(4)
    expect(inspectFloorDxf(file([...source,...line([0,0],[-1000,0])])).candidates).toHaveLength(0)
    expect(inspectFloorDxf(file(source.slice(0,-12))).candidates).toHaveLength(0)
    expect(inspectFloorDxf(file([...line([0,0],[10000,0],'A'),...line([10000,0],[0,8000],'B'),...line([0,8000],[0,0],'A')])).candidates).toHaveLength(0)
    expect(inspectFloorDxf(file([...source,...line([0,0],[10000,0])])).candidates).toHaveLength(0)
  })
})
