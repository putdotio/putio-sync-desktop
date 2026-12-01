# Agent Guidelines

## Repo

- `putio-sync-desktop` is the Electron menubar wrapper around [`putio-sync`](https://github.com/putdotio/putio-sync) for macOS (`universal`) and Windows (`x64`) users.
- Sync engine logic lives in [`putdotio/putio-sync`](https://github.com/putdotio/putio-sync).
- [`README.md`](./README.md) is for end users; [`CONTRIBUTING.md`](./CONTRIBUTING.md) is for contributors.

## Commands

- Setup, worktrees included: `pnpm install --frozen-lockfile`, then `pnpm exec vp config`.
- Gate: `pnpm exec vp run verify`
- Binary fetch: `pnpm exec vp run downloadBinary` (`config.putioSyncVersion` in `package.json` pins the version; `PUTIO_SYNC_VERSION` overrides it)
- Local unsigned package: `pnpm exec vp run dist`

## Proof

- Docs or config only: `pnpm exec vp run verify`.
- App or packaging changes: `pnpm exec vp run verify`, `pnpm exec vp run downloadBinary`, `pnpm exec vp run verify:binary`, `pnpm exec vp run dist`, and `pnpm exec vp run verify:dist`.

## Hazards

- On macOS, Electron resolves `app.getPath("userData")` from the OS user database, ignoring `$HOME`. Launching a packaged build locally writes to `~/Library/Application Support/putio-sync-desktop/` and registers a login item on first run; clean both up after smoke testing.
- `package.json` `build.files` excludes Sentry's unused build-time `@oxc-parser` bindings so `@electron/universal` skips host-only `.node` files.

- The macOS floor is `build.mac.minimumSystemVersion` in `package.json`, and [`README.md`](./README.md) lists it. An Electron major bump can raise the floor ([Electron 44 dropped macOS 12](https://www.electronjs.org/docs/latest/breaking-changes)); update both in the same change.

## Delivery

- Pull requests target `master`.
