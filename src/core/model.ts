import type { Footprint } from './footprint'

export type Id = string; export type Mm = number;
export type Point = { x: Mm; y: Mm };
export type Line = { points: Point[]; width: Mm };
export type CadReference = { sourceName: string; boundaryLayer: string; segments: { a: Point; b: Point; layer: string }[] };
export type Project = {
  schemaVersion: number; id: Id; name: string; unit: 'metric' | 'imperial';
  info: { factoryName?: string; address?: string; occupier?: string; drawnBy?: string };
  site: Site; processFlow: ProcessFlow;
  buildings: Building[]; ties: Measurement[];   // distances between buildings
  options: PlanOption[]; activeOptionId: Id;
  types: ObjectType[]; revisions: Revision[]; assets: Asset[];
};
export type Site = { north: number; boundary: Point[]; roads: Line[]; drains: Line[];
  neighbours: { outline: Point[]; label: string }[];
  gates: { x: Mm; y: Mm; width: Mm }[] };
export type ProcessFlow = { description: string;
  nodes: { id: Id; kind: 'raw'|'step'|'intermediate'|'product';
           label: string; quantity?: string; x: number; y: number }[];
  links: { from: Id; to: Id }[] };
export type Building = { id: Id; name: string; x: Mm; y: Mm; angle: number;
  floors: Floor[]; roof: Roof;
  sectionLines: { id: Id; a: Point; b: Point; look: 'left'|'right' }[] };
export type Roof = { type: 'flat'|'single'|'double'; eaves: Mm; ridge: Mm;
  ridgeAlong: 'x'|'y'; parapet: Mm };
export type Floor = {
  id: Id; name: string; elevation: Mm; height: Mm;
  corners: Corner[]; walls: Wall[]; measurements: Measurement[];
  openings: Opening[]; columns: Column[]; stairs: Stair[];
  cadReference?: CadReference;
  backdrop?: Backdrop;
};
export type Corner = { id: Id; x: Mm; y: Mm; square: 'assumed' | 'yes' | 'no' };
export type Wall = { id: Id; a: Id; b: Id; thickness: Mm; height: Mm; inner: boolean };
export type Measurement = { id: Id; from: Id; to: Id; parts: Mm[] };
export type Opening = {
  id: Id; wallId: Id; kind: 'door' | 'shutter' | 'window' | 'ventilator';
  offset: Mm; width: Mm; height: Mm; sill: Mm;
  swing: 'left' | 'right' | 'none';
  openablePercent: number; isExit: boolean;
};
export type Column = { id: Id; x: Mm; y: Mm; shape: 'rect' | 'round';
  width: Mm; depth: Mm; angle: number };
export type Stair = { id: Id; kind: 'stair' | 'lift';
  fromFloorId: Id; toFloorId: Id; outline: Point[] };
export type Backdrop = { assetId: Id; x: Mm; y: Mm; mmPerPixel: number;
  angle: number; opacity: number };
export type PlanOption = { id: Id; name: string; layouts: Record<Id, Layout> };  // by floor id
export type Layout = { items: Item[]; areas: Area[]; paths: Path[];
  notes: Note[]; dimensions: Dimension[]; flows?: MaterialLink[] };
export type FlowEndpoint = { kind: 'item' | 'area'; id: Id };
export type MaterialLink = { id: Id; from: FlowEndpoint; to: FlowEndpoint; via?: Point[]; label?: string };
export type Area = { id: Id; name: string; outline: Point[];
  tags: ('hot' | 'cold' | 'clean' | 'hazardous')[];
  isRoom: boolean; maxWorkers?: number; purpose?: 'production' | 'staging' | 'packing' | 'storage' | 'dispatch' };
export type Path = { id: Id;
  kind: 'walkway'|'line'|'pipe'|'duct'|'cable'|'conveyor'|'route'|'drain'|'escape';
  points: (Point & { z: Mm })[]; width: Mm };
export type Note = { id: Id; x: Mm; y: Mm; text: string };
export type Dimension = { id: Id; from: Point; to: Point };
export type ObjectType = {
  id: Id; name: string; length: Mm; width: Mm; height?: Mm;
  outline?: Point[];
  footprint?: Footprint;
  appearance?: 'lathe' | 'mill' | 'press' | 'rack' | 'bench' | 'tank' | 'cabinet' | 'conveyor';
  cadMesh?: { vertices: number[]; indices: number[] };
  space: { front: Mm; back: Mm; left: Mm; right: Mm };
  mount: 'floor' | 'wall' | 'ceiling';
  points: { kind: 'power'|'water'|'air'|'gas'|'drain'|'exhaust'|'bolt';
            x: Mm; y: Mm; z: Mm; note?: string }[];
  foundation?: { length: Mm; width: Mm; depth: Mm; x: Mm; y: Mm; note?: string };
  powerKw?: number; weightKg?: number;
  photoId?: Id; modelAssetId?: Id; attachmentIds: Id[]; note?: string;
};
export type Item = {
  id: Id; typeId: Id; label: string; x: Mm; y: Mm; z: Mm; angle: number;
  anchors: { refId: Id; distance: Mm }[];   // walls or columns, max 2
  status: 'existing' | 'new' | 'moving' | 'removing'; locked: boolean;
};
export type Revision = { number: number; date: string; note: string; snapshotAssetId: Id };
export type Asset = { id: Id; kind: 'image'|'pdf'|'dxf'|'glb'|'step'|'snapshot'; path: string };

