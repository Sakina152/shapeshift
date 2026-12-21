// Render per-environment files from templates.
//
//   node scripts/render-env.mjs <local|prod>
//
// For every site in sites/, renders each "*.in" file (such as shapeshift_docs.hocon.in or
// agent-manifest.json.in) into the same name without ".in", replacing {{NAME}} with the
// value from config/environments.json. Fails on any placeholder it cannot fill.

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envName = process.argv[2];
const environments = JSON.parse(readFileSync(join(root, "config", "environments.json"), "utf8"));
if (!environments[envName]) {
  console.error(`Usage: node scripts/render-env.mjs <${Object.keys(environments).join("|")}>`);
  process.exit(2);
}
const values = environments[envName];

let rendered = 0;
let failed = false;
const sitesDir = join(root, "sites");
for (const site of readdirSync(sitesDir)) {
  const dir = join(sitesDir, site);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".in")) continue;
    const source = readFileSync(join(dir, file), "utf8");
    const missing = new Set();
    const output = source.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
      if (key in values) return values[key];
      missing.add(key);
      return m;
    });
    if (missing.size) {
      console.error(`ERROR: sites/${site}/${file}: no value for ${[...missing].join(", ")} in "${envName}"`);
      failed = true;
      continue;
    }
    const target = join(dir, file.slice(0, -3));
    writeFileSync(target, output);
    rendered += 1;
    console.log(`Rendered sites/${site}/${file.slice(0, -3)} (${envName})`);
  }
}
if (failed) process.exit(1);
console.log(`OK: ${rendered} file(s) rendered for ${envName}.`);
