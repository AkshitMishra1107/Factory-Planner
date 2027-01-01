import { expect, it } from 'vitest'
import { applyCommand } from '../src/core/commands'
import { sampleProject } from '../data/sample'
it('copies an option without changing its original items or the shared building', () => {
  const start = sampleProject(), fork = applyCommand(start, { type: 'duplicate-option', id: 'b', name: 'Option B' })
  const changed = applyCommand(fork, { type: 'update-item', floorId: 'ground', id: 'lathe-1', patch: { x: 3000 } })
  expect(changed.options[0].layouts.ground.items[0].x).toBe(2000)
  expect(changed.options[1].layouts.ground.items[0].x).toBe(3000)
  expect(changed.buildings).toBe(start.buildings)
})
it('prevents moving locked machines and leaving the building', () => {
  const start = sampleProject(), locked = applyCommand(start, { type: 'update-item', floorId: 'ground', id: 'lathe-1', patch: { locked: true } })
  expect(() => applyCommand(locked, { type: 'remove-item', floorId: 'ground', id: 'lathe-1' })).toThrow('Unlock')
  expect(() => applyCommand(start, { type: 'update-item', floorId: 'ground', id: 'lathe-1', patch: { x: -100 } })).toThrow('inside')
  expect(start.options[0].layouts.ground.items[0].x).toBe(2000)
})
