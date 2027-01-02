# Using the development preview

LayoutLab is being built against the requirements in [SPEC.md](../SPEC.md). The browser preview supports measurement-led outlines, floor-mounted equipment, CAD imports and material flow.

## Start a project

Open the sample to explore the workspace. Click **LayoutLab** to create a new project, import a floor plan, or open a `.factory` file. New rectangular projects start with only the building outline. Enter inside-face dimensions. Every distance accepts entries such as `2500 mm`, `2.5m`, or `8ft 2in`.

Use **Import floor plan** for an existing ASCII DXF drawing. Check the drawing units and choose the inside perimeter from the closed straight polylines or unambiguous closed LINE loops. The selected perimeter becomes editable walls. Other supported model-space lines can stay as a reference that you can toggle on the map. Blocks, arcs, text, and other unsupported entities are listed in the import preview. Keep the original drawing as the source for those details. Opening a new `.factory` save preserves the reference and your layout edits.

In Measure mode, sketch a closed outline or open Building measurements. Enter wall lengths and diagonals. Mark corners confirmed square only when measured. The map keeps its last good shape if the values conflict. A successful numerical solve does not confirm assumed angles; use the review list to see what still depends on assumptions.

## Place machines

In Plan mode, click an object in the library or drag it onto the map. Create machine card adds a personal card using a name, length and width, with optional height, power, weight, note and working space.

Select an object to edit its position, angle, label and installation status. Positions use the building's local coordinate axes, with corner A at the origin for newly created/sketched plans. Use R to rotate, arrow keys to move 10 mm, or Shift + arrows to move 100 mm. Lock an object to prevent edits. Undo and redo are in the toolbar.

Enter the machine name, size and an optional description to get a suggested 3D appearance. The live footprint shows the entered dimensions in millimetres. You can choose a different appearance before saving. These generated models represent equipment categories and are scaled to the entered dimensions. When height is blank the 3D view uses a 1,200 mm display height.

To use vendor geometry, open **Import CAD geometry** on the machine card and choose or drop one file. A 2D ASCII DXF needs one closed, straight polyline. The app reads known drawing units or asks you to set them. It preserves the outline in 2D and extrudes it in 3D using the entered height. A self-contained uncompressed GLB uses metres and Y up. STEP uses the units in the file and assumes Z up. The top projection of the imported mesh supplies the 2D footprint, including open holes and separate regions. STEP curves follow the tessellated model. Verify the vertical axis and dimensions against the vendor drawing before using them for installation.

Hover over a placed machine or a library card for its name and key details. Keyboard users can focus the same cards or the rows under **Objects on this floor**. Press Escape to dismiss the details.

Red feedback identifies overlap or geometry outside the building, including intersections with columns and internal walls. Amber outlines identify intrusion into entered working space. These checks do not evaluate legal compliance, operating safety or vendor information.

Copy Option A to try another arrangement. The building is shared across options. A building correction is refused if it would leave a machine outside any option. Move the affected machine before retrying.

In **3D view**, drag to orbit and scroll to zoom. Choose **Walk through** to enter at eye level. Use WASD or the arrow keys to move, drag to look around, and press Escape to return to orbit. Walk-through navigation uses the current floor geometry and machine footprints. Review floor clearances in Plan mode.

## Mark areas and connect the process

In Plan mode choose **Area**, click two opposite corners, and give the zone a name and purpose. **Material flow** connects placed machines and named areas with directional arrows. Select a source, a destination, and an optional material or step label. Edit, reverse, or remove a connection in the same panel. Endpoints follow equipment when you move or rotate it. Connections show the intended transfer direction. They do not calculate conveyor engineering, capacity, or a route that automatically avoids obstacles.

Open **Explore the production line** from the project starter for a sample that runs from mixer through conveyor, oven, cooling tunnel, and packing machine to the final packing area. The PDF plan and DXF include material flow. The PDF adds a material-flow schedule, and DXF keeps link arrows and markings on separate layers.

## Save and recover

Save `.factory` files regularly. The Windows app uses native dialogs and retains the preceding file as `.bak`. The browser downloads a file; keep that download somewhere you can find it. Reopen it using File > Open project.

Unsaved sessions are copied to local recovery storage after idle time and at a bounded 15-second interval while editing. Restore or discard the recovery copy next time the editor opens. Browser storage can be cleared by the browser or the user; downloaded files remain the portable copy. Personal machine cards stay on the current computer/browser and are also copied into project files.

## Export

Export provides an English PDF factory map, measuring sheet, marking sheet, CSV machine list, DXF drawing, or picture of the current 2D view. Choose A4/A3 and a scale. A fixed scale that cannot fit the paper is rejected; use larger paper or a smaller scale.

PDFs include a 100 mm check bar in physical PDF coordinates. Print at actual size, turn off fit/shrink in the printer dialog, then measure the bar with a ruler. The marking sheet uses the axes at corner A; selecting other reference walls is still being built. Independently confirm reference measurements before marking a real floor.

PNG exports the visible canvas, so use a PDF when scale matters. CSV includes entered power and weight values. The power summary is the sum of entered ratings and does not size electrical services.

## Remaining release work

See [PROGRESS.md](../PROGRESS.md) for the remaining release work, including general attachments, image tracing, wall and ceiling mounting, anchors, site ties, floor and stair editing, full civil and approval sheets, Hindi and tiled printing, revision comparisons, signed updates and clean-machine installer validation. Imported machine geometry is stored in the project. General asset bundles are still pending.

The browser preview loads its application from the hosting platform. The packaged desktop app is the intended fully offline platform.
