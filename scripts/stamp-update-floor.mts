import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

const PackageSchema = z.object({
  build: z.object({
    mac: z.object({
      minimumSystemVersion: z.string().regex(/^\d+(\.\d+){0,2}$/),
    }),
  }),
});

const FIRST_DARWIN_ALIGNED_MACOS = 11;
const DARWIN_OFFSET = 9;

function darwinFloor(macosVersion: string): string {
  const [major = 0, minor = 0] = macosVersion.split(".").map(Number);

  if (major < FIRST_DARWIN_ALIGNED_MACOS) {
    throw new Error(`Cannot map macOS ${macosVersion} to a Darwin version`);
  }

  return `${major + DARWIN_OFFSET}.${minor}.0`;
}

const pkg = PackageSchema.parse(JSON.parse(readFileSync("package.json", "utf8")));
const floor = darwinFloor(pkg.build.mac.minimumSystemVersion);
const manifestPath = path.join("release", "latest-mac.yml");
const manifest = readFileSync(manifestPath, "utf8");

if (/^minimumSystemVersion:/m.test(manifest)) {
  throw new Error(`${manifestPath} already sets minimumSystemVersion`);
}

writeFileSync(manifestPath, `${manifest.trimEnd()}\nminimumSystemVersion: ${floor}\n`);

console.log(`Stamped ${manifestPath} with minimumSystemVersion ${floor}`);
