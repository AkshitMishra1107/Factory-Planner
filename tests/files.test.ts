import { expect, it } from 'vitest'
import { sampleProject } from '../data/sample'
import { decodeProject, encodeProject, parseProject } from '../src/core/files'
it('reopens a .factory archive with identical project data', () => {
  const project = sampleProject()
  expect(decodeProject(encodeProject(project))).toEqual(JSON.parse(JSON.stringify(project)))
})
it('upgrades saved v1 mesh cards to projected footprints and writes them as v2',()=>{
  const project=sampleProject(),type=project.types[0]
  type.cadMesh={vertices:[0,0,0,2500,0,0,0,1400,1000],indices:[0,1,2]}
  const reopened=decodeProject(encodeProject(project))
  expect(reopened.schemaVersion).toBe(2)
  expect(reopened.types[0].footprint).toEqual([{outer:[{x:0,y:0},{x:2500,y:0},{x:0,y:1000}],holes:[]}])
  expect(type.footprint).toBeUndefined()
})
it('removes dangling material links when a connected machine is deleted',async()=>{
  const {applyCommand}=await import('../src/core/commands')
  const project=sampleProject(),layout=project.options[0].layouts.ground
  const [source,destination]=layout.items
  const linked=applyCommand(project,{type:'put-flow',floorId:'ground',link:{id:'link',from:{kind:'item',id:source.id},to:{kind:'item',id:destination.id}}})
  expect(()=>parseProject(linked)).not.toThrow()
  const deleted=applyCommand(linked,{type:'remove-item',floorId:'ground',id:source.id})
  expect(deleted.options[0].layouts.ground.flows).toEqual([])
  expect(linked.options[0].layouts.ground.flows).toHaveLength(1)
})
it('refuses invalid dimensions, missing references, newer versions and broken archives', () => {
  const project = sampleProject()
  expect(() => parseProject({ ...project, schemaVersion: 99 })).toThrow('different version')
  project.types[0].length = -1
  expect(() => parseProject(project)).toThrow('invalid')
  expect(() => decodeProject(new Uint8Array([1,2,3]))).toThrow()
  const bad = sampleProject(); bad.options[0].layouts.ground.items[0].typeId = 'missing'
  expect(() => parseProject(bad)).toThrow('missing')
})
