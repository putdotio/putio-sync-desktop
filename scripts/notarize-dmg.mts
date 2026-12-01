import { execFileSync, spawnSync } from "node:child_process";

import { z } from "zod";

const CodeSigningInfoSchema = z
  .object({
    keychainFile: z.string().min(1).nullish(),
  })
  .nullish();

const NotaryResultSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
});

interface ArtifactBuildCompletedEvent {
  file: string;
  packager?: {
    codeSigningInfo?: {
      value: Promise<unknown>;
    };
  };
}

function getAppleNotaryCredentials(): {
  apiIssuer: string;
  apiKey: string;
  apiKeyId: string;
} | null {
  const apiKey = process.env.APPLE_API_KEY;
  const apiKeyId = process.env.APPLE_API_KEY_ID;
  const apiIssuer = process.env.APPLE_API_ISSUER;

  if (!apiKey && !apiKeyId && !apiIssuer) {
    return null;
  }

  if (!apiKey || !apiKeyId || !apiIssuer) {
    throw new Error(
      "Incomplete Apple notarization credentials: APPLE_API_KEY, APPLE_API_KEY_ID, and APPLE_API_ISSUER must all be set",
    );
  }

  return { apiIssuer, apiKey, apiKeyId };
}

function findDeveloperIdIdentity(keychainFile: string | null): string {
  const args = ["find-identity", "-v", "-p", "codesigning"];

  if (keychainFile) {
    args.push(keychainFile);
  }

  const output = execFileSync("security", args, { encoding: "utf8" });
  const match = /^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"Developer ID Application:[^"]*"/m.exec(output);

  if (!match?.[1]) {
    throw new Error(
      `No Developer ID Application signing identity found${keychainFile ? ` in ${keychainFile}` : ""}`,
    );
  }

  return match[1];
}

export default async function artifactBuildCompleted(
  event: ArtifactBuildCompletedEvent,
): Promise<void> {
  if (process.platform !== "darwin" || !event.file.endsWith(".dmg")) {
    return;
  }

  const credentials = getAppleNotaryCredentials();

  if (!credentials) {
    console.log(`Skipping DMG signing and notarization for ${event.file}: Apple API env not set`);

    return;
  }

  const rawSigningInfo = event.packager?.codeSigningInfo
    ? await event.packager.codeSigningInfo.value
    : null;

  const signingInfo = CodeSigningInfoSchema.parse(rawSigningInfo);
  const keychainFile = signingInfo?.keychainFile ?? null;
  const identityHash = findDeveloperIdIdentity(keychainFile);

  const signArgs = ["--force", "--timestamp", "--sign", identityHash];

  if (keychainFile) {
    signArgs.push("--keychain", keychainFile);
  }

  signArgs.push(event.file);
  execFileSync("codesign", signArgs, { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--verbose=2", event.file], { stdio: "inherit" });

  const submit = spawnSync(
    "xcrun",
    [
      "notarytool",
      "submit",
      event.file,
      "--key",
      credentials.apiKey,
      "--key-id",
      credentials.apiKeyId,
      "--issuer",
      credentials.apiIssuer,
      "--wait",
      "--timeout",
      "30m",
      "--output-format",
      "json",
    ],
    { encoding: "utf8" },
  );

  if (submit.error) {
    throw new Error(`notarytool submit failed to start for ${event.file}: ${submit.error.message}`);
  }

  let result: z.infer<typeof NotaryResultSchema>;

  try {
    result = NotaryResultSchema.parse(JSON.parse(submit.stdout));
  } catch {
    throw new Error(
      `notarytool submit failed for ${event.file} (exit ${submit.status}): ${submit.stderr || submit.stdout}`,
    );
  }

  if (result.status !== "Accepted") {
    try {
      const logOutput = execFileSync(
        "xcrun",
        [
          "notarytool",
          "log",
          result.id,
          "--key",
          credentials.apiKey,
          "--key-id",
          credentials.apiKeyId,
          "--issuer",
          credentials.apiIssuer,
        ],
        { encoding: "utf8" },
      );

      console.error(logOutput);
    } catch {
      console.error(`Failed to fetch notarization log for submission ${result.id}`);
    }

    throw new Error(`DMG notarization failed for ${event.file}: status=${result.status}`);
  }

  execFileSync("xcrun", ["stapler", "staple", event.file], { stdio: "inherit" });
  execFileSync("xcrun", ["stapler", "validate", event.file], { stdio: "inherit" });
  execFileSync(
    "spctl",
    [
      "--assess",
      "--type",
      "open",
      "--context",
      "context:primary-signature",
      "--verbose=4",
      event.file,
    ],
    { stdio: "inherit" },
  );

  console.log(`Signed, notarized, and stapled DMG: ${event.file}`);
}
