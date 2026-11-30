import * as esbuild from 'esbuild'

const sentryDsn = process.env.SENTRY_DSN ?? process.env.ELECTRON_WEBPACK_APP_SENTRY_DSN ?? ''

await esbuild.build({
  entryPoints: ['src/main/index.ts'],
  outfile: 'dist/main/index.js',
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  sourcemap: true,
  define: {
    'process.env.SENTRY_DSN': JSON.stringify(sentryDsn)
  }
})
