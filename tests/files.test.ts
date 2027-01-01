import { expect, it } from 'vitest'
import { sampleProject } from '../data/sample'
import { decodeProject, encodeProject, parseProject } from '../src/core/files'
it('reopens a .factory archive with identical project data', () => {
  const project = sampleProject()
  expect(decodeProject(encodeProject(project))).toEqual(JSON.parse(JSON.stringify(project)))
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
