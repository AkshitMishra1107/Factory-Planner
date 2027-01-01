# Factory Layout Planner: product, UI and build specification

Akshit Mishra · 26 December 2026

## 1. Evaluation of the idea

**The idea:** a desktop app that lets a factory with no CAD person turn a tape measure, a paper sketch and vendor sheets into an accurate factory map, plan machine positions on it and print what the floor team needs.

**Verdict:** sound and buildable. Drawing tools already exist, so the drawing is not the difference. The difference would be that a map is built from **measurements**, and ends in **marks on the floor**. No factory has confirmed the need yet.

### 1.1 Gaps found and how this design handles them

| Gap | Handling |
| --- | --- |
| Wall lengths alone do not fix a shape | Square corners assumed and shown; diagonals asked for |
| Tape readings never agree exactly | Small differences are spread out quietly |
| Inside or outside dimensions | All wall measurements are inside faces |
| Sheds in feet, machines in mm | Every field accepts either unit |
| More than one shed on a site | Each is drawn separately, then placed on the site |
| Measuring happens away from the computer | Printed measuring sheet |
| Machines already on the floor | Located by distances from two walls |
| Civil work needs foundations, bolts and services | Stored on each machine and printed on a civil sheet |
| Approval needs more than a machine layout | Site plan, elevations, sections and other sheets |
| Material movement is invisible | Route arrows with lengths |
| Total power load is unknown | Running total by floor and area |
| A machine may not pass the door | Door-fit note on each machine |
| Small offices have only A4 printers | Large maps print across tiled pages |
| Printers resize pages | A 100 mm check bar on every sheet |
| The plan changes after it is shared | Numbered revisions listing what moved |

### 1.2 Gaps that software cannot close

- Whether factories will use it instead of paper.
- Whether a signed drawing from a competent person is still needed.
- Whether anyone will pay.

Test these by watching at least three factory people make a map, using the first working build.

### 1.3 Features added

Measuring sheet, separate buildings, foundations and connection points, vendor sheet attached to a machine, marking sheet, approval drawing set, route arrows, power totals, door-fit note, tiled printing, revisions, machine list, and English or Hindi printouts.

### 1.4 Deliberately left out

Scores, compliance or approval checks, checking whether entered machine details are correct, curved walls, material flow analysis, AI, walkthrough, collaboration, vendor accounts and cost estimates. The app takes sizes as the user enters them.

## 2. Product

**User:** a factory owner, supervisor or in-house fitter who uses a computer but not CAD.

**Promise:** an accurate map and printouts the floor team can work from, plus a drawing set for factory plan approval.

**Principles**

1. Easy to build, edit and view without CAD knowledge.
2. The map follows the numbers the user enters.
3. Every function works offline.
4. Plain words: wall, corner, distance.
5. Every change can be undone.

**Platform:** Windows 10 and 11 desktop app, one user, no account.

## 3. Journeys

| Situation | Steps |
| --- | --- |
| Paper plan exists | Photograph, straighten, set scale, trace, confirm real lengths |
| No plan | Rough sketch, print measuring sheet, measure, type values, resolve doubts |
| Running factory | Map the building, add existing machines by distances |
| New machine coming | Make its card from the vendor sheet, place it, try options |
| Installation | Pick reference walls, print marking sheet |
| Something changed | Edit, issue a new revision, print what moved |

## 4. Interface

### 4.1 Main window

```
+------------------------------------------------------------------+
| File  Edit  View  Help | Undo Redo | Measure | Plan | 3D | Print |
+-------------+--------------------------------+-------------------+
| TOOLS       |                                | DETAILS           |
| or          |            MAP                 | of the selected   |
| MACHINES    |                                | thing             |
+-------------+--------------------------------+-------------------+
| Floor tabs | Option tabs | Unit | Zoom | Items to resolve        |
+------------------------------------------------------------------+
```

Minimum size 1280 × 720. Two main modes: **Measure** edits the building, **Plan** places things. In Plan mode the building is locked. This prevents moving a wall by accident.

| Mode | Left panel |
| --- | --- |
| Measure | Sketch, wall, door, window, column, stairs, distance, backdrop, add building |
| Plan | Add machine, my machines, built-in items, area, walkway, line, note, dimension |

### 4.2 Screens

