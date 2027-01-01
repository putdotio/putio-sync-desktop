# Agent Guidelines

## Repo

- `putio-sync-desktop` is the Electron menubar wrapper around [`putio-sync`](https://github.com/putdotio/putio-sync) for macOS (`universal`) and Windows (`x64`) users.
- Sync engine logic lives in [`putdotio/putio-sync`](https://github.com/putdotio/putio-sync).
- Follow [Setup](./CONTRIBUTING.md#setup) in each worktree. See [Run Locally](./CONTRIBUTING.md#run-locally) and the scripts in [`package.json`](./package.json).

## Proof

- Docs or config only: `pnpm exec vp run verify`.
- App or packaging changes: `pnpm exec vp run verify`, `pnpm exec vp run downloadBinary`, `pnpm exec vp run verify:binary` (macOS), `pnpm exec vp run dist`, and `pnpm exec vp run verify:dist` (macOS).

## Hazards

- On macOS, Electron resolves `app.getPath("userData")` from the OS user database, ignoring `$HOME`. Launching a packaged build locally writes to `~/Library/Application Support/putio-sync-desktop/` and registers a login item on first run; clean both up after smoke testing.
- `package.json` `build.files` excludes Sentry's unused build-time `@oxc-parser` bindings so `@electron/universal` skips host-only `.node` files.
- The macOS floor is `build.mac.minimumSystemVersion` in `package.json`, and [`README.md`](./README.md) lists it. An Electron major bump can raise the floor ([Electron breaking changes](https://www.electronjs.org/docs/latest/breaking-changes)); update both in the same change.

## Delivery

- Pull requests target `master` and run only `verify`. Before you tag an app or packaging change, try the unsigned Mac and Windows build: `gh workflow run build.yml --ref <branch>`. It publishes nothing.
- A `v*` tag starts the [release](./.github/workflows/build.yml). A failed package or `verify:dist` leaves the GitHub release as a draft. Fix it on `master` and push a new tag.
