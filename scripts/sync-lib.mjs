// Copy the shapeshift.js library into the docs site, which uses it.
//
//   node scripts/sync-lib.mjs [--check]
//
// Cloudflare Pages publishes sites/docs/ on its own and cannot reach ../../packages, so
// the site keeps a generated copy of packages/shapeshift/src/*.js in
// sites/docs/js/lib/shapeshift/, committed to git. Each copied file starts with a header
// that says so. With --check it writes nothing and exits 1 when the copy is stale.
// scripts/build-all.mjs runs this for the docs site.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./sites.mjs";

const SRC = join(ROOT, "packages", "shapeshift", "src");
const DEST = join(ROOT, "sites", "docs", "js", "lib", "shapeshift");
const check = process.argv.includes("--check");

const header = (name) =>
  `// GENERATED copy of packages/shapeshift/src/${name} by scripts/sync-lib.mjs. Do not edit:\n` +
  "// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).\n";

const want = new Map(
  readdirSync(SRC)
    .filter((name) => name.endsWith(".js"))
    .sort()
    .map((name) => [name, header(name) + readFileSync(join(SRC, name), "utf8").replace(/\r\n/g, "\n")]),
);
const have = existsSync(DEST) ? readdirSync(DEST) : [];
const stale = [];
for (const [name, text] of want) {
  const file = join(DEST, name);
  const current = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
  if (current !== text) stale.push(current === null ? `${name} is missing` : `${name} differs`);
}
const extra = have.filter((name) => !want.has(name));
stale.push(...extra.map((name) => `${name} is not in packages/shapeshift/src`));

const rel = "sites/docs/js/lib/shapeshift";
if (check) {
  if (stale.length) {
    for (const s of stale) console.error(`ERROR: ${rel}/${s}`);
    console.error("The library copy is stale. Fix: node scripts/sync-lib.mjs");
    process.exit(1);
  }
  console.log(`OK: ${rel}/ matches packages/shapeshift/src (${want.size} files).`);
} else {
  mkdirSync(DEST, { recursive: true });
  for (const [name, text] of want) writeFileSync(join(DEST, name), text);
  for (const name of extra) rmSync(join(DEST, name));
  console.log(stale.length ? `Synced ${rel}/: ${stale.join("; ")}.` : `${rel}/ was already up to date.`);
}