| Screen | Contents |
| --- | --- |
| Start | New from sketch, from a picture, from measurements; open; recent; sample |
| New map | Name, units, floor height, wall thickness |
| Picture setup | Page choice, four-corner straighten, one known length, fade |
| Measuring list | Every needed distance, value box, status; next item highlighted on the map |
| Machine card | Sizes, photo, working space, points, power, weight, attachments, 2D preview |
| Marking setup | Reference corner and walls, machines to include, language |
| Print | Sheet type, paper, scale or fit, tiles, title block, preview |
| Revisions | List, note, compare with current |
| Settings | Units, grid, language, theme, autosave |
| Recovery and unsaved | Restore or discard; save, discard or cancel |

### 4.3 Visual language

| Meaning | Look |
| --- | --- |
| Measured | Solid line, black value |
| Assumed square | Dashed corner marker |
| Lengths that do not fit together | Red values |
| Overlap or outside building | Red hatch |
| Inside working space | Amber hatch |

Inter font, light and dark themes, one blue accent, text contrast to WCAG AA. Colour is always paired with a pattern or symbol.

### 4.4 Shortcuts

Ctrl+N, O, S, Z, Y, C, V, D as usual. M measure mode, P plan mode, A add machine, R rotate 90°, arrows nudge by 10 mm, Shift+arrows by 100 mm, F fit, 3 for the 3D view, Esc cancel, Delete remove, Enter accept a value and move to the next.

### 4.5 Default values

All are editable starting points, in mm.

| Setting | Default |
| --- | --- |
| Floor height | 4000 |
| Outer wall, inner wall thickness | 230, 115 |
| Door, shutter | 900 × 2100, 3000 × 3000 |
| Window, sill | 1500 × 1200, 900 |
| Column | 400 × 400 |
| Stair width, walkway width | 1200, 1200 |
| Pipe, duct, cable tray, conveyor width | 100, 400, 300, 600 |
| Wall item height, ceiling item | 1500, touching the ceiling |
| Working space | Front 600, sides and back 300 |
| Grid, snap | 500, 100 |
| Autosave, undo steps | 60 s, 200 |

## 5. Functions

### 5.1 Making the map

| Function | Behaviour | Edge cases |
| --- | --- | --- |
| Rough sketch | Click corners in any proportion, close the shape | Crossing walls are refused; walls are straight only |
| Picture backdrop | PNG, JPG or PDF page under the sketch | Never read automatically |
| Enter lengths | Click a wall or follow the measuring list | Long walls can be entered as several parts that add up |
| Corners | Square by default; mark as not square | Inside and outside corners both work |
| Diagonals | App names the two corners to measure | User may pick another pair or a column |
| Inner walls | Drawn between points on walls | Located by distance from a corner |
| Doors and windows | Distance from a corner plus width | Must fit the wall |
| Columns | Two distances, from walls or corners | Grid entry for repeated columns |
| Stairs and levels | Footprint linking two floors | Floors share a reference column or corner |
| Separate buildings | Draw each, then drag it on the site or enter three distances between corners | Three are needed to fix both position and angle |

### 5.2 Machines and objects

A **machine card** holds name, length, width, optional height, outline (rectangle, traced or from DXF), photo, working space per side, connection points (power, water, air, gas, drain, exhaust), bolt points, power, weight, attached vendor sheet and a note. Only name, length and width are required. Point positions are typed from the machine’s front left corner.

Objects mount on floor, wall or ceiling, so users can make their own fans, ACs, cameras or ducts. Cards are saved to a personal library and copied into each map that uses them.

**Built-in items,** all editable:

| Group | Items and default length × width × height in mm |
| --- | --- |
| Machines | Lathe 2500×1000×1400; mill 1800×1600×2200; drill 600×500×1700; grinder 600×500×1200; press 1500×1200×2500; welding table 2000×1000×850; compressor 1800×900×1500; pump 800×400×500; boiler 4000×2000×2500; furnace 2500×2000×2500; mixer 1500×1200×1800; oven 3000×1800×2000; filler 2500×1200×1900; packer 3000×1500×1800 |
| Storage and handling | Rack 2700×1100×4000; shelf 1200×500×2000; pallet 1200×1000×150; bin 600×400×300; tank 2000×2000×3000; silo 3000×3000×6000; forklift 2500×1200×2200; trolley 900×600×900 |
| Services | Panel 800×600×2000; transformer 1800×1400×1800; generator 3000×1200×1800; socket 150×60×100; light 1200×200×100; ceiling fan 1200×1200×400; exhaust fan 600×300×600; AC 1000×250×320; drain 300×300×50; water point and air point 150×100×150 |
| Safety and security | Extinguisher 250×250×600; hose reel 700×300×700; alarm 120×60×120; exit sign 400×50×200; first aid box 400×150×400; eyewash 500×500×1200; camera 150×150×120 |
| Office and welfare | Desk 1400×700×750; chair 500×500×900; workbench 1800×750×900; locker 900×500×1800; table 1800×900×750; toilet 1500×900×2100; washbasin 600×450×850; person 500×300×1700 |

