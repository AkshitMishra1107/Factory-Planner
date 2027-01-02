import { describe, expect, it } from 'vitest'
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { createProject, productionLineProject, sampleProject } from '../data/sample'
import { exportCsv, exportDrawing, exportDxf, markingPosition, MM_TO_PT } from '../src/print/exports'

async function streams(bytes: Uint8Array): Promise<{doc: PDFDocument; contents: string}> {
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPages().map(page => {
    const value=page.node.Contents()
    const objects=value instanceof PDFArray ? value.asArray().map(ref=>doc.context.lookup(ref)) : [value]
    return objects.filter((stream): stream is PDFRawStream=>stream instanceof PDFRawStream).map(stream=>new TextDecoder().decode(decodePDFRawStream(stream).decode())).join('\n')
  }).join('\n')
  return {doc,contents}
}
describe('drawing export',()=>{
  it('uses A3 landscape and preserves a selected 1:100 scale plus a physical 100 mm check bar',async()=>{
    const {doc,contents}=await streams(await exportDrawing(sampleProject(),'ground','map','A3',100))
    const page=doc.getPages()[0]
    expect(page.getWidth()).toBeCloseTo(420*MM_TO_PT,6)
    expect(page.getHeight()).toBeCloseTo(297*MM_TO_PT,6)
    expect(doc.getPageCount()).toBe(2)
    // The bar begins at x=48pt and ends exactly 100 physical millimetres later.
    expect(contents).toContain('48 126 m')
    const barEnd=contents.match(/([\d.]+) 126 l/g)?.map(v=>Number(v.split(' ')[0]))??[]
    expect(barEnd.some(x=>Math.abs(x-(48+100*MM_TO_PT))<1e-8)).toBe(true)
    // 24 m model first wall at 1:100 must occupy exactly 240 mm on the sheet.
    const wallLines=[...contents.matchAll(/([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l/g)]
    expect(wallLines.some(m=>Math.abs(Math.abs(Number(m[3])-Number(m[1]))-240*MM_TO_PT)<1e-8)).toBe(true)
  })
  it('rejects a fixed scale that cannot fit instead of silently changing scale',async()=>{
    await expect(exportDrawing(sampleProject(),'ground','map','A4',50)).rejects.toThrow('does not fit')
    expect((await streams(await exportDrawing(sampleProject(),'ground','map','A4','fit'))).doc.getPageCount()).toBeGreaterThanOrEqual(2)
  })
  it('exports a blank measuring list for unknown walls and a suggested diagonal',async()=>{
    const project=createProject();project.buildings[0].floors[0].measurements=[]
    const {doc,contents}=await streams(await exportDrawing(project,'ground','measuring','A3',100))
    expect(doc.getPageCount()).toBe(2)
    // Helvetica strings are hex-encoded; field blanks remain encoded as underscores.
    expect(contents).toContain('5F5F5F5F')
  })
  it('refuses unsupported PDF scripts instead of dropping machine names',async()=>{
    const project=sampleProject();project.name='कारखाना';project.info.factoryName=project.name
    await expect(exportDrawing(project,'ground','map','A3',100)).rejects.toThrow('Hindi drawing export')
  })
  it('resolves marking positions against a rotated, translated reference wall',()=>{
    const project=sampleProject(),floor=project.buildings[0].floors[0],item=project.options[0].layouts.ground.items[0]
    floor.corners=[{id:'A',x:100,y:200,square:'yes'},{id:'B',x:100,y:10200,square:'yes'},{id:'C',x:-7900,y:10200,square:'yes'}]
    expect(markingPosition({...item,x:-2900,y:2200,angle:180},floor)).toEqual({x:2000,y:3000,angle:90})
  })
})
describe('table and CAD exports',()=>{
  it('exports a CAD hole and the production flow on separate layers without flattening the outline',async()=>{
    const project=productionLineProject(),layout=project.options[0].layouts.ground,mixer=layout.items[0]
    const card=project.types.find(type=>type.id===mixer.typeId)!
    const frame=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
    card.footprint=[{outer:frame(0,0,card.length,card.width),holes:[frame(250,200,500,400)]}]
    const dxf=exportDxf(project,'ground')
    expect(dxf).toContain(`10\r\n${mixer.x+250}\r\n20\r\n${mixer.y+200}`)
    const entities=dxf.split('0\r\nLWPOLYLINE\r\n').slice(1)
    expect(entities.some(entity=>entity.startsWith('100\r\nAcDbEntity\r\n8\r\nMATERIAL_FLOW\r\n'))).toBe(true)
    expect(entities.some(entity=>entity.startsWith('100\r\nAcDbEntity\r\n8\r\nFLOOR_MARKINGS\r\n'))).toBe(true)
    expect((await streams(await exportDrawing(project,'ground','map','A3','fit'))).doc.getPageCount()).toBe(3)
  })
  it('quotes CSV cells and neutralizes formulas without changing numeric dimensions',()=>{
    const project=sampleProject(),item=project.options[0].layouts.ground.items[0]
    item.label='=HYPERLINK("https://example.com")\nMachine';project.types[0].name='  +SUM(1,2)'
    const csv=exportCsv(project,'ground')
    expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")\nMachine"')
    expect(csv).toContain('"\'  +SUM(1,2)"')
    expect(csv).toContain('"2500","1000","1400","2000","2500"')
  })
  it('exports original millimetre coordinates, rotated footprints, and layers',()=>{
    const project=sampleProject(),item=project.options[0].layouts.ground.items[0];item.angle=90
    const dxf=exportDxf(project,'ground')
    expect(dxf).toContain('$INSUNITS\r\n70\r\n4')
    expect(dxf).toContain('10\r\n2000\r\n20\r\n2500')
    expect(dxf).toContain('10\r\n2000\r\n20\r\n5000')
    expect(dxf).toContain('10\r\n1000\r\n20\r\n5000')
    expect(dxf).toContain('MACHINES_NEW');expect(dxf).toContain('WORKING_SPACE');expect(dxf).toContain('OPENINGS')
    expect(dxf.endsWith('0\r\nEOF\r\n')).toBe(true)
  })
})
