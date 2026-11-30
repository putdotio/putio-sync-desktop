# Contributing

## Setup

Use the Node version in [`.node-version`](./.node-version) and pnpm (`packageManager` in [`package.json`](./package.json)):

```bash
pnpm install
```

## Run Locally

Download the latest [`putio-sync`](https://github.com/putdotio/putio-sync) binary first (pass `GH_TOKEN` if you hit the unauthenticated GitHub API rate limit):

```bash
pnpm downloadBinary
pnpm dev
```

Build an unsigned local installer:

```bash
pnpm dist
```

## Checks

Run the verification gate before opening or updating a pull request:

```bash
pnpm verify
```

This runs formatting (`oxfmt`), type-aware linting (`oxlint` with `@uinaf/oxlint-config`), TypeScript type checking (`tsc`), dead-code analysis (`knip`), and the `esbuild` bundle.

## Release Setup

Pushing a `v*` tag triggers the `release` job in [`.github/workflows/build.yml`](./.github/workflows/build.yml). Maintainers keep these repository secrets configured:

- `MAC_CERTS`: base64-encoded Developer ID Application `.p12` certificate.
- `MAC_CERTS_PASSWORD`: password for `MAC_CERTS`.
- `API_KEY`, `API_KEY_ID`, `API_KEY_ISSUER_ID`: App Store Connect API key credentials for `notarytool` notarization.
- `SENTRY_DSN`: Sentry DSN baked into release builds.