Conveyors, pipes, ducts and cable trays are drawn as paths.

**Loading ready-made files**

- **3D model (GLB or STEP):** the app reads its size, asks the user to confirm the units and uses the top view as the footprint. The model can then be dragged onto the map like any machine.
- **Machine card file (`.machine`):** holds the card, photo, attachments and model, so a machine made once can be shared and reused on another computer.

### 5.3 Planning

| Function | Behaviour |
| --- | --- |
| Place | Drag from the list; a true-size ghost follows |
| Position by distance | Type the gap to two walls or columns; it holds if walls are corrected |
| Move and rotate | Drag, nudge or type values; lock when fixed |
| Feedback | Red for overlap or outside, amber for working space; nothing is blocked except leaving the map |
| Areas | Named sections; hot, cold, clean or hazardous labels; area shown |
| Walkways and lines | Drawn paths with width; pipes, cables and ducts as labelled lines with height |
| Options | Copy the plan as Option B; the building stays shared |
| Existing and new | Each item is marked existing, new, moving or removing |

### 5.4 3D view

Read only. Walls, openings, columns and items appear as blocks at true size, with photos on the front face. Orbit, zoom, top and corner views, one floor or all. Editing stays in 2D.

### 5.5 Outputs

| Output | Contents |
| --- | --- |
| Measuring sheet | Sketch with lettered corners and blank boxes for each distance |
| Factory map | To scale, dimensions, legend, title block, revision, check bar |
| Marking sheet | Per machine: distances from two reference walls, angle, bolt points, table |
| Civil sheet | Foundation outlines, depths, pits and bolt points with distances |
| Services sheet | Connection points with height and distances |
| Approval drawing set | The sheets in section 5.6 in one PDF with an index |
| What moved | Old and new positions between two revisions |
| Machine list | CSV with sizes, power, weight, area, status |
| Picture | PNG for messaging |
| DXF | Layers for walls, openings, columns, machines, foundations, points and text |

### 5.6 Approval drawings

These are drawings and tables made from the same data as the map. The app does not judge compliance. Required sheets and scales differ by state, so the user confirms the local list, and a competent person may need to review and sign.

| Sheet | Contents | Scale |
| --- | --- | --- |
| Site plan | Plot boundary, buildings, neighbouring structures, roads, drains, gates, north arrow | 1:500 |
| Building plan | Walls, rooms, doors, windows, ventilators, toilets, washing and drinking water points | 1:100 |
| Elevations | Four sides with openings, roof and heights | 1:100 |
| Sections | Along cut lines drawn by the user, with floor, roof and opening heights | 1:100 |
| Machinery layout | Numbered machines, aisles, passages, machine table with power | 1:100 or 1:50 |
| Ventilation | Openings and fans | 1:100 |
| Fire escape | Exits, escape routes drawn by the user, extinguishers | 1:100 |
| Drainage | Drain paths and points | 1:200 |
| Room schedule | Per room: floor area, height, volume, maximum workers, volume per worker, opening area and its share of floor area | Table |
| Process flow | Raw materials, steps, intermediate and finished products, stored quantities, short description | Diagram |

**How it works**

- **Site view** draws the plot and surroundings around the placed buildings.
- **Roof** is flat, single slope or double slope, with eaves height, ridge height, ridge direction and parapet.
- **Elevations and sections** are generated as line drawings, so they update when the building changes. Cut walls are hatched.
- **Rooms** are areas marked as rooms, each with a maximum worker number.
- **Process flow** is a simple box and arrow editor.
- The **title block** holds factory name, address, occupier, drawn by, date, revision, sheet number and a signature box.

Added built-in items: urinal 600×400×700, drinking water point 400×400×1200.

### 5.7 Planning additions

| Function | Behaviour |
| --- | --- |
| Route arrows | Draw material routes; each shows its length |
| Foundation | Length, width, depth, position and note on a machine card; the app records it and does not design it |
| Power total | Total kW by floor and area, with a count of machines lacking a rating |
| Door-fit note | Shows whether the machine’s smaller plan side and height pass the largest outside door; information only |

