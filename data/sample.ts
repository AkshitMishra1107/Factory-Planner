import type { Floor, Item, Layout, Project } from '../src/core/model'
import { library } from './library'
export const emptyLayout = (): Layout => ({ items: [], areas: [], paths: [], notes: [], dimensions: [] })
export function makeFloor(width = 24000, depth = 16000): Floor {
  const corners = [{ id: 'A', x: 0, y: 0 }, { id: 'B', x: width, y: 0 }, { id: 'C', x: width, y: depth }, { id: 'D', x: 0, y: depth }].map(p => ({ ...p, square: 'assumed' as const }))
  return { id: 'ground', name: 'Ground floor', elevation: 0, height: 4000, corners,
    walls: corners.map((p, i) => ({ id: `wall-${i}`, a: p.id, b: corners[(i + 1) % 4].id, thickness: 230, height: 4000, inner: false })),
    measurements: corners.map((p, i) => ({ id: `measure-${i}`, from: p.id, to: corners[(i + 1) % 4].id, parts: [i % 2 === 0 ? width : depth] })),
    openings: [], columns: [], stairs: [],
  }
}
export function createProject(name = 'Untitled factory', width = 24000, depth = 16000): Project {
  return { schemaVersion: 1, id: crypto.randomUUID(), name, unit: 'metric', info: { factoryName: name },
    site: { north: 0, boundary: [], roads: [], drains: [], neighbours: [], gates: [] }, processFlow: { description: '', nodes: [], links: [] },
    buildings: [{ id: 'building-1', name: 'Main shed', x: 0, y: 0, angle: 0, floors: [makeFloor(width, depth)], roof: { type: 'double', eaves: 4000, ridge: 5500, ridgeAlong: 'x', parapet: 0 }, sectionLines: [] }],
    ties: [], options: [{ id: 'option-a', name: 'Option A', layouts: { ground: emptyLayout() } }], activeOptionId: 'option-a',
    types: structuredClone(library), revisions: [], assets: [],
  }
}
export function sampleProject(): Project {
  const project = createProject('Precision Works')
  project.buildings[0].floors[0].openings = [{ id: 'entry', wallId: 'wall-2', kind: 'shutter', offset: 7000, width: 3000, height: 3000, sill: 0, swing: 'none', openablePercent: 100, isExit: true }]
  project.buildings[0].floors[0].columns = [6000,12000,18000].flatMap(x => [0,15600].map(y => ({ id: `column-${x}-${y}`, x, y, shape: 'rect' as const, width: 400, depth: 400, angle: 0 })))
  const layout = project.options[0].layouts.ground
  const add = (id: string, preset: string, label: string, x: number, y: number, angle = 0, status: Item['status'] = 'existing') => {
    layout.items.push({ id, typeId: preset, label, x, y, z: 0, angle, anchors: [], status, locked: false })
  }
  add('lathe-1','builtin-0-0','Lathe 01',2000,2500)
  add('lathe-2','builtin-0-0','Lathe 02',2000,6000)
  add('mill-1','builtin-0-1','Milling 01',7500,2500)
  add('mill-2','builtin-0-1','Milling 02',7500,6000,0,'new')
  add('press-1','builtin-0-4','Press 01',13000,2500)
  add('drill-1','builtin-0-2','Drill 01',16000,2800)
  add('grind-1','builtin-0-3','Grinder 01',16000,6000)
  add('bench-1','builtin-4-2','Assembly 01',13000,6000)
  add('rack-1','builtin-1-0','Raw materials',19700,2000)
  add('rack-2','builtin-1-0','Finished goods',19700,5500)
  add('pack-1','builtin-0-13','Packing 01',19000,12000,0,'new')
  add('compressor','builtin-0-6','Compressor',2500,13000)
  add('panel','builtin-2-0','Main panel',900,12000)
  layout.areas = [
    { id: 'production', name: 'Machining', outline: [{ x: 700, y: 1000 }, { x: 10700, y: 1000 }, { x: 10700, y: 8400 }, { x: 700, y: 8400 }], tags: [], isRoom: false },
    { id: 'assembly', name: 'Fabrication & assembly', outline: [{ x: 11700, y: 1000 }, { x: 17700, y: 1000 }, { x: 17700, y: 8400 }, { x: 11700, y: 8400 }], tags: [], isRoom: false },
    { id: 'storage', name: 'Storage', outline: [{ x: 18700, y: 1000 }, { x: 23300, y: 1000 }, { x: 23300, y: 8400 }, { x: 18700, y: 8400 }], tags: [], isRoom: false },
    { id: 'utilities', name: 'Utilities', outline: [{ x: 700, y: 10500 }, { x: 6500, y: 10500 }, { x: 6500, y: 14800 }, { x: 700, y: 14800 }], tags: [], isRoom: false },
    { id: 'packing', name: 'Packing & dispatch', outline: [{ x: 17700, y: 10500 }, { x: 23300, y: 10500 }, { x: 23300, y: 14800 }, { x: 17700, y: 14800 }], tags: [], isRoom: false },
  ]
  layout.paths = [{ id: 'walkway-1', kind: 'walkway', width: 1200, points: [{ x: 800, y: 9400, z: 0 }, { x: 23200, y: 9400, z: 0 }] }]
  return project
}
