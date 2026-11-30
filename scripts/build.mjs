import { build } from "esbuild";

const sentryDsn = process.env.SENTRY_DSN ?? process.env.ELECTRON_WEBPACK_APP_SENTRY_DSN ?? "";

await build({
  bundle: true,
  define: {
    "process.env.SENTRY_DSN": JSON.stringify(sentryDsn),
  },
  entryPoints: ["src/main/index.ts"],
  format: "cjs",
  outfile: "dist/main/index.js",
  packages: "external",
  platform: "node",
  sourcemap: true,
  target: "node24",
});
