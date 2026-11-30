# Agent Guidelines

## Repo

- `putio-sync-desktop` is the Electron menubar wrapper around [`putio-sync`](https://github.com/putdotio/putio-sync) for macOS (`universal`) and Windows (`x64`) users.
- Sync engine logic lives in [`putdotio/putio-sync`](https://github.com/putdotio/putio-sync).
- [`README.md`](./README.md) is for end users; [`CONTRIBUTING.md`](./CONTRIBUTING.md) is for contributors.

## Commands

- Setup, worktrees included: `pnpm install --frozen-lockfile`, then `pnpm exec vp config`.
- Gate: `pnpm exec vp run verify`
- Binary fetch: `pnpm exec vp run downloadBinary` (uses `GH_TOKEN` or `GITHUB_TOKEN` when set; `PUTIO_SYNC_VERSION` overrides the tag)
- Local unsigned package: `pnpm exec vp run dist`

## Proof

- Docs or config only: `pnpm exec vp run verify`.
- App or packaging changes: `pnpm exec vp run verify`, `pnpm exec vp run downloadBinary`, `pnpm exec vp run dist`, and verify every Mach-O binary in `release/mac-universal/Putio Sync.app` is `x86_64 arm64` with `lipo -info`.

## Hazards

- On macOS, Electron resolves `app.getPath("userData")` from the OS user database, ignoring `$HOME`. Launching a packaged build locally writes to `~/Library/Application Support/putio-sync-desktop/` and registers a login item on first run; clean both up after smoke testing.
- `package.json` `build.files` excludes Sentry's unused build-time `@oxc-parser` bindings so `@electron/universal` skips host-only `.node` files.
- Releases run on `v*` tags and require valid `MAC_CERTS` (5-year Apple Developer ID expiry) and App Store Connect `API_KEY*` secrets.

## Delivery

- Pull requests target `master`.
- Tagging `v*` publishes GitHub Release artifacts and auto-update manifests (`latest-mac.yml`, `latest.yml`).
