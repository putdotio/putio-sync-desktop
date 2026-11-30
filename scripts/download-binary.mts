import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { platform, tmpdir } from "node:os";
import path from "node:path";

import { z } from "zod";

const REPO = "putdotio/putio-sync";
const BIN_DIR = path.join("static", "bin");

const LatestReleaseSchema = z.object({
  tag_name: z.string().startsWith("v"),
});

async function getLatestVersion(): Promise<string> {
  if (process.env.PUTIO_SYNC_VERSION) {
    return process.env.PUTIO_SYNC_VERSION.replace(/^v/, "");
  }

  const url = `https://api.github.com/repos/${REPO}/releases/latest`;
  console.log(`Getting latest release from: ${url}`);

  const headers = new Headers({ "User-Agent": "putio-sync-desktop" });
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, { headers });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch latest release (${response.status}): ${await response.text()}`,
    );
  }

  const data = LatestReleaseSchema.parse(await response.json());

  return data.tag_name.slice(1);
}

async function fetchChecksums(version: string): Promise<Map<string, string>> {
  const url = `https://github.com/${REPO}/releases/download/v${version}/checksums.txt`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch checksums (${response.status}) from ${url}`);
  }

  const text = await response.text();
  const checksums = new Map<string, string>();

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed) {
      continue;
    }

    const match = /^([0-9a-f]{64})\s+(.+)$/i.exec(trimmed);

    if (match?.[1] && match[2]) {
      checksums.set(match[2], match[1].toLowerCase());
    }
  }

  return checksums;
}

async function downloadAndVerify(
  version: string,
  filename: string,
  checksums: ReadonlyMap<string, string>,
  destDir: string,
): Promise<string> {
  const expected = checksums.get(filename);

  if (!expected) {
    throw new Error(`No checksum found for ${filename}`);
  }

  const url = `https://github.com/${REPO}/releases/download/v${version}/${filename}`;
  console.log(`Downloading ${url}`);

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to download ${url} (${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(buffer).digest("hex");

  if (actual !== expected) {
    throw new Error(`Checksum mismatch for ${filename}: expected ${expected}, got ${actual}`);
  }

  const archivePath = path.join(destDir, filename);
  writeFileSync(archivePath, buffer);

  return archivePath;
}

function extractBinary(archivePath: string, extractDir: string, binaryName: string): string {
  mkdirSync(extractDir, { recursive: true });
  execFileSync("tar", ["-xf", archivePath, "-C", extractDir, binaryName], { stdio: "inherit" });

  return path.join(extractDir, binaryName);
}

mkdirSync(BIN_DIR, { recursive: true });

const version = await getLatestVersion();

console.log(`Downloading putio-sync binary version: ${version}`);

const checksums = await fetchChecksums(version);
const tempDir = mkdtempSync(path.join(tmpdir(), "putio-sync-bin-"));

try {
  switch (platform()) {
    case "darwin": {
      const armArchive = await downloadAndVerify(
        version,
        `putio-sync_${version}_darwin_arm64.tar.gz`,
        checksums,
        tempDir,
      );

      const amdArchive = await downloadAndVerify(
        version,
        `putio-sync_${version}_darwin_amd64.tar.gz`,
        checksums,
        tempDir,
      );

      const armBin = extractBinary(armArchive, path.join(tempDir, "arm64"), "putio-sync");
      const amdBin = extractBinary(amdArchive, path.join(tempDir, "amd64"), "putio-sync");
      const target = path.join(BIN_DIR, "putio-sync");

      execFileSync("lipo", ["-create", armBin, amdBin, "-output", target], { stdio: "inherit" });
      chmodSync(target, 0o755);
      console.log(`Created universal binary at ${target}`);

      break;
    }

    case "win32": {
      const archive = await downloadAndVerify(
        version,
        `putio-sync_${version}_windows_amd64.zip`,
        checksums,
        tempDir,
      );

      const extracted = extractBinary(archive, path.join(tempDir, "amd64"), "putio-sync.exe");
      const target = path.join(BIN_DIR, "putio-sync.exe");

      copyFileSync(extracted, target);
      console.log(`Extracted Windows binary to ${target}`);

      break;
    }

    default:
      throw new Error(`Unsupported platform: ${platform()}`);
  }
} finally {
  rmSync(tempDir, { force: true, recursive: true });
}
