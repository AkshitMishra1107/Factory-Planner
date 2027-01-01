# Using the development preview

Factory Planner is being built against the 46 requirements in [SPEC.md](../SPEC.md). This preview supports measurement-led outlines and rectangular floor-mounted objects. It is not the finished industry release.

## Start a project

Open the sample to explore the workspace. Click the Factory Planner name to create a new project or open a `.factory` file. New rectangular projects start with only the building outline. Enter inside-face dimensions, not outside dimensions. Every distance accepts entries such as `2500 mm`, `2.5m`, or `8ft 2in`.

In Measure mode, sketch a closed outline or open Building measurements. Enter wall lengths and diagonals. Mark corners confirmed square only when measured. The map keeps its last good shape if the values conflict. A successful numerical solve does not confirm assumed angles; use the review list to see what still depends on assumptions.

## Place machines

In Plan mode, click an object in the library or drag it onto the map. Create machine card adds a personal card using a name, length and width, with optional height, power, weight, note and working space.

Select an object to edit its position, angle, label and installation status. Positions use the building's local coordinate axes, with corner A at the origin for newly created/sketched plans. They are not automatic distance anchors to arbitrary walls. Use R to rotate, arrow keys to move 10 mm, or Shift + arrows to move 100 mm. Lock an object to prevent edits. Undo and redo are in the toolbar.

Red feedback identifies overlap or geometry outside the building, including intersections with columns and internal walls. Amber outlines identify intrusion into entered working space. These checks do not evaluate legal compliance, operating safety or vendor information.

Copy Option A to try another arrangement. The building is shared across options. A building correction is refused if it would leave a machine outside any option. Move the affected machine before retrying. 3D is a read-only block view; return to Plan to edit.

## Save and recover

Save `.factory` files regularly. The Windows app uses native dialogs and retains the preceding file as `.bak`. The browser downloads a file; keep that download somewhere you can find it. Reopen it using File > Open project.

Unsaved sessions are copied to local recovery storage after idle time and at a bounded 15-second interval while editing. Restore or discard the recovery copy next time the editor opens. Browser storage can be cleared by the browser or the user; downloaded files remain the portable copy. Personal machine cards stay on the current computer/browser and are also copied into project files.

## Export

Export provides an English PDF factory map, measuring sheet, marking sheet, CSV machine list, DXF drawing, or picture of the current 2D view. Choose A4/A3 and a scale. A fixed scale that cannot fit the paper is rejected; use larger paper or a smaller scale.

PDFs include a 100 mm check bar in physical PDF coordinates. Print at actual size, turn off fit/shrink in the printer dialog, then measure the bar with a ruler. The marking sheet uses the axes at corner A; selecting other reference walls is still being built. Independently confirm reference measurements before marking a real floor.

PNG exports the visible canvas, so use a PDF when scale matters. CSV includes entered power and weight values. The power summary is the sum of entered ratings and does not size electrical services.

## Remaining release work

See [PROGRESS.md](../PROGRESS.md). In particular: assets and attachments, image tracing, model/STEP/DXF import, wall/ceiling mounting, anchors, site ties, floor/stair editing, full civil/services/approval sheets, Hindi/tiled printing, complete revision comparisons, signed updates and clean-machine installer validation remain. Unsupported asset archives and custom footprints are refused so their content is not silently lost.

The browser preview loads its application from the hosting platform. The packaged desktop app is the intended fully offline platform.
