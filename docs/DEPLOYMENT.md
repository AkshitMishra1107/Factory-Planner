# Browser preview deployment

The browser preview is hosted on GitHub Pages at:

https://akshitmishra1107.github.io/Factory-Planner/

The public repository is the deployment source. `.github/workflows/pages.yml` validates the project, builds the shared renderer, and runs Chromium editor journeys before publishing `dist/`. A failed unit test, type check, browser build or end-to-end test prevents publication. Browser failure reports and traces are retained for seven days. Pushes to `main` trigger deployment; the workflow also supports manual dispatch.

Vite uses a relative asset base so the same build works beneath the repository path. Fonts and generated worker scripts are part of the build. There are no service credentials in the frontend bundle.

Both validation workflows reject high or critical npm advisories. The desktop runtime is included in the full dependency audit even though Electron is declared as a development dependency. Electron is on the patched 45 release line. The stable electron-builder 26 release currently pins older transitive packages, so `package.json` scopes patched semver and minimatch overrides to the builder chain and updates its tar dependency. Recheck these overrides when upstream dependencies change; a zero-advisory result is a point-in-time check, not a security certification.

The browser preview uses file uploads and downloads for `.factory` projects. Native Windows file dialogs and the desktop recovery location are available only in Electron. Publishing the browser preview does not establish that the complete desktop release specification has passed.

## Verification before sharing a deployment

1. Confirm **Deploy browser preview** is green in GitHub Actions.
2. Open the deployed URL and check for missing assets or browser errors.
3. Place and edit a machine, undo the edit, and switch layout options.
4. Save and reopen a project. Generate a drawing and verify the selected paper and scale.
5. Check the 3D view or the graceful fallback on hardware without WebGL.

For exact physical dimensions, print the PDF at 100% and measure the 100 mm check bar. A successful browser deployment cannot replace that physical check.

Deployment follows the official [Vite static deployment guide](https://vite.dev/guide/static-deploy) and [GitHub Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
