# Contributing

## Setup

Use the Node version in [`.node-version`](./.node-version), then install dependencies and the Git hooks:

```bash
pnpm install --frozen-lockfile
pnpm exec vp config
```

## Run Locally

Download the latest [`putio-sync`](https://github.com/putdotio/putio-sync) binary first (set `GH_TOKEN` if GitHub rate-limits unauthenticated requests):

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

Pushing a `v*` tag triggers the `release` job in [`build.yml`](./.github/workflows/build.yml), which reads signing, notarization, and Sentry secrets from the `release` GitHub Environment (`v*` tags only). `MAC_CERTS` holds a base64-encoded Developer ID Application `.p12` certificate.