## 6. Measurement solver

This is the core of the product and must be correct.

**Unknowns:** the position of each corner. The first corner is fixed at zero and the first wall along the X axis. A room with *n* corners then has 2*n* − 3 unknowns, so it needs that many facts: *n* wall lengths plus *n* − 3 diagonals or known angles.

**Inputs**

| Input | Weight |
| --- | --- |
| Measured distance | High, expected error 10 mm |
| Corner confirmed square | High |
| Corner assumed square (90° or 270° as sketched) | Low, yields to measurements |
| Wall sketched nearly horizontal or vertical | Starting guess only |

**Method:** weighted nonlinear least squares (Levenberg-Marquardt) starting from the sketch. The sketch also decides between mirror-image solutions.

**Results**

- A corner that can still move is highlighted, with the measurement that would fix it.
- A corner that depends on an assumed angle keeps a dashed marker.
- If an assumed-square corner has to bend more than 0.5°, a quiet note says it is no longer square.
- If confirmed values cannot all be true, the ones that do not fit together are shown in red.
- If lengths cannot form a shape, the last good map stays and the newest value is marked.
- Items positioned by distance are recalculated after every solve.

**Separate buildings:** each is solved on its own and then positioned on the site. Three distances between their corners fix its position and angle; the sketch resolves mirror images.

**Conventions:** wall distances are inside face to inside face; thickness is drawn outward; positions are stored in whole millimetres after solving.

## 7. Requirements and pass tests

There is one release and every requirement is needed.

| ID | Requirement | Pass test |
| --- | --- | --- |
| R01 | New, open, save, recent | Reopened map is identical |
| R02 | Undo and redo everything | Undo all returns to the start |
| R03 | Autosave and recovery | Forced quit loses under 60 s |
| R04 | Metric, feet-inches and mixed entry | 8ft 2in stores 2489 mm |
| R05 | Rough sketch of any simple polygon | L and U shapes close; crossings refused |
| R06 | Picture or PDF backdrop, straighten and scale | Known line within 1% on a flat scan |
| R07 | Printable measuring sheet | Every unknown has a lettered blank |
| R08 | Guided value entry | Enter moves to the next needed value |
| R09 | Solver as in section 6 | Golden cases 1 to 5 |
| R10 | Several buildings on one site | Three distances place a second shed correctly |
| R11 | Inner walls, doors, windows, columns by distance | Values survive an outer-wall correction |
| R12 | Floors and stairs | Two floors line up on the reference |
| R13 | Machine card with all fields | Name and two sizes are enough to place |
| R14 | Photo, traced outline and DXF outline | Placed size matches typed size |
| R15 | Personal and built-in libraries, offline | All items place with network off |
| R16 | Floor, wall and ceiling mounting | Wall item follows its wall |
| R17 | Drag, type, rotate, copy, lock | Typed values are exact |
| R18 | Position by distance to walls or columns | Gap holds after wall correction |
| R19 | Overlap and working-space feedback | Golden case 6 |
| R20 | Areas with labels, walkways, lines, notes, dimensions | Area correct to 0.01 m² |
| R21 | Default values of sections 4.5 and 5.2 | New walls and items start at these sizes |
| R22 | Existing, new, moving, removing status | Each prints in its own style |
| R23 | Plan options sharing one building | A wall change appears in all options |
| R24 | 3D view | Sizes and positions match 2D |
| R25 | Scaled PDF with title block and check bar | Bar measures 100 mm |
| R26 | Tiled printing with overlap and alignment marks | Joined pages keep scale |
| R27 | Marking sheet | Distances match the map |
| R28 | Services sheet | Lists every connection point |
| R29 | Revisions and what moved | Moved, added, removed are correct |
| R30 | CSV, PNG and DXF export | DXF opens at true size elsewhere |
| R31 | English and Hindi printouts | No clipped or missing characters |
| R32 | Installer and updates | Clean install on Windows 10 and 11 |

