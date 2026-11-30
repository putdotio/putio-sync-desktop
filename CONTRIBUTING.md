# Contributing

## Setup

Use the Node version in [`.node-version`](./.node-version), then install dependencies and the tracked Git hooks. Pre-push runs the same `verify` gate as CI.

```bash
pnpm install --frozen-lockfile
pnpm exec vp config
```

## Run Locally

Download the latest [`putio-sync`](https://github.com/putdotio/putio-sync) binary first (set `GH_TOKEN` when hitting the unauthenticated GitHub API rate limit):

```bash
pnpm exec vp run downloadBinary
pnpm exec vp run dev
```

Build an unsigned local installer:

```bash
pnpm exec vp run dist
```

## Checks

Run the `verify` script in [`package.json`](./package.json) before opening or updating a pull request:

```bash
pnpm exec vp run verify
```

## Release Setup

Pushing a `v*` tag triggers the `release` job in [`build.yml`](./.github/workflows/build.yml), which lists the required repository secrets. `MAC_CERTS` must hold a base64-encoded Developer ID Application `.p12` certificate (renewed every 5 years).
