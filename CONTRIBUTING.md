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

## Release

Start the [release workflow](./.github/workflows/release.yml) on `master`:

```bash
gh workflow run release.yml --ref master
```

Agents do this only when the user asks for a release. Merging to `master` releases nothing.

- [`next-version.mts`](./scripts/next-version.mts) picks the version from the Conventional Commits since the last release: a breaking change is a major, `feat` a minor, `fix` or `perf` a patch. Without one of these, such as after only `deps:` commits, the run says so and ends green.
- The workflow builds the commit that `master` had when you started it, uploads to a draft and creates the `v*` tag when it publishes. You can merge to `master` meanwhile, except changes under `.github/workflows/`: GitHub may then refuse the draft or the tag, and the release fails with nothing published.
- If a run fails before publishing, there is no tag and only a hidden draft. Re-run the failed jobs, or fix `master` and start a new release. It replaces a draft of the same version.
