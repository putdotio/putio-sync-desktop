# Contributing

## Setup

Use the Node version in [`.node-version`](./.node-version), then install dependencies and the tracked Git hooks. Pre-push runs the same `verify` gate as CI.

```bash
pnpm install --frozen-lockfile
pnpm exec vp config
```

## Run Locally

Download the latest [`putio-sync`](https://github.com/putdotio/putio-sync) binary first (pass `GH_TOKEN` if you hit the unauthenticated GitHub API rate limit):

```bash
pnpm exec vp run downloadBinary
pnpm exec vp run dev
```

Build an unsigned local installer:

```bash
pnpm exec vp run dist
```

## Checks

Run the verification gate before opening or updating a pull request:

```bash
pnpm exec vp run verify
```

This runs dead-code analysis (`knip`), formatting + type-aware linting (`vp check` with `@uinaf/oxlint-config/vite-plus`), and bundling (`vp pack`).

## Release Setup

Pushing a `v*` tag triggers the `release` job in [`.github/workflows/build.yml`](./.github/workflows/build.yml). Maintainers keep these repository secrets configured:

- `MAC_CERTS`: base64-encoded Developer ID Application `.p12` certificate.
- `MAC_CERTS_PASSWORD`: password for `MAC_CERTS`.
- `API_KEY`, `API_KEY_ID`, `API_KEY_ISSUER_ID`: App Store Connect API key credentials for `notarytool` notarization.
- `SENTRY_DSN`: Sentry DSN baked into release builds.
