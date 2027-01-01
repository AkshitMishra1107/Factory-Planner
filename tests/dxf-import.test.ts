import { describe, expect, it } from 'vitest'
import { areaM2, signedArea } from '../src/core/geometry'
import { DxfImportError, DXF_UNITS, parseDxfFootprint } from '../src/core/dxf-import'

type Pair = [number,string|number]
const tags=(values:Pair[])=>values.map(([code,value])=>`${code}\n${value}`).join('\n')
function file(entities:Pair[],units:number|null=4):string {
  return tags([[0,'SECTION'],[2,'HEADER'],...(units===null?[]:[[9,'$INSUNITS'],[70,units]] as Pair[]),[0,'ENDSEC'],[0,'SECTION'],[2,'ENTITIES'],...entities,[0,'ENDSEC'],[0,'EOF']])+'\n'
}
function lightweight(points:[number,number][],extra:Pair[]=[]):Pair[] {
  return [[0,'LWPOLYLINE'],[100,'AcDbEntity'],[8,'Machine outline'],[100,'AcDbPolyline'],[90,points.length],[70,1],...extra,...points.flatMap(([x,y]):Pair[]=>[[10,x],[20,y]])]
}
const rectangle:[number,number][]=[[10,20],[110,20],[110,70],[10,70]]
const codeOf=(action:()=>unknown)=>{try{action()}catch(error){expect(error).toBeInstanceOf(DxfImportError);return(error as DxfImportError).code}throw new Error('Expected DXF import to fail.')}

describe('straight closed DXF footprints',()=>{
  it('normalizes a real-size mm contour while retaining layer and source metadata',()=>{
    const footprint=parseDxfFootprint(file(lightweight(rectangle)))
    expect(footprint).toEqual({length:100,width:50,points:[{x:0,y:0},{x:100,y:0},{x:100,y:50},{x:0,y:50}],unit:'mm',unitSource:'header',sourceEntity:'LWPOLYLINE',sourceLayer:'Machine outline',maxRoundingErrorMm:0})
  })
  it.each([[1,'in',2540,1270],[2,'ft',30480,15240],[4,'mm',100,50],[5,'cm',1000,500],[6,'m',100000,50000]] as const)('converts INSUNITS %i (%s) to millimetres', (units,unit,length,width)=>{
    const footprint=parseDxfFootprint(file(lightweight(rectangle),units))
    expect(footprint.unit).toBe(unit);expect(footprint.length).toBe(length);expect(footprint.width).toBe(width)
  })
  it('requires a user unit for unitless, absent or unsupported INSUNITS and permits explicit override',()=>{
    for(const units of [0,null,7,999]){
      const source=file(lightweight(rectangle),units)
      expect(codeOf(()=>parseDxfFootprint(source))).toBe('units-required')
      expect(parseDxfFootprint(source,'cm')).toMatchObject({length:1000,width:500,unit:'cm',unitSource:'override'})
    }
    expect(parseDxfFootprint(file(lightweight(rectangle),4),'in').length).toBe(2540)
    expect(DXF_UNITS.map(unit=>unit.value)).toEqual(['mm','cm','m','in','ft'])
  })
  it('preserves an L-shaped concavity, vertex order and winding',()=>{
    const contour:[number,number][]=[[100,200],[10100,200],[10100,4200],[6100,4200],[6100,8200],[100,8200]]
    const footprint=parseDxfFootprint(file(lightweight(contour)))
    expect(footprint.points).toHaveLength(6);expect(areaM2(footprint.points)).toBe(64)
    expect(Math.sign(signedArea(footprint.points))).toBe(Math.sign(signedArea(contour.map(([x,y])=>({x,y})))))
    expect(footprint.points[3]).toEqual({x:6000,y:4000})
  })
  it('reads a legacy closed 2D POLYLINE/VERTEX/SEQEND sequence',()=>{
    const source:Pair[]=[[0,'POLYLINE'],[8,'Footprint'],[66,1],[70,1],[10,0],[20,0],[30,0],...rectangle.flatMap(([x,y]):Pair[]=>[[0,'VERTEX'],[8,'Footprint'],[10,x],[20,y],[30,0],[70,0]]),[0,'SEQEND']]
    expect(parseDxfFootprint(file(source))).toMatchObject({length:100,width:50,sourceEntity:'POLYLINE',sourceLayer:'Footprint'})
  })
  it('accepts repeated closing vertex, BOM, CRLF, comments, scientific notation and negative CAD origin',()=>{
    const source=file(lightweight([[-100,-50],[0,-50],[0,0],[-100,0],[-100,-50]]))
    const footprint=parseDxfFootprint('\uFEFF'+source.replace('10\n-100','999\nHarmless comment\n10\n-1e2').replace(/\n/g,'\r\n'))
    expect(footprint.points).toHaveLength(4);expect(footprint.length).toBe(100);expect(footprint.width).toBe(50)
  })
  it('rounds at the mm boundary and reports the conversion error',()=>{
    const footprint=parseDxfFootprint(file(lightweight([[0,0],[1,0],[1,1],[0,1]]),1))
    expect(footprint.length).toBe(25);expect(footprint.width).toBe(25)
    expect(footprint.maxRoundingErrorMm).toBeCloseTo(Math.hypot(.4,.4),8)
  })
})