| ID | Requirement | Pass test |
| --- | --- | --- |
| R33 | Site plan with boundary, roads, drains, neighbours and north | Prints at 1:500 |
| R34 | Flat, single and double slope roofs | 3D, elevations and sections agree |
| R35 | Four elevations | Sill, opening and roof heights are to scale |
| R36 | Sections along cut lines | Cut walls hatched; moving a wall updates the section |
| R37 | Room schedule | Golden case 7 |
| R38 | Process flow diagram and description | Prints on one or more pages |
| R39 | Sheet set for machinery, ventilation, fire escape and drainage | One PDF with index and title blocks |
| R40 | Scales 1:50, 1:100, 1:200, 1:500 and fit | Check bar measures 100 mm |
| R41 | Route arrows with length | A 5 m route reads 5 m |
| R42 | Foundations and civil sheet | Distances and depth match the card |
| R43 | Power totals | Sum matches the machines listed |
| R44 | Door-fit note | Updates when door or machine size changes |

| ID | Requirement | Pass test |
| --- | --- | --- |
| R45 | Load GLB and STEP models as machines | A model of known size places at that size |
| R46 | Export and import `.machine` files | An imported card matches the original on another PC |

**Quality:** drag response under 50 ms and smooth editing with 500 items; solver under 200 ms for 100 corners; keyboard access; 100% to 200% display scaling. These are targets to test.

## 8. Data model

```ts
type Id = string; type Mm = number;
type Point = { x: Mm; y: Mm };
type Line = { points: Point[]; width: Mm };
type Project = {
  schemaVersion: number; id: Id; name: string; unit: 'metric' | 'imperial';
  info: { factoryName?: string; address?: string; occupier?: string; drawnBy?: string };
  site: Site; processFlow: ProcessFlow;
  buildings: Building[]; ties: Measurement[];   // distances between buildings
  options: PlanOption[]; activeOptionId: Id;
  types: ObjectType[]; revisions: Revision[]; assets: Asset[];
};
type Site = { north: number; boundary: Point[]; roads: Line[]; drains: Line[];
  neighbours: { outline: Point[]; label: string }[];
  gates: { x: Mm; y: Mm; width: Mm }[] };
type ProcessFlow = { description: string;
  nodes: { id: Id; kind: 'raw'|'step'|'intermediate'|'product';
           label: string; quantity?: string; x: number; y: number }[];
  links: { from: Id; to: Id }[] };
type Building = { id: Id; name: string; x: Mm; y: Mm; angle: number;
  floors: Floor[]; roof: Roof;
  sectionLines: { id: Id; a: Point; b: Point; look: 'left'|'right' }[] };
type Roof = { type: 'flat'|'single'|'double'; eaves: Mm; ridge: Mm;
  ridgeAlong: 'x'|'y'; parapet: Mm };
type Floor = {
  id: Id; name: string; elevation: Mm; height: Mm;
  corners: Corner[]; walls: Wall[]; measurements: Measurement[];
  openings: Opening[]; columns: Column[]; stairs: Stair[];
  backdrop?: Backdrop;
};
type Corner = { id: Id; x: Mm; y: Mm; square: 'assumed' | 'yes' | 'no' };
type Wall = { id: Id; a: Id; b: Id; thickness: Mm; height: Mm; inner: boolean };
type Measurement = { id: Id; from: Id; to: Id; parts: Mm[] };
type Opening = {
  id: Id; wallId: Id; kind: 'door' | 'shutter' | 'window' | 'ventilator';
  offset: Mm; width: Mm; height: Mm; sill: Mm;
  swing: 'left' | 'right' | 'none';
  openablePercent: number; isExit: boolean;
};
type Column = { id: Id; x: Mm; y: Mm; shape: 'rect' | 'round';
  width: Mm; depth: Mm; angle: number };
type Stair = { id: Id; kind: 'stair' | 'lift';
  fromFloorId: Id; toFloorId: Id; outline: Point[] };
type Backdrop = { assetId: Id; x: Mm; y: Mm; mmPerPixel: number;
  angle: number; opacity: number };
type PlanOption = { id: Id; name: string; layouts: Record<Id, Layout> };  // by floor id
type Layout = { items: Item[]; areas: Area[]; paths: Path[];
  notes: Note[]; dimensions: Dimension[] };
type Area = { id: Id; name: string; outline: Point[];
  tags: ('hot' | 'cold' | 'clean' | 'hazardous')[];
  isRoom: boolean; maxWorkers?: number };
type Path = { id: Id;
  kind: 'walkway'|'line'|'pipe'|'duct'|'cable'|'conveyor'|'route'|'drain'|'escape';
  points: (Point & { z: Mm })[]; width: Mm };
type Note = { id: Id; x: Mm; y: Mm; text: string };
type Dimension = { id: Id; from: Point; to: Point };
type ObjectType = {
  id: Id; name: string; length: Mm; width: Mm; height?: Mm;
  outline?: Point[];
  space: { front: Mm; back: Mm; left: Mm; right: Mm };
  mount: 'floor' | 'wall' | 'ceiling';
  points: { kind: 'power'|'water'|'air'|'gas'|'drain'|'exhaust'|'bolt';
            x: Mm; y: Mm; z: Mm; note?: string }[];
  foundation?: { length: Mm; width: Mm; depth: Mm; x: Mm; y: Mm; note?: string };
  powerKw?: number; weightKg?: number;
  photoId?: Id; modelAssetId?: Id; attachmentIds: Id[]; note?: string;
};
type Item = {
  id: Id; typeId: Id; label: string; x: Mm; y: Mm; z: Mm; angle: number;
  anchors: { refId: Id; distance: Mm }[];   // walls or columns, max 2
  status: 'existing' | 'new' | 'moving' | 'removing'; locked: boolean;
};
type Revision = { number: number; date: string; note: string; snapshotAssetId: Id };
type Asset = { id: Id; kind: 'image'|'pdf'|'dxf'|'glb'|'step'|'snapshot'; path: string };
```

