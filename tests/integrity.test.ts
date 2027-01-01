import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { sampleProject } from '../data/sample'
import { applyCommand } from '../src/core/commands'
import { decodeProject, encodeProject, parseProject } from '../src/core/files'
import { footprintInside, isSimplePolygon } from '../src/core/geometry'
import { solveMeasurements } from '../src/core/solver'
import type { Corner, Measurement } from '../src/core/model'

describe('geometry and command integrity', () => {
  it('rejects nonfinite corners and a wall that doubles back', () => {
    expect(isSimplePolygon([{ x:0,y:0 },{ x:NaN,y:0 },{ x:0,y:1000 }])).toBe(false)
    expect(isSimplePolygon([{x:0,y:0},{x:1000,y:0},{x:500,y:0},{x:500,y:1000},{x:0,y:1000}])).toBe(false)
  })
  it('does not bridge a U-shaped notch through boundary vertices', () => {
    const boundary = [[0,0],[1000,0],[1000,1000],[700,1000],[700,300],[300,300],[300,1000],[0,1000]].map(([x,y])=>({x,y}))
    const bridge = [[100,300],[900,300],[900,1000],[100,1000]].map(([x,y])=>({x,y}))
    expect(footprintInside(bridge,boundary)).toBe(false)
    expect(footprintInside([[0,0],[300,0],[300,300],[0,300]].map(([x,y])=>({x,y})),boundary)).toBe(true)
  })
  it('refuses a floor correction that strands a machine and leaves the original untouched', () => {
    const p = sampleProject(), floor = p.buildings[0].floors[0]
    const corners = floor.corners.map(c=>({...c,x:c.x*.5}))
    expect(()=>applyCommand(p,{type:'set-floor',floor:{...floor,corners,openings:[]}})).toThrow('outside')
    expect(p.buildings[0].floors[0].corners[1].x).toBe(24000)
  })
  it('refuses a card edit that pushes any placed copy outside the floor', () => {
    const p = sampleProject(), card = p.types.find(t=>t.id==='builtin-0-0')!
    expect(()=>applyCommand(p,{type:'put-type',object:{...card,length:100000}})).toThrow('outside')
    expect(card.length).toBe(2500)
    expect(()=>applyCommand(p,{type:'put-type',object:{...card,length:NaN}})).toThrow('valid numbers')
  })
  it('refuses invalid command references and duplicate option identifiers', () => {
    const p = sampleProject()
    expect(()=>applyCommand(p,{type:'duplicate-option',id:p.activeOptionId,name:'Copy'})).toThrow('already exists')
    expect(()=>applyCommand(p,{type:'activate-option',id:'missing'})).toThrow('not found')
    expect(()=>applyCommand(p,{type:'rename',name:'   '})).toThrow('project name')
  })
})
describe('project import integrity', () => {
  it('does not silently discard attachments when opening or saving an asset bundle', () => {
    const p = sampleProject()
    p.assets.push({id:'photo',kind:'image',path:'assets/photo.png'})
    expect(()=>encodeProject(p)).toThrow('assets yet')
    const archive = zipSync({'project.json':strToU8(JSON.stringify(sampleProject())),'assets/photo.png':new Uint8Array([1,2,3])})
    expect(()=>decodeProject(archive)).toThrow('asset bundles')
  })
  it('rejects openings longer than their wall, invalid area outlines and missing anchor references', () => {
    const opening = sampleProject(); opening.buildings[0].floors[0].openings[0].width=30000
    expect(()=>parseProject(opening)).toThrow('does not fit')
    const area = sampleProject(); area.options[0].layouts.ground.areas[0].outline=[{x:0,y:0},{x:1000,y:1000},{x:0,y:1000},{x:1000,y:0}]
    expect(()=>parseProject(area)).toThrow('outline')
    const anchor = sampleProject(); anchor.options[0].layouts.ground.items[0].anchors=[{refId:'missing',distance:100}]
    expect(()=>parseProject(anchor)).toThrow('anchored')
  })
})
describe('measurement validation and performance evidence', () => {
  it('rejects negative split parts, duplicate identifiers and nonfinite sketches', () => {
    const corners = sampleProject().buildings[0].floors[0].corners
    expect(solveMeasurements(corners,[{id:'m',from:'A',to:'B',parts:[25000,-1000]}]).ok).toBe(false)
    expect(solveMeasurements(corners.map(c=>({...c,id:'same'})),[]).ok).toBe(false)
    expect(solveMeasurements(corners.map((c,i)=>({...c,x:i===1?NaN:c.x})),[]).ok).toBe(false)
  })
  it('solves a fully measured 100-corner outline and reports elapsed time', () => {
    const count=100
    const corners:Corner[]=Array.from({length:count},(_,i)=>({id:`C${i}`,x:Math.cos(i/count*Math.PI*2)*15000,y:Math.sin(i/count*Math.PI*2)*15000,square:'no'}))
    const measurements:Measurement[]=corners.map((c,i)=>({id:`W${i}`,from:c.id,to:corners[(i+1)%count].id,parts:[Math.hypot(c.x-corners[(i+1)%count].x,c.y-corners[(i+1)%count].y)]}))
    for(let i=2;i<count-1;i++)measurements.push({id:`D${i}`,from:corners[0].id,to:corners[i].id,parts:[Math.hypot(corners[0].x-corners[i].x,corners[0].y-corners[i].y)]})
    const start=performance.now()
    const result=solveMeasurements(corners.map(c=>({...c,x:c.x*1.002,y:c.y*.998})),measurements)
    const elapsed=performance.now()-start
    console.info(`100-corner solver evidence: ${elapsed.toFixed(1)} ms, ${result.iterations} iterations`)
    expect(result.ok).toBe(true)
    expect(result.needsDiagonal).toBe(false)
    expect(Object.values(result.residuals).every(v=>Math.abs(v)<1)).toBe(true)
    expect(isSimplePolygon(result.corners)).toBe(true)
  })
})