describe('DXF import refusal cases',()=>{
  it('refuses ambiguous multiple contours and does not arbitrarily choose an outer polygon',()=>{
    expect(codeOf(()=>parseDxfFootprint(file([...lightweight(rectangle),...lightweight(rectangle)])))).toBe('ambiguous-contours')
  })
  it.each(['ARC','CIRCLE','SPLINE','ELLIPSE','INSERT','LINE','TEXT','HATCH','3DFACE','MESH','VERTEX','SEQEND'])('rejects unsupported %s entities',type=>{
    expect(codeOf(()=>parseDxfFootprint(file([[0,type],[10,0],[20,0]])))).toBe('unsupported-entity')
  })
  it('rejects bulges, thickness, elevation, extrusion, wide strokes and paper space',()=>{
    for(const extra of [[[42,.1]],[[38,100]],[[30,20]],[[39,10]],[[210,1]],[[230,-1]],[[43,20]],[[40,10]],[[41,10]],[[67,1]],[[410,'Sheet1']]] as Pair[][]){
      expect(codeOf(()=>parseDxfFootprint(file(lightweight(rectangle,extra))))).toBe('unsupported-entity')
    }
  })
  it('rejects open, fitted and 3D polylines',()=>{
    const source=file(lightweight(rectangle))
    expect(codeOf(()=>parseDxfFootprint(source.replace('70\n1\n','70\n0\n')))).toBe('invalid-outline')
    for(const flags of [3,5,9,17,65,4294967297])expect(codeOf(()=>parseDxfFootprint(source.replace('70\n1\n',`70\n${flags}\n`)))).toBe('unsupported-entity')
  })
  it('rejects self-intersections, retracing and features collapsed by rounding',()=>{
    for(const contour of [[[0,0],[100,100],[0,100],[100,0]],[[0,0],[100,0],[50,0],[100,100],[0,100]],[[0,0],[.1,0],[.1,.1],[0,.1]]] as [number,number][][]){
      expect(codeOf(()=>parseDxfFootprint(file(lightweight(contour))))).toBe('invalid-outline')
    }
  })
  it('rejects malformed coordinate pairs, non-finite numbers, counts and incomplete sections',()=>{
    const valid=file(lightweight(rectangle))
    for(const source of [valid.replace('20\n20\n',''),valid.replace('10\n10\n','10\nNaN\n'),valid.replace('10\n10\n','10\n1e999\n'),valid.replace('90\n4\n','90\n5\n'),valid.replace('0\nEOF\n',''),valid+'0\nEOF\n',valid.replace('10\n10\n','10\n10\n10\n11\n')])expect(codeOf(()=>parseDxfFootprint(source))).toBe('invalid-dxf')
  })
  it('rejects malformed and unclosed legacy vertex sequences',()=>{
    const source:Pair[]=[[0,'POLYLINE'],[70,1],...rectangle.flatMap(([x,y]):Pair[]=>[[0,'VERTEX'],[10,x],[20,y],[30,0]])]
    expect(codeOf(()=>parseDxfFootprint(file(source)))).toBe('invalid-dxf')
    expect(codeOf(()=>parseDxfFootprint(file([...source,[0,'SEQEND']]).replace('30\n0\n','30\n1\n')))).toBe('unsupported-entity')
    expect(codeOf(()=>parseDxfFootprint(file([...source,[0,'SEQEND']]).replace('70\n1\n','70\n1\n75\n5\n')))).toBe('unsupported-entity')
  })
  it('bounds file records, coordinates and contour complexity',()=>{
    expect(codeOf(()=>parseDxfFootprint('x'.repeat(8*1024*1024+1)))).toBe('limit-exceeded')
    expect(codeOf(()=>parseDxfFootprint(file(lightweight(Array.from({length:1001},(_,i)=>[i,0])))))).toBe('limit-exceeded')
    expect(codeOf(()=>parseDxfFootprint(file(lightweight([[0,0],[10000001,0],[10000001,100],[0,100]]))))).toBe('limit-exceeded')
    expect(codeOf(()=>parseDxfFootprint(file(lightweight([[1e13,0],[1e13+100,0],[1e13+100,100],[1e13,100]]))))).toBe('limit-exceeded')
    expect(codeOf(()=>parseDxfFootprint('AutoCAD Binary DXF\0'))).toBe('invalid-dxf')
  })
})
