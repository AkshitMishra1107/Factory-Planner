# Build decisions

- The project name is **Factory Planner** until the owner chooses a name. GitHub uses `Factory-Planner`, since repository names cannot contain spaces.
- The supplied specification is the source of truth. All 46 requirements are tracked in PROGRESS.md. This initial implementation is a development build, not the completed release.
- Millimetres are the storage unit. Mixed-unit values are rounded only at the input boundary; the solver uses floating-point calculations and rounds its final coordinates.
- Implement the measurement solver and golden tests before the interface. Keep core independent of React and Electron.
- Build an Electron desktop app with a browser development target sharing the renderer. Browser file downloads are a development fallback; the desktop uses isolated IPC and native dialogs.
- UI tokens: ink #253247, blue #3165dd, paper #ffffff, workspace #f3f5f8, rule #e2e7ee, muted #627188. Inter is bundled for offline use. The floor map is the main visual; panels use restrained spacing and compact controls.
- Use UI Component Catalogs as interaction reference. Custom controls are appropriate for the measurement editor; avoid importing unrelated registry dependencies.
- Create meaningful commits at working milestones and push to the default branch. No empty commits or fabricated history.
- No legal compliance judgments, scores, telemetry, accounts, or AI features.
- The owner requested an eye-level walk-through after the initial brief. The editor uses category models scaled to entered dimensions and local CAD geometry when supplied. 3D imports use their rectangular plan envelope. A closed straight DXF contour provides a precise plan outline at millimetre resolution.
