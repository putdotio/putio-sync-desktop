import { execFileSync } from "node:child_process";

const STABLE_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const HEADER = /^(\w+)(?:\(.*?\))?(!)?: /;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE: /m;

function git(...args: Array<string>): string {
  return execFileSync("git", args, { encoding: "utf8" });
}

function bumpOf(message: string): number {
  const [, type = "", breaking] = HEADER.exec(message) ?? [];

  if (breaking || BREAKING_FOOTER.test(message)) {
    return 3;
  }

  if (type === "feat") {
    return 2;
  }

  return type === "fix" || type === "perf" ? 1 : 0;
}

const previous = git("tag", "--merged", "HEAD", "--sort=-v:refname")
  .split("\n")
  .find((tag) => STABLE_TAG.test(tag));

if (!previous) {
  throw new Error("No stable release tag is reachable from this commit");
}

const isReleased = git("tag", "--contains", "HEAD")
  .split("\n")
  .some((tag) => STABLE_TAG.test(tag));

const messages = isReleased ? [] : git("log", `${previous}..HEAD`, "--format=%B%x00").split("\0");

const bump = Math.max(0, ...messages.map((message) => bumpOf(message.trim())));
const [major = 0, minor = 0, patch = 0] = previous.slice(1).split(".").map(Number);

const version = [
  "",
  `${major}.${minor}.${patch + 1}`,
  `${major}.${minor + 1}.0`,
  `${major + 1}.0.0`,
][bump];

if (version && git("tag", "--list", `v${version}`).trim()) {
  throw new Error(`v${version} already exists outside this commit's history`);
}

console.log(`previous=${previous}\nversion=${version}`);
