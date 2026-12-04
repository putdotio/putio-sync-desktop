# Contributing

## Setup

Use the Node version in [`.node-version`](./.node-version), then install dependencies and the Git hooks:

```bash
pnpm install --frozen-lockfile
pnpm exec vp config
```

## Run Locally

Download the [`putio-sync`](https://github.com/putdotio/putio-sync) binary pinned in `config.putioSyncVersion` first (set `PUTIO_SYNC_VERSION` to override):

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
