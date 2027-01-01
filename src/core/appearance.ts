import type { ObjectType } from './model'

export type Appearance = NonNullable<ObjectType['appearance']>
export const appearanceOptions: Record<Appearance, string> = {
  lathe: 'Lathe', mill: 'Mill or CNC enclosure', press: 'Press or drill', rack: 'Rack or shelving',
  bench: 'Table or workbench', tank: 'Tank or compressor', cabinet: 'Cabinet or equipment case', conveyor: 'Conveyor or line',
}

export function inferAppearance(name: string, description = ''): Appearance {
  const text = `${name} ${description}`.toLowerCase()
  if (/\b(lathe|turning)\b/.test(text)) return 'lathe'
  if (/\b(mill|milling|cnc|machining cent(?:er|re))\b/.test(text)) return 'mill'
  if (/\b(press|drill|grinder)\b/.test(text)) return 'press'
  if (/\b(rack|shelf|shelves|shelving)\b/.test(text)) return 'rack'
  if (/\b(table|bench|workbench|desk)\b/.test(text)) return 'bench'
  if (/\b(tank|silo|compressor|boiler|vessel|cylindrical)\b/.test(text)) return 'tank'
  if (/\b(conveyor|packer|packing|filling|roller line)\b/.test(text)) return 'conveyor'
  return 'cabinet'
}
