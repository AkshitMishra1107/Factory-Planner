# Progress

Development build. A checked requirement means its complete pass test has been verified. Partial implementation is not counted as a pass.

| ID | Requirement | State |
| --- | --- | --- |
| R01 | New, open, save, recent | [ ] In progress |
| R02 | Undo and redo everything | [ ] In progress |
| R03 | Autosave and recovery | [ ] In progress |
| R04 | Metric, feet-inches and mixed entry | [x] Verified: mixed-unit tests |
| R05 | Rough sketch of any simple polygon | [ ] In progress |
| R06 | Picture or PDF backdrop, straighten and scale | [ ] Pending |
| R07 | Printable measuring sheet | [ ] In progress |
| R08 | Guided value entry | [ ] In progress |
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
| R20 | Areas with labels, walkways, lines, notes, dimensions | [ ] In progress |
| R21 | Default values of sections 4.5 and 5.2 | [ ] In progress |
| R22 | Existing, new, moving, removing status | [ ] In progress |
| R23 | Plan options sharing one building | [ ] In progress |
| R24 | 3D view | [ ] In progress |
| R25 | Scaled PDF with title block and check bar | [ ] In progress |
| R26 | Tiled printing with overlap and alignment marks | [ ] Pending |
| R27 | Marking sheet | [ ] In progress |
| R28 | Services sheet | [ ] Pending |
| R29 | Revisions and what moved | [ ] In progress |
| R30 | CSV, PNG and DXF export | [ ] In progress |
| R31 | English and Hindi printouts | [ ] Pending |
| R32 | Installer and updates | [ ] In progress |
| R33 | Site plan with boundary, roads, drains, neighbours and north | [ ] Pending |
| R34 | Flat, single and double slope roofs | [ ] Pending |
| R35 | Four elevations | [ ] Pending |
| R36 | Sections along cut lines | [ ] Pending |
| R37 | Room schedule | [ ] In progress |
| R38 | Process flow diagram and description | [ ] Pending |
| R39 | Sheet set for machinery, ventilation, fire escape and drainage | [ ] Pending |
| R40 | Scales 1:50, 1:100, 1:200, 1:500 and fit | [ ] In progress |
| R41 | Route arrows with length | [ ] In progress |
| R42 | Foundations and civil sheet | [ ] Pending |
| R43 | Power totals | [ ] In progress |
| R44 | Door-fit note | [ ] In progress |
| R45 | Load GLB and STEP models as machines | [ ] In progress (static geometry and real-size plan envelope) |
| R46 | Export and import `.machine` files | [ ] Pending |

## Golden cases

- [x] 1: 10 × 8 m rectangle; 80 m².
- [x] 2: diagonal produces a non-rectangular parallelogram.
- [x] 3: confirmed angle conflict; assumed angles request diagonal.
- [x] 4: L shape preserves concavity.
- [x] 5: four walls report angle assumptions.
- [x] 6: touching versus 10 mm overlap.
- [x] 7: room volume and opening schedule.

Validation covers unit, property and export checks, browser journeys, and isolated Electron smoke tests. All seven golden cases pass. Workflows verify the build before publication.

The release still needs full site ties, the complete drawing set, clean-machine installer validation, physical print-scale checks, and factory-user trials.

## Verified development capabilities

- Measurement solver in a worker; mixed-unit entry; explicit assumed angles and conflicts; last-good geometry retained.
- Floor-mounted machine catalog and personal cards with typed dimensions and an appearance suggested from the description. Exact placement, nudging, rotation, locking, copying and installation statuses.
- Undo/redo for project commands; independent layout options with one building; recovery during continuous edits.
- Project archive validation and save/reopen, including imported machine geometry. Unsupported attachment bundles and CAD formats produce an explicit error.
- Machine/column/internal-wall overlaps and working-space warnings. A conservative broad phase agrees with exhaustive results across 160 seeded randomized layouts.
- English scaled PDF map, measuring and marking sheets; physical PDF-coordinate checkbars; CSV, PNG, and millimetre DXF.
- Read-only 3D orbit and eye-level walking views, size-scaled equipment models, keyboard controls and a 2D fallback.
- Local CAD import for a single closed straight machine DXF footprint, static uncompressed GLB, and STEP. DXF outlines retain concavities and are extruded with the entered height. GLB and STEP use projected mesh footprints, including holes and separate regions.
- Existing ASCII DXF floor plans can open as editable walls from an explicit inside boundary. Supported secondary linework is preserved as a toggleable reference and on its own DXF export layer.
- Material links follow placed machines and named areas. Plan and 3D arrows, PDF flow schedules, and DXF layers accompany the production-line example.

## Performance evidence

- A fully constrained 100-corner solve took about 139 ms in one local run.
- 500-item issue detection plus 30 columns: about 1.9 ms spaced and 5.8 ms clustered (median warm runs). This is not a full editor rendering or worst-case performance certification.

## Release gates still open

- Remaining requirements in the table, including general asset persistence, anchors/site ties, wall/ceiling mounting, floor/stair editing, complete approval/civil/services outputs, tiled/Hindi printing and full revision comparison.
- Measure a real non-square room and verify a distance not entered into the solver.
- Physical print-scale checks and external DXF interoperability.
- Clean installation on Windows 10 and 11, signed updates and recovery/error testing on those machines.
- Three factory users must make maps from their own measurements.

The isolated Windows smoke test covers sandbox and context isolation, the limited bridge, native save/open, the preceding file backup and offline STEP import.

No claim of industry release readiness is made by the preview deployment.
