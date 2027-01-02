import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Floor, Item, Layout, ObjectType, Point, Project } from '../core/model'
import { areaM2, distance, itemFootprint, itemOutline, machineAreaM2, signedArea } from '../core/geometry'
import { arrowHead, resolveMaterialLink } from '../core/flow'

export const MM_TO_PT = 72 / 25.4
export type DrawingKind = 'map' | 'measuring' | 'marking'
export type DrawingScale = 'fit' | 50 | 100 | 200 | 500
const ink = rgb(.14, .19, .27), muted = rgb(.39, .45, .54), blue = rgb(.19, .39, .85), rule = rgb(.79, .83, .88)
const paperMm = { A4: [297, 210], A3: [420, 297] } as const

function context(project: Project, floorId: string): { floor: Floor; layout: Layout; types: Map<string, ObjectType>; optionName: string } {
  const floor = project.buildings.flatMap(b => b.floors).find(f => f.id === floorId)
  const option = project.options.find(o => o.id === project.activeOptionId)
  const layout = option?.layouts[floorId]
  if (!floor || !layout || !option) throw new Error('Choose a valid floor and plan option before exporting.')
  if (floor.corners.length < 3 || !floor.corners.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw new Error('The building outline is invalid.')
  const types = new Map(project.types.map(t => [t.id, t]))
  if (layout.items.some(i => !types.has(i.typeId))) throw new Error('A placed machine has no machine card.')
  return { floor, layout, types, optionName: option.name }
}

/** Returns coordinates along A-B and its perpendicular, in whole millimetres. */
export function markingPosition(item: Item, floor: Floor): { x: number; y: number; angle: number } {
  const a = floor.corners[0], b = floor.corners[1], len = distance(a, b)
  if (!len) throw new Error('The first reference wall has no length.')
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len
  return { x: Math.round((item.x - a.x) * ux + (item.y - a.y) * uy), y: Math.round(-(item.x - a.x) * uy + (item.y - a.y) * ux), angle: +(((item.angle - Math.atan2(uy, ux) * 180 / Math.PI) % 360 + 360) % 360).toFixed(3) }
}

function fitText(text: string, font: PDFFont, size: number, width: number): string {
  // Do not silently replace unsupported scripts. Hindi requires an embedded shaping font.
  try { font.encodeText(text) } catch { throw new Error('This PDF build supports English and Latin text. Hindi drawing export is not available yet. Rename unsupported labels or export CSV/DXF.') }
  if (font.widthOfTextAtSize(text, size) <= width) return text
  let cut = text
  while (cut.length && font.widthOfTextAtSize(`${cut}...`, size) > width) cut = cut.slice(0, -1)
  return `${cut}...`
}
function text(page: PDFPage, font: PDFFont, value: string, x: number, y: number, size = 9, width = Infinity, color = ink): void {
  page.drawText(fitText(value.replace(/[\r\n\t]/g, ' '), font, size, width), { x, y, size, font, color })
}
function line(page: PDFPage, a: Point, b: Point, thickness = .6, color = ink, dashed = false): void {
  page.drawLine({ start: a, end: b, thickness, color, ...(dashed ? { dashArray: [3, 3] } : {}) })
}
export async function exportDrawing(project: Project, floorId: string, kind: DrawingKind, paper: 'A4' | 'A3', scale: DrawingScale): Promise<Uint8Array> {
  const { floor, layout, types, optionName } = context(project, floorId)
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const width = paperMm[paper][0] * MM_TO_PT, height = paperMm[paper][1] * MM_TO_PT
  const title = kind === 'map' ? 'Factory map' : kind === 'measuring' ? 'Measuring sheet' : 'Machine marking sheet'
  doc.setTitle(`${project.name} - ${title}`); doc.setAuthor(project.info.drawnBy || 'LayoutLab'); doc.setCreator('LayoutLab')
  const minX = Math.min(...floor.corners.map(p => p.x)), maxX = Math.max(...floor.corners.map(p => p.x))
  const minY = Math.min(...floor.corners.map(p => p.y)), maxY = Math.max(...floor.corners.map(p => p.y))
  const wallPad = Math.max(230, ...floor.walls.map(w => w.thickness))
  const modelWidth = maxX - minX + 2 * wallPad, modelHeight = maxY - minY + 2 * wallPad
  const mapBox = { x: 48, y: 184, width: width - 96, height: height - 284 }
  const fit = Math.min((mapBox.width - 74) / modelWidth, (mapBox.height - 60) / modelHeight)
  const factor = scale === 'fit' ? fit : MM_TO_PT / scale
  if (!(factor > 0) || modelWidth * factor + 74 > mapBox.width + .01 || modelHeight * factor + 60 > mapBox.height + .01) throw new Error(`The building does not fit ${paper} at 1:${scale}. Choose a larger sheet, a smaller scale, or Fit. Tiled printing is not available yet.`)
  const ratio = MM_TO_PT / factor
  const scaleText = scale === 'fit' ? `Fit (approximately 1:${ratio.toFixed(1)})` : `1:${scale}`
  const transform = (p: Point): Point => ({ x: mapBox.x + (mapBox.width - (maxX - minX) * factor) / 2 + (p.x - minX) * factor, y: mapBox.y + (mapBox.height + (maxY - minY) * factor) / 2 - (p.y - minY) * factor })
  const pages: PDFPage[] = []
  const makePage = (subtitle: string) => {
    const page = doc.addPage([width, height]); pages.push(page)
    text(page, bold, project.info.factoryName || project.name, 36, height - 42, 18, width - 72)
    text(page, font, `${subtitle} | ${floor.name} | ${optionName}`, 36, height - 62, 10, width - 72, muted)
    line(page, { x: 36, y: height - 76 }, { x: width - 36, y: height - 76 }, .8, rule)
    return page
  }
  const page = makePage(title)
  text(page, font, `${scaleText} | Inside-face dimensions | ${areaM2(floor.corners).toFixed(2)} m2`, 48, height - 94, 8, width - 96, muted)

  // Stroke each wall outwards, so the inside face remains exactly on the model line.
  const orientation = Math.sign(signedArea(floor.corners)) || 1
  for (const wall of floor.walls) {
    const a = floor.corners.find(c => c.id === wall.a), b = floor.corners.find(c => c.id === wall.b)
    if (!a || !b) continue
    const len = distance(a, b); if (!len) continue
    const offset = wall.inner ? 0 : wall.thickness / 2
    const outward = { x: (b.y - a.y) / len * orientation, y: -(b.x - a.x) / len * orientation }
    const centerA = { x: a.x + outward.x * offset, y: a.y + outward.y * offset }, centerB = { x: b.x + outward.x * offset, y: b.y + outward.y * offset }
    line(page, transform(centerA), transform(centerB), Math.max(.7, wall.thickness * factor), muted)
    for (const opening of floor.openings.filter(o => o.wallId === wall.id)) {
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len
      const from = { x: centerA.x + ux * opening.offset, y: centerA.y + uy * opening.offset }, to = { x: centerA.x + ux * (opening.offset + opening.width), y: centerA.y + uy * (opening.offset + opening.width) }
      line(page, transform(from), transform(to), Math.max(.9, wall.thickness * factor + .2), rgb(1, 1, 1))
      line(page, transform(from), transform(to), .5, blue, true)
    }
  }
  for (const c of floor.columns) {
    const p = transform({ x: c.x, y: c.y + c.depth })
    if (c.shape === 'round') page.drawEllipse({ x: p.x + c.width * factor / 2, y: p.y + c.depth * factor / 2, xScale: c.width * factor / 2, yScale: c.depth * factor / 2, color: muted })
    else page.drawRectangle({ x: p.x, y: p.y, width: c.width * factor, height: c.depth * factor, color: muted })
  }
  const dimLabels = floor.walls.filter(w => !w.inner).map(w => {
    const a = floor.corners.find(c => c.id === w.a)!, b = floor.corners.find(c => c.id === w.b)!
    const len = distance(a, b), center = transform({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    const outward = { x: (b.y - a.y) / len * orientation, y: (b.x - a.x) / len * orientation }
    const p = { x: center.x + outward.x * (wallPad * factor + 18), y: center.y + outward.y * (wallPad * factor + 18) }
    const measured = floor.measurements.find(m => (m.from === a.id && m.to === b.id) || (m.from === b.id && m.to === a.id))
    return { a, b, p, vertical: Math.abs(b.y - a.y) > Math.abs(b.x - a.x), label: measured ? `${measured.parts.reduce((sum, v) => sum + v, 0).toLocaleString('en-US')} mm` : `~${Math.round(len).toLocaleString('en-US')} mm`, known: !!measured }
  })
  for (const d of dimLabels) {
    const label = kind === 'measuring' ? `${d.a.id}-${d.b.id}: __________ mm` : d.label
    const labelWidth = Math.min(140, font.widthOfTextAtSize(label, 8) + 10)
    if (d.vertical) page.drawText(fitText(label, font, 8, labelWidth), { x: d.p.x + 3, y: d.p.y - font.widthOfTextAtSize(label, 8) / 2, size: 8, font, color: muted, rotate: degrees(90) })
    else text(page, font, label, d.p.x - labelWidth / 2 + 5, d.p.y, 8, labelWidth - 8, muted)
  }
  for (const corner of floor.corners) {
    const p = transform(corner)
    text(page, bold, corner.id, p.x + 4, p.y + 5, 8, 48, blue)
    if (corner.square === 'assumed') {
      line(page, { x: p.x + 10, y: p.y - 2 }, { x: p.x + 10, y: p.y - 10 }, .5, muted, true)
      line(page, { x: p.x + 10, y: p.y - 10 }, { x: p.x + 2, y: p.y - 10 }, .5, muted, true)
    }
  }
  if (kind !== 'measuring') {
    for (const area of layout.areas) {
      const outline = area.outline.map(transform)
      for (let i = 0; i < outline.length; i++) line(page, outline[i], outline[(i + 1) % outline.length], area.purpose ? .7 : .35, area.purpose ? blue : rule, true)
      text(page, font, area.name, Math.min(...outline.map(p=>p.x))+3, Math.max(...outline.map(p=>p.y))-10, 7, 115, muted)
    }
    for (const path of layout.paths) {
      for (let i = 1; i < path.points.length; i++) line(page, transform(path.points[i - 1]), transform(path.points[i]), path.kind === 'walkway' ? .7 : 1, path.kind === 'walkway' ? rule : blue, true)
    }
    layout.items.forEach((item, i) => {
      const type = types.get(item.typeId)!, footprint = itemFootprint(item,type)
      const color = item.status === 'new' ? blue : item.status === 'removing' ? muted : ink
      for(const region of footprint)for(const ring of [region.outer,...region.holes]){
        const outline=ring.map(transform)
        for(let j=0;j<outline.length;j++)line(page,outline[j],outline[(j+1)%outline.length],.7,color,item.status==='new'||item.status==='removing')
      }
      const outline=footprint.reduce((a,b)=>areaM2(a.outer)>=areaM2(b.outer)?a:b).outer.map(transform)
      const center = { x: outline.reduce((sum, p) => sum + p.x, 0) / outline.length, y: outline.reduce((sum, p) => sum + p.y, 0) / outline.length }
      const number = String(i + 1); text(page, bold, number, center.x - bold.widthOfTextAtSize(number, 7) / 2, center.y - 2.5, 7, 24, color)
      if (kind === 'marking') {
        const p = transform(item), a = floor.corners[0], b = floor.corners[1], len = distance(a,b)
        const ux = (b.x-a.x)/len, uy = (b.y-a.y)/len, position = markingPosition(item,floor)
        line(page, transform({ x:a.x+ux*position.x, y:a.y+uy*position.x }), p, .35, rule, true)
        line(page, transform({ x:a.x-uy*position.y, y:a.y+ux*position.y }), p, .35, rule, true)
      }
    })
    for(const link of layout.flows??[]){
      const route=resolveMaterialLink(layout,types,link)
      if(!route)continue
      const points=route.points.map(transform),head=arrowHead(points,5)
      for(let i=1;i<points.length;i++)line(page,points[i-1],points[i],1,blue)
      if(head){line(page,head[0],head[1],1,blue);line(page,head[1],head[2],1,blue)}
    }
  }
  text(page, font, kind === 'measuring' ? 'Measure inside face to inside face. Blank boxes are for site readings; dashed corners are assumed square.' : 'Solid: existing  |  Dashed blue: new  |  Dashed grey: removing  |  Numbers refer to the machine table.', 48, 160, 8, width - 96, muted)

  // Tables are separate pages: no map shrinking or labels disappearing to fit a schedule.
  if (kind === 'measuring') {
    const rows = dimLabels.map(d => [`${d.a.id}-${d.b.id}`, d.known ? 'Confirm wall length' : 'Wall length needed', '________________ mm', 'Inside faces'])
    for (const m of floor.measurements) if (!floor.walls.some(w => (w.a === m.from && w.b === m.to) || (w.a === m.to && w.b === m.from))) rows.push([`${m.from}-${m.to}`, 'Confirm diagonal', '________________ mm', 'Corner to corner'])
    if (floor.corners.length > 3 && !floor.measurements.some(m => !floor.walls.some(w => (w.a === m.from && w.b === m.to) || (w.a === m.to && w.b === m.from)))) rows.push([`${floor.corners[0].id}-${floor.corners[2].id}`, 'Suggested diagonal', '________________ mm', 'Replaces an assumed angle'])
    drawTable('Site measuring list', ['Between', 'Measurement', 'Site reading', 'Reference'], rows, [70, 140, 150, width - 432])
  } else {
    const rows = layout.items.map((item, i) => {
      const type = types.get(item.typeId)!, position = markingPosition(item, floor)
      return kind === 'marking'
        ? [String(i + 1), item.label, `${position.x}`, `${position.y}`, `${position.angle}`, item.status]
        : [String(i + 1), item.label, `${type.length} x ${type.width}`, type.powerKw === undefined ? 'Not entered' : `${type.powerKw}`, item.status]
    })
    if (kind === 'marking') drawTable(`Reference: corner ${floor.corners[0].id}; X along ${floor.corners[0].id}-${floor.corners[1].id}; Y perpendicular`, ['No.', 'Machine datum', 'X (mm)', 'Y (mm)', 'Angle (deg)', 'Status'], rows, [32, width - 400, 80, 80, 72, 64])
    else {
      drawTable('Machine schedule', ['No.', 'Machine', 'Length x width (mm)', 'Power (kW)', 'Status'], rows, [32, width - 416, 150, 98, 64])
      const links=(layout.flows??[]).flatMap(link=>{
        const route=resolveMaterialLink(layout,types,link)
        return route?[[route.fromLabel,route.toLabel,link.label??'',`${Math.round(route.distance)} mm`]]:[]
      })
      if(links.length)drawTable('Material flow schedule',['From','To','Material or step','Route distance'],links,[(width-172)/3,(width-172)/3,(width-172)/3,100])
    }
  }
  pages.forEach((p, i) => footer(p, i + 1, pages.length))
  return doc.save({ useObjectStreams: false })

  function drawTable(subtitle: string, headings: string[], rows: string[][], widths: number[]) {
    let tablePage: PDFPage, y: number
    const begin = () => {
      tablePage = makePage(subtitle)
      y = height - 108
      tablePage.drawRectangle({ x: 36, y: y - 6, width: width - 72, height: 25, color: rgb(.94, .96, .98) })
      let x = 42; headings.forEach((heading, i) => { text(tablePage, bold, heading, x, y + 3, 8, widths[i] - 10); x += widths[i] }); y -= 27
    }
    begin()
    if (!rows.length) text(tablePage!, font, 'No machines on this floor.', 42, y!, 9)
    for (const row of rows) {
      if (y! < 176) begin()
      let x = 42
      row.forEach((value, i) => { text(tablePage!, font, value, x, y!, 8, widths[i] - 10); x += widths[i] })
      line(tablePage!, { x: 36, y: y! - 9 }, { x: width - 36, y: y! - 9 }, .35, rule)
      y! -= 24
    }
    if (kind === 'marking') text(tablePage!, font, 'Datum is the machine card origin. Positive Y is perpendicular to the first wall. Check reference directions on site.', 42, 151, 8, width - 84, muted)
  }
  function footer(p: PDFPage, pageNumber: number, total: number) {
    const barX = 48, barY = 126, barLength = 100 * MM_TO_PT
    line(p, { x: barX, y: barY }, { x: barX + barLength, y: barY }, 1, ink)
    for (const tick of [0, 50, 100]) line(p, { x: barX + tick * MM_TO_PT, y: barY - 3 }, { x: barX + tick * MM_TO_PT, y: barY + 3 }, .7, ink)
    text(p, font, '100 mm print check - print at actual size / 100%', barX, 112, 8, 360, muted)
    p.drawRectangle({ x: 36, y: 24, width: width - 72, height: 68, borderColor: rule, borderWidth: .7 })
    if (project.info.address || project.info.occupier) text(p, font, `Address: ${project.info.address || '________________'} | Occupier: ${project.info.occupier || '________________'}`, 46, 83, 6, width - 92, muted)
    text(p, bold, title, 46, project.info.address || project.info.occupier ? 68 : 74, 11, width / 2 - 60)
    text(p, font, `${floor.name} | ${optionName} | ${scaleText}`, 46, 56, 8, width / 2 - 50, muted)
    text(p, font, `Drawn by: ${project.info.drawnBy || '________________'}`, 46, 40, 8, width / 2 - 50, muted)
    const right = width * .57
    text(p, font, `Revision: ${project.revisions.at(-1)?.number ?? 0}    Date: ${new Date().toISOString().slice(0, 10)}`, right, 74, 8, width - right - 46)
    text(p, font, `Sheet ${pageNumber} of ${total}    Paper: ${paper} landscape`, right, 56, 8, width - right - 46, muted)
    text(p, font, 'Checked / signed: ____________________', right, 40, 8, width - right - 46, muted)
  }
}

function csvCell(value: string | number | undefined): string {
  if (value === undefined) return ''
  const raw = String(value)
  const safe = typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replace(/"/g, '""')}"`
}
export function exportCsv(project: Project, floorId: string): string {
  const { floor, layout, types } = context(project, floorId)
  const rows: (string | number | undefined)[][] = [['No.','Name','Type','Length (mm)','Width (mm)','Height (mm)','X (mm)','Y (mm)','Angle (deg)','Power (kW)','Weight (kg)','Footprint (m2)','Status','Floor']]
  layout.items.forEach((item, i) => {
    const type = types.get(item.typeId)!, pos = markingPosition(item, floor)
    rows.push([i + 1,item.label,type.name,type.length,type.width,type.height,pos.x,pos.y,pos.angle,type.powerKw,type.weightKg,+machineAreaM2(type).toFixed(4),item.status,floor.name])
  })
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** Millimetre DXF with the model's original XY coordinate frame. */
export function exportDxf(project: Project, floorId: string): string {
  const { floor, layout, types } = context(project, floorId)
  const output: string[] = []
  const pair = (code: number, value: string | number) => { output.push(String(code), String(value)) }
  const clean = (value: string) => value.replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, 255)
  const n = (value: number) => Number(value.toFixed(6))
  const polyline = (points: Point[], layer: string, closed = true) => {
    pair(0,'LWPOLYLINE'); pair(100,'AcDbEntity'); pair(8,layer); pair(100,'AcDbPolyline'); pair(90,points.length); pair(70,closed ? 1 : 0)
    points.forEach(p => { pair(10,n(p.x)); pair(20,n(p.y)) })
  }
  const label = (value: string, p: Point, layer = 'TEXT', height = 180) => {
    pair(0,'TEXT'); pair(8,layer); pair(10,n(p.x)); pair(20,n(p.y)); pair(30,0); pair(40,height); pair(1,clean(value)); pair(50,0)
  }
  pair(0,'SECTION'); pair(2,'HEADER'); pair(9,'$ACADVER'); pair(1,'AC1015'); pair(9,'$INSUNITS'); pair(70,4); pair(9,'$MEASUREMENT'); pair(70,1); pair(0,'ENDSEC')
  const layers: [string,number][] = [['WALLS',7],['OPENINGS',4],['COLUMNS',8],['MACHINES_EXISTING',7],['MACHINES_NEW',5],['MACHINES_MOVING',3],['MACHINES_REMOVING',8],['WORKING_SPACE',30],['AREAS',9],['PATHS',4],['FOUNDATIONS',6],['POINTS',2],['TEXT',7],['MATERIAL_FLOW',5],['FLOOR_MARKINGS',4],['CAD_REFERENCE',8]]
  pair(0,'SECTION'); pair(2,'TABLES'); pair(0,'TABLE'); pair(2,'LAYER'); pair(70,layers.length)
  for (const [name,color] of layers) { pair(0,'LAYER'); pair(2,name); pair(70,0); pair(62,color); pair(6,'CONTINUOUS') }
  pair(0,'ENDTAB'); pair(0,'ENDSEC'); pair(0,'SECTION'); pair(2,'ENTITIES')
  for(const segment of floor.cadReference?.segments??[])polyline([segment.a,segment.b],'CAD_REFERENCE',false)
  for (const wall of floor.walls) {
    const a = floor.corners.find(c => c.id === wall.a), b = floor.corners.find(c => c.id === wall.b)
    if (!a || !b) continue
    polyline([a,b],'WALLS',false)
    const len = distance(a,b)
    if (!len) continue
    for (const o of floor.openings.filter(o => o.wallId === wall.id)) {
      const dx = (b.x-a.x)/len, dy = (b.y-a.y)/len
      polyline([{ x:a.x+dx*o.offset,y:a.y+dy*o.offset },{ x:a.x+dx*(o.offset+o.width),y:a.y+dy*(o.offset+o.width) }],'OPENINGS',false)
    }
  }
  for (const c of floor.columns) {
    if (c.shape === 'round') {
      pair(0,'CIRCLE'); pair(8,'COLUMNS'); pair(10,n(c.x+c.width/2)); pair(20,n(c.y+c.depth/2)); pair(30,0); pair(40,n(c.width/2))
      continue
    }
    const angle = c.angle*Math.PI/180
    polyline([{x:0,y:0},{x:c.width,y:0},{x:c.width,y:c.depth},{x:0,y:c.depth}].map(p=>({x:c.x+p.x*Math.cos(angle)-p.y*Math.sin(angle),y:c.y+p.x*Math.sin(angle)+p.y*Math.cos(angle)})),'COLUMNS')
  }
  for (const area of layout.areas) { polyline(area.outline,area.purpose?'FLOOR_MARKINGS':'AREAS'); label(area.name,area.outline[0]) }
  for (const path of layout.paths) polyline(path.points,'PATHS',false)
  for(const link of layout.flows??[]){
    const route=resolveMaterialLink(layout,types,link)
    if(!route)continue
    polyline(route.points,'MATERIAL_FLOW',false)
    const head=arrowHead(route.points,250)
    if(head)polyline(head,'MATERIAL_FLOW',false)
    if(link.label)label(link.label,route.points[0],'MATERIAL_FLOW',140)
  }
  layout.items.forEach((item,i) => {
    const type = types.get(item.typeId)!, layer = `MACHINES_${item.status.toUpperCase()}`
    for(const region of itemFootprint(item,type))for(const ring of [region.outer,...region.holes])polyline(ring,layer)
    polyline(itemOutline(item,type,true),'WORKING_SPACE'); label(`${i+1}. ${item.label}`,{x:item.x,y:item.y-250})
    const angle = item.angle*Math.PI/180
    const place = (p: Point): Point => ({x:item.x+p.x*Math.cos(angle)-p.y*Math.sin(angle),y:item.y+p.x*Math.sin(angle)+p.y*Math.cos(angle)})
    if (type.foundation) {
      const f=type.foundation
      polyline([{x:f.x,y:f.y},{x:f.x+f.length,y:f.y},{x:f.x+f.length,y:f.y+f.width},{x:f.x,y:f.y+f.width}].map(place),'FOUNDATIONS')
      label(`Depth ${f.depth} mm`,place({x:f.x,y:f.y}), 'FOUNDATIONS')
    }
    for (const point of type.points) {
      const p=place(point); pair(0,'POINT'); pair(8,'POINTS'); pair(10,n(p.x)); pair(20,n(p.y)); pair(30,n(item.z+point.z)); label(point.kind,p,'POINTS',100)
    }
  })
  for (const note of layout.notes) label(note.text,note)
  pair(0,'ENDSEC'); pair(0,'EOF')
  return output.join('\r\n')+'\r\n'
}
