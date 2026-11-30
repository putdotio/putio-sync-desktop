import uinaf, { env, ignorePatterns, options } from "@uinaf/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [uinaf],
  env,
  ignorePatterns: [...ignorePatterns, "release/**", "static/**"],
  options: {
    ...options,
    typeCheck: true,
  },
  overrides: [
    {
      files: ["scripts/**"],
      rules: {
        "no-console": "off",
      },
    },
  ],
});
