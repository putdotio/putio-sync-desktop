import uinaf, { env, ignorePatterns } from "@uinaf/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

const repoIgnorePatterns = [...ignorePatterns, "release/**", "static/**"];

export default defineConfig({
  fmt: {
    ignorePatterns: repoIgnorePatterns,
  },
  lint: {
    env,
    extends: [uinaf],
    ignorePatterns: repoIgnorePatterns,
    rules: {
      "no-console": "error",
      "unicorn/catch-error-name": "off",
    },
    overrides: [
      {
        files: ["scripts/**"],
        rules: {
          "no-console": "off",
        },
      },
    ],
  },
  pack: {
    clean: true,
    define: {
      "process.env.SENTRY_DSN": JSON.stringify(process.env.SENTRY_DSN ?? ""),
    },
    deps: {
      neverBundle: ["electron"],
      onlyBundle: false,
    },
    dts: false,
    entry: {
      "main/index": "src/main/index.ts",
    },
    format: ["cjs"],
    outExtensions: () => ({ js: ".js" }),
    platform: "node",
    sourcemap: true,
    target: "node24",
  },
  staged: {
    "*.{js,ts,tsx,mjs,cjs,mts,cts,json,yml,yaml}": "pnpm exec vp check --fix",
  },
});
