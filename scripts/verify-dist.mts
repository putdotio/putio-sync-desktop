import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const REQUIRED_ARCHS = ["x86_64", "arm64"] as const;

function collectExecutables(dir: string, results: Array<string> = []): Array<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      collectExecutables(fullPath, results);

      continue;
    }

    if (entry.isFile() && (statSync(fullPath).mode & 0o111) !== 0) {
      results.push(fullPath);
    }
  }

  return results;
}

function assertUniversal(filePath: string, required: boolean): boolean {
  const fileInfo = execFileSync("file", ["-b", filePath], { encoding: "utf8" });

  if (!fileInfo.includes("Mach-O")) {
    if (required) {
      throw new Error(`Expected Mach-O binary at ${filePath}, got: ${fileInfo.trim()}`);
    }

    return false;
  }

  const archs = execFileSync("lipo", ["-archs", filePath], { encoding: "utf8" })
    .trim()
    .split(/\s+/);

  for (const arch of REQUIRED_ARCHS) {
    if (!archs.includes(arch)) {
      throw new Error(
        `Expected universal Mach-O (${REQUIRED_ARCHS.join(" ")}) at ${filePath}, got: ${archs.join(" ")}`,
      );
    }
  }

  return true;
}

const mode = process.argv[2] ?? "app";

if (mode === "binary") {
  const binPath = path.join("static", "bin", "putio-sync");
  assertUniversal(binPath, true);

  const version = execFileSync(binPath, ["-version"], { encoding: "utf8" }).trim();
  const configPath = execFileSync(binPath, ["-print-config-path"], { encoding: "utf8" }).trim();

  if (!version || !configPath) {
    throw new Error(
      `putio-sync binary contract check failed (version=${version}, configPath=${configPath})`,
    );
  }

  console.log(`Verified universal binary: ${binPath} (${version})`);
} else if (mode === "app") {
  const appPath = path.join("release", "mac-universal", "Putio Sync.app");
  const mainBin = path.join(appPath, "Contents", "MacOS", "Putio Sync");
  const syncBin = path.join(appPath, "Contents", "Resources", "static", "bin", "putio-sync");

  assertUniversal(mainBin, true);
  assertUniversal(syncBin, true);

  let checkedCount = 0;

  for (const executable of collectExecutables(appPath)) {
    if (assertUniversal(executable, false)) {
      checkedCount += 1;
    }
  }

  console.log(`Verified ${checkedCount} universal Mach-O binaries in ${appPath}`);
} else {
  throw new Error(`Unknown verify-dist mode: ${mode} (expected "binary" or "app")`);
}
