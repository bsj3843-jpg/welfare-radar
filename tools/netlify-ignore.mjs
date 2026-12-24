// Netlify "ignore" command: exit 0 = cancel the build, exit 1 = build.
// Cancels when only listing data changed since the live deploy; the page reads that data
// from GitHub Pages at runtime. Anything uncertain builds.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const SITE_API = "https://api.netlify.com/api/v1/sites/snwc.netlify.app";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

export const stripData = (html) =>
  html
    .replace(/\r\n/g, "\n")
    .replace(/var LAST_UPDATED = "[^"]*";/, "")
    .replace(/\n\s*var PROGRAMS = \[[\s\S]*?\n\s*\];/, "");

export function isDataOnly(from, to) {
  const files = git("diff", "--name-only", from, to).split("\n").filter(Boolean);
  return files.every((f) => {
    if (f.startsWith("data/")) return true;
    if (f === "index.html") return stripData(git("show", from + ":" + f)) === stripData(git("show", to + ":" + f));
    return false;
  });
}

// CACHED_COMMIT_REF is not always the live commit, so ask for the published deploy first.
async function liveCommit() {
  try {
    const res = await fetch(SITE_API, { signal: AbortSignal.timeout(8000) });
    const ref = res.ok && (await res.json()).published_deploy?.commit_ref;
    if (ref) return ref;
  } catch (e) {}
  return process.env.CACHED_COMMIT_REF;
}

async function main() {
  const to = process.env.COMMIT_REF || "HEAD";
  const from = await liveCommit();
  if (!from || from === to) return false;
  return isDataOnly(from, to);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let skip = false;
  try { skip = await main(); } catch (e) { console.log("ignore check failed, building: " + e.message); }
  console.log(skip ? "Only listing data changed: build canceled." : "Code changed: building.");
  process.exit(skip ? 0 : 1);
}