Anchors refer only to building elements, so no circular dependency can occur.

## 9. Architecture

**Stack:** Electron, electron-vite, strict TypeScript, React, Konva, Three.js with react-three-fiber, Zustand, Immer, Zod, rbush, polygon-clipping, fflate, pdfjs-dist, pdf-lib, dxf-parser, dxf-writer, occt-import-js (STEP reading), Vitest, fast-check, Playwright, electron-builder, electron-updater.

```
src/
  main/      windows, files, library, updates
  preload/   typed bridge
  renderer/  screens, modes, tools, canvas, view3d, stores
  core/      model, solver, geometry, commands, migrations
  print/     sheets, tiling, translations
data/        built-in items, sample
tests/
```

`core` has no React or Electron imports. Only commands change a project. The solver runs in a worker and drops stale results.

## 10. Files, errors and security

A `.factory` file is a zip of project data and assets. Save atomically with one backup and autosave a recovery copy every minute. Back up before migrating an old file and refuse a newer one with a clear message. Keep the app usable if 3D cannot start.

Context isolation and sandbox on, Node integration off, validated IPC, content security policy, limits and path checks on imports, no telemetry, no network use except updates.

## 11. Testing

| Golden case | Input | Expected |
| --- | --- | --- |
| 1 | Walls 10, 8, 10, 8 m, corners square | 80 m² rectangle |
| 2 | Same walls, one diagonal 13.45 m, angles not set | Parallelogram, not a rectangle |
| 3 | Rectangle with one wall 200 mm longer than its opposite | Confirmed square: conflict flagged. Assumed square: diagonal requested |
| 4 | L-shaped room, six walls, square | Correct inside and outside corners |
| 5 | Quadrilateral, no angle or diagonal | Corners shown as resting on assumptions |
| 6 | Two machines touching, then overlapping 10 mm | No mark, then red |

Also test that three distances place a second shed correctly. Golden case 7: a 10 × 8 × 4 m room with 16 workers and four 1.5 × 1.2 m windows gives 20 m³ per worker and 7.2 m² of openings, 9% of the floor. Add property tests for the solver with random rooms and small random errors, end-to-end tests for the journeys, and printed-scale checks. Then measure a real room that is not perfectly square and compare a distance that was not entered.

## 12. Build and Codex

To build: a Windows PC, Node.js LTS, Git, GitHub and Codex. To use: only the installer. An unsigned installer may show a Windows warning.

Save this document as `SPEC.md` and send:

```
Read SPEC.md fully and build the whole app as one release.
Write the solver and its tests first, since everything depends on it.
Keep PROGRESS.md with every requirement and golden case; tick only
when it passes. core/ must not import React or Electron. Record
assumptions in DECISIONS.md. Ask only if the spec conflicts.
```

**Done:** all requirements and golden cases pass, three factory people have made a map from their own measurements, and the installer and a short guide are published.

## 13. Open questions for factory visits

1. Who would measure, and would they accept the measuring sheet?
2. Where do machine sizes and bolt points come from today?
3. Is Hindi needed on screen as well as on paper?
4. Who needs to sign the drawing?
5. What would make them pay, and how much?

| Decision | Default |
| --- | --- |
| Name | PlantDraft, after checking availability |
| Price | Free while being tested |
| Source code | Public repository |
