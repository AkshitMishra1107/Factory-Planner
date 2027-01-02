import type { ObjectType } from '../src/core/model'
export const groups = ['Machines', 'Storage & handling', 'Services', 'Safety & security', 'Office & welfare'] as const
type Preset = [string, number, number, number, number?]
const presets: Preset[][] = [
  [['Lathe',2500,1000,1400,7.5],['Milling machine',1800,1600,2200,11],['Drill press',600,500,1700,1.5],['Grinder',600,500,1200,2.2],['Hydraulic press',1500,1200,2500,15],['Welding table',2000,1000,850],['Compressor',1800,900,1500,7.5],['Pump',800,400,500,2.2],['Boiler',4000,2000,2500],['Furnace',2500,2000,2500],['Mixer',1500,1200,1800],['Oven',3000,1800,2000],['Filling machine',2500,1200,1900],['Packing machine',3000,1500,1800],['Conveyor',6000,800,900,1.5],['Cooling tunnel',4500,1200,1600,5.5]],
  [['Storage rack',2700,1100,4000],['Shelf',1200,500,2000],['Pallet',1200,1000,150],['Bin',600,400,300],['Tank',2000,2000,3000],['Silo',3000,3000,6000],['Forklift',2500,1200,2200],['Trolley',900,600,900]],
  [['Electrical panel',800,600,2000],['Transformer',1800,1400,1800],['Generator',3000,1200,1800],['Socket',150,60,100],['Light',1200,200,100],['Ceiling fan',1200,1200,400],['Exhaust fan',600,300,600],['Air conditioner',1000,250,320],['Drain',300,300,50],['Water point',150,100,150],['Air point',150,100,150]],
  [['Extinguisher',250,250,600],['Hose reel',700,300,700],['Alarm',120,60,120],['Exit sign',400,50,200],['First aid box',400,150,400],['Eyewash',500,500,1200],['Camera',150,150,120]],
  [['Desk',1400,700,750],['Chair',500,500,900],['Workbench',1800,750,900],['Locker',900,500,1800],['Table',1800,900,750],['Toilet',1500,900,2100],['Washbasin',600,450,850],['Person',500,300,1700],['Urinal',600,400,700],['Drinking water point',400,400,1200]],
]
export const categoryOf = (id: string): string => groups[Number(id.split('-')[1])] ?? 'My machines'
export const library: ObjectType[] = presets.flatMap((group, g) => group.map(([name,length,width,height,powerKw], i) => ({
  id: `builtin-${g}-${i}`, name, length, width, height, powerKw,
  space: { front: 600, back: 300, left: 300, right: 300 },
  mount: (name === 'Light' || name === 'Ceiling fan' ? 'ceiling' : ['Socket','Air conditioner','Exhaust fan','Camera','Exit sign'].includes(name) ? 'wall' : 'floor') as ObjectType['mount'],
  points: [], attachmentIds: [],
  ...(name==='Conveyor'?{appearance:'conveyor' as const}:name==='Cooling tunnel'?{appearance:'cabinet' as const}:{}),
})))
