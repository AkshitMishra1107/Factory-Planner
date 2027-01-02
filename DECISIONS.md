# Build decisions

- The app is named **LayoutLab**. The GitHub repository retains its original `Factory-Planner` name.
- The supplied specification is the source of truth. All 46 requirements are tracked in PROGRESS.md. This initial implementation is a development build, not the completed release.
- Millimetres are the storage unit. Mixed-unit values are rounded only at the input boundary; the solver uses floating-point calculations and rounds its final coordinates.
- Implement the measurement solver and golden tests before the interface. Keep core independent of React and Electron.
- Build an Electron desktop app with a browser development target sharing the renderer. Browser file downloads are a development fallback; the desktop uses isolated IPC and native dialogs.
- UI tokens: ink #253247, blue #3165dd, paper #ffffff, workspace #f3f5f8, rule #e2e7ee, muted #627188. Inter is bundled for offline use. The floor map is the main visual; panels use restrained spacing and compact controls.
- Use UI Component Catalogs as interaction reference. Custom controls are appropriate for the measurement editor; avoid importing unrelated registry dependencies.
- Create meaningful commits at working milestones and push to the default branch. No empty commits or fabricated history.
- No legal compliance judgments, scores, telemetry, accounts, or AI features.
- The editor uses category models scaled to entered dimensions and local CAD geometry when supplied. 3D imports project their tessellated triangles onto the plan, preserving holes and disconnected regions. The separate working-space envelope is still rectangular.
- Floor DXF import uses a user-selected inside boundary. Other supported linework is stored as a reference rather than inferred as doors, walls, columns, or equipment.
- Material links store station and area IDs. Plan arrows and exports resolve those IDs against current geometry, and `.factory` version 2 protects the new data from older builds that would otherwise drop it.
