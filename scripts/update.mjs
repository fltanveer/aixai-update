// `npm run update`: bring this copy of the site up to date with GitHub (main), safely.
//
// Posts you published from the editor exist here as files git has not "taken in" yet. A plain
// `git pull` refuses to run when such a file also arrives from GitHub. This script removes the local
// copy first when it is identical to the incoming one, and saves a backup when it is not, then
// fast-forwards to main and installs any new packages.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "main";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return null;
  }
};
const fail = (msg) => {
  console.error(`\n  ✗ ${msg}\n`);
  process.exit(1);
};

const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch !== BASE) fail(`This copy is on the branch "${branch}", not "${BASE}". Run:  git checkout ${BASE}  and then  npm run update  again.`);

console.log("\n  Checking GitHub for updates…");
try {
  git("fetch", "--quiet", "origin", BASE);
} catch (e) {
  fail(`Could not reach GitHub. Check the internet connection.\n\n${String(e.stderr || e.message).trim()}`);
}

const before = git("rev-parse", "HEAD");
const target = git("rev-parse", `origin/${BASE}`);
if (before === target) {
  console.log("  ✓ Already up to date.\n");
  process.exit(0);
}

const incoming = git("diff", "--name-only", "HEAD", `origin/${BASE}`).split("\n").filter(Boolean);
const dirty = new Map(
  // not git(): its trim() would eat the leading space of " M path"
  execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .map((l) => [l.slice(3).replace(/^"|"$/g, ""), l.slice(0, 2)]),
);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backups = [];
for (const file of incoming) {
  if (!dirty.has(file)) continue;
  const theirs = tryGit("rev-parse", `origin/${BASE}:${file}`);
  const mine = fs.existsSync(file) ? git("hash-object", "--", file) : null;
  if (mine && mine !== theirs) {
    const dest = path.join(".blog-admin", "backups", stamp, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(file, dest);
    backups.push(dest);
  }
  if (tryGit("cat-file", "-e", `HEAD:${file}`) !== null) git("checkout", "HEAD", "--", file);
  else fs.rmSync(file, { force: true });
}

try {
  git("merge", "--ff-only", "--quiet", `origin/${BASE}`);
} catch (e) {
  fail(`Could not update automatically. Send this message to the site's developer:\n\n${String(e.stderr || e.message).trim()}`);
}

const count = git("rev-list", "--count", `${before}..HEAD`);
console.log(`  ✓ Updated (${count} new change${count === "1" ? "" : "s"}).`);
if (backups.length) {
  console.log("\n  Some of your local files differed from the version on GitHub. Yours were saved here:");
  for (const b of backups) console.log(`    ${b}`);
}

if (incoming.some((f) => f === "package.json" || f === "package-lock.json")) {
  console.log("\n  Installing new packages…");
  const r = spawnSync("npm", ["install", "--no-audit", "--no-fund"], { stdio: "inherit", shell: true });
  if (r.status !== 0) fail("npm install failed. Send the messages above to the site's developer.");
}
console.log("\n  Done. Start the editor with:  npm run admin\n");
