# Factory Planner

An offline Windows application for turning tape measurements into factory maps, placing machines at real sizes, and preparing drawings for the floor team.

**Development build.** See [PROGRESS.md](PROGRESS.md) for verified requirements and remaining work. The supplied [SPEC.md](SPEC.md) defines the full release.

[Open the browser preview](https://akshitmishra1107.github.io/Factory-Planner/) · [User guide](docs/USER-GUIDE.md) · [Deployment notes](docs/DEPLOYMENT.md)

![Factory Planner workspace](docs/editor-preview.png)

## Development

Requires Node.js 22.12+ and Windows 10/11 for the desktop build.

```sh
npm install
npm test
npm run dev
```

`npm run dev:web` opens the shared editor at http://127.0.0.1:5173. `npm run build` checks TypeScript and builds Electron. `npm run dist:win` creates an unsigned Windows installer.

All dimensions are stored in millimetres. The core model, geometry and solver have no renderer or Electron dependencies. Changes pass through commands with undo/redo history. Fonts and machine presets ship with the app.

## Project structure

```text
src/core/       model, measurements, geometry, solver, commands, file validation
src/main/       desktop window and file handling
src/preload/    limited typed desktop bridge
src/renderer/  editor, library, inspector, 2D and 3D views
src/print/      drawing and table export
data/          built-in machine cards and sample factory
tests/         golden cases, properties and end-to-end journeys
```
