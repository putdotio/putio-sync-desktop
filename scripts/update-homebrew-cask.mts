import { createHash } from "node:crypto";

import { z } from "zod";

const SOURCE_REPO = "putdotio/putio-sync-desktop";
const TAP_REPO = "putdotio/homebrew-tap";
const CASK_PATH = "Casks/putio-sync-desktop.rb";

const AssetSchema = z.object({
  browser_download_url: z.url(),
  digest: z.string().nullable().optional(),
  name: z.string(),
});

type ReleaseAsset = z.infer<typeof AssetSchema>;

const ReleaseSchema = z.object({
  assets: z.array(AssetSchema),
  tag_name: z.string().startsWith("v"),
});

const ContentsSchema = z.object({
  content: z.string(),
  sha: z.string(),
});

type UpdateContentsPayload = {
  content: string;
  message: string;
  sha?: string;
};

function githubHeaders(token: string | undefined): Headers {
  const headers = new Headers({
    Accept: "application/vnd.github+json",
    "User-Agent": "putio-sync-desktop",
    "X-GitHub-Api-Version": "2022-11-28",
  });

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  return headers;
}

async function resolveAssetSha256(asset: ReleaseAsset): Promise<string> {
  if (asset.digest?.startsWith("sha256:")) {
    return asset.digest.slice("sha256:".length).toLowerCase();
  }

  const response = await fetch(asset.browser_download_url);

  if (!response.ok) {
    throw new Error(`Failed to download ${asset.browser_download_url} (${response.status})`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());

  return createHash("sha256").update(buffer).digest("hex");
}

function renderCask(version: string, assetName: string, sha256: string): string {
  const urlTemplate = assetName.replaceAll(version, "#{version}");

  return [
    'cask "putio-sync-desktop" do',
    `  version "${version}"`,
    `  sha256 "${sha256}"`,
    "",
    `  url "https://github.com/${SOURCE_REPO}/releases/download/v#{version}/${urlTemplate}"`,
    '  name "Putio Sync"',
    '  desc "Menubar app that syncs a local folder with put.io"',
    `  homepage "https://github.com/${SOURCE_REPO}"`,
    "",
    "  livecheck do",
    "    url :url",
    "    strategy :github_latest",
    "  end",
    "",
    "  auto_updates true",
    "",
    '  app "Putio Sync.app"',
    "",
    "  zap trash: [",
    '    "~/Library/Application Support/putio-sync-desktop",',
    '    "~/Library/Logs/Putio Sync",',
    '    "~/Library/Preferences/io.put.sync.desktop.plist",',
    "  ]",
    "end",
    "",
  ].join("\n");
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const rawTag = args.find((arg) => !arg.startsWith("--")) ?? process.env.RELEASE_TAG;

if (!rawTag) {
  throw new Error("Usage: node scripts/update-homebrew-cask.mts <vX.Y.Z> [--dry-run]");
}

const tag = rawTag.startsWith("v") ? rawTag : `v${rawTag}`;
const version = tag.slice(1);
const readToken = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;

const releaseResponse = await fetch(
  `https://api.github.com/repos/${SOURCE_REPO}/releases/tags/${tag}`,
  { headers: githubHeaders(readToken) },
);

if (!releaseResponse.ok) {
  throw new Error(
    `Failed to fetch release ${tag} (${releaseResponse.status}): ${await releaseResponse.text()}`,
  );
}

const release = ReleaseSchema.parse(await releaseResponse.json());
const dmgAsset = release.assets.find((asset) => asset.name.endsWith("-universal.dmg"));

if (!dmgAsset) {
  throw new Error(`No *-universal.dmg asset found on release ${tag}`);
}

const sha256 = await resolveAssetSha256(dmgAsset);
const caskContent = renderCask(version, dmgAsset.name, sha256);

if (dryRun) {
  process.stdout.write(caskContent);
  process.exit(0);
}

const tapToken = process.env.TAP_GITHUB_TOKEN ?? process.env.GH_TOKEN;

if (!tapToken) {
  throw new Error("TAP_GITHUB_TOKEN or GH_TOKEN is required to update putdotio/homebrew-tap");
}

const contentsUrl = `https://api.github.com/repos/${TAP_REPO}/contents/${CASK_PATH}`;
const existingResponse = await fetch(contentsUrl, { headers: githubHeaders(tapToken) });

let existingSha: string | undefined;

if (existingResponse.status === 200) {
  const existing = ContentsSchema.parse(await existingResponse.json());
  const decoded = Buffer.from(existing.content, "base64").toString("utf8");

  if (decoded === caskContent) {
    console.log(`${TAP_REPO}/${CASK_PATH} is already up to date for ${tag}`);
    process.exit(0);
  }

  existingSha = existing.sha;
} else if (existingResponse.status !== 404) {
  throw new Error(
    `Failed to inspect ${TAP_REPO}/${CASK_PATH} (${existingResponse.status}): ${await existingResponse.text()}`,
  );
}

const payload: UpdateContentsPayload = {
  content: Buffer.from(caskContent, "utf8").toString("base64"),
  message: `chore: update putio-sync-desktop cask to ${tag}`,
};

if (existingSha) {
  payload.sha = existingSha;
}

const updateHeaders = githubHeaders(tapToken);

updateHeaders.set("Content-Type", "application/json");

const updateResponse = await fetch(contentsUrl, {
  body: JSON.stringify(payload),
  headers: updateHeaders,
  method: "PUT",
});

if (!updateResponse.ok) {
  throw new Error(
    `Failed to update ${TAP_REPO}/${CASK_PATH} (${updateResponse.status}): ${await updateResponse.text()}`,
  );
}

console.log(`Updated ${TAP_REPO}/${CASK_PATH} to ${tag} (${sha256})`);
