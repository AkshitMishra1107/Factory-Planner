# Progress

Development build. A checked requirement means its complete pass test has been verified. Partial implementation is not counted as a pass.

| ID | Requirement | State |
| --- | --- | --- |
| R01 | New, open, save, recent | [ ] In progress |
| R02 | Undo and redo everything | [ ] In progress |
| R03 | Autosave and recovery | [ ] Pending |
| R04 | Metric, feet-inches and mixed entry | [x] Verified: mixed-unit tests |
| R05 | Rough sketch of any simple polygon | [ ] Pending |
| R06 | Picture or PDF backdrop, straighten and scale | [ ] Pending |
| R07 | Printable measuring sheet | [ ] Pending |
| R08 | Guided value entry | [ ] Pending |
| R09 | Solver as in section 6 | [ ] In progress |
| R10 | Several buildings on one site | [ ] Pending |
| R11 | Inner walls, doors, windows, columns by distance | [ ] Pending |
| R12 | Floors and stairs | [ ] Pending |
| R13 | Machine card with all fields | [ ] In progress |
| R14 | Photo, traced outline and DXF outline | [ ] Pending |
| R15 | Personal and built-in libraries, offline | [ ] In progress |
| R16 | Floor, wall and ceiling mounting | [ ] Pending |
| R17 | Drag, type, rotate, copy, lock | [ ] In progress |
| R18 | Position by distance to walls or columns | [ ] Pending |
| R19 | Overlap and working-space feedback | [ ] In progress |
| R20 | Areas with labels, walkways, lines, notes, dimensions | [ ] Pending |
| R21 | Default values of sections 4.5 and 5.2 | [ ] In progress |
| R22 | Existing, new, moving, removing status | [ ] Pending |
| R23 | Plan options sharing one building | [ ] In progress |
| R24 | 3D view | [ ] Pending |
| R25 | Scaled PDF with title block and check bar | [ ] Pending |
| R26 | Tiled printing with overlap and alignment marks | [ ] Pending |
| R27 | Marking sheet | [ ] Pending |
| R28 | Services sheet | [ ] Pending |
| R29 | Revisions and what moved | [ ] Pending |
| R30 | CSV, PNG and DXF export | [ ] Pending |
| R31 | English and Hindi printouts | [ ] Pending |
| R32 | Installer and updates | [ ] Pending |
| R33 | Site plan with boundary, roads, drains, neighbours and north | [ ] Pending |
| R34 | Flat, single and double slope roofs | [ ] Pending |
| R35 | Four elevations | [ ] Pending |
| R36 | Sections along cut lines | [ ] Pending |
| R37 | Room schedule | [ ] In progress |
| R38 | Process flow diagram and description | [ ] Pending |
| R39 | Sheet set for machinery, ventilation, fire escape and drainage | [ ] Pending |
| R40 | Scales 1:50, 1:100, 1:200, 1:500 and fit | [ ] Pending |
| R41 | Route arrows with length | [ ] Pending |
| R42 | Foundations and civil sheet | [ ] Pending |
| R43 | Power totals | [ ] Pending |
| R44 | Door-fit note | [ ] Pending |
| R45 | Load GLB and STEP models as machines | [ ] Pending |
| R46 | Export and import `.machine` files | [ ] Pending |

## Golden cases

- [x] 1: 10 × 8 m rectangle; 80 m².
- [x] 2: diagonal produces a non-rectangular parallelogram.
- [x] 3: confirmed angle conflict; assumed angles request diagonal.
- [x] 4: L shape preserves concavity.
- [x] 5: four walls report angle assumptions.
- [x] 6: touching versus 10 mm overlap.
- [x] 7: room volume and opening schedule.

Validation: 25 passing core tests, including 80 randomized rectangles; strict TypeScript check passes.

Not release-ready: full site ties, drawing set, STEP/GLB import, installer validation, physical print-scale checks, and factory-user trials remain.
