// Check every ready site: build files, partner links and the judges' conformance check.
//
//   node scripts/check-all.mjs [--prod] [--only docs,concepts] [--files-only]
//
// 1. build-all.mjs local --check: the generated files in git are up to date.
// 2. For each partner link (docs -> concepts_desk, my-agent -> shapeshift_docs) whose
//    partner site exists: the vendored check_partner.mjs, with the caller's origin.
// 3. For each site: the conformance checker ../reference-repo/conformance/check_site.mjs.
//    Local URLs by default (with --local-site), the production URLs from
//    config/environments.json with --prod. It uses a CONFORMANCE_*_API_KEY variable when
//    one is set, and otherwise skips its one real model request (its no-key mode).
//    --files-only passes --files-only to it (quick, but its result is then always FAIL).
//
// Locally, a site already served on its port (by serve-all or anyone else) is used as is;
// otherwise this script serves it on its usual port for the run and stops it afterwards.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONFORMANCE, ROOT, SITES, SKILL_SCRIPTS, environments, heading, runNode, siteByKey, siteState } from "./sites.mjs";

const USAGE = "Usage: node scripts/check-all.mjs [--prod] [--only docs,concepts,my-agent] [--files-only]";
const argv = process.argv.slice(2);
let prod = false;
let filesOnly = false;
let only = null;
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--prod") prod = true;
  else if (arg === "--files-only") filesOnly = true;
  else if (arg === "--only" && argv[i + 1]) only = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
  else if (arg === "--help" || arg === "-h") {
    console.log(USAGE);
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${arg}\n${USAGE}`);
    process.exit(2);
  }
}
if (only && only.some((key) => !siteByKey(key))) {
  console.error(`Unknown site in --only. Known: ${SITES.map((s) => s.key).join(", ")}.`);
  process.exit(2);
}

const envName = prod ? "prod" : "local";
const values = environments()[envName];
const origin = (site) => values[site.originVar];
const siteUrl = (site) => `${origin(site)}/`;
const networkUrl = (site) => `${origin(site)}/${site.network}`;

const ready = SITES.filter((site) => siteState(site).ready);
const chosen = ready.filter((site) => !only || only.includes(site.key));
const rows = new Map(SITES.map((site) => [site.key, { build: "-", partner: "-", conformance: "-", note: "" }]));
for (const site of SITES) {
  if (!ready.includes(site)) rows.get(site.key).note = siteState(site).reason;
}

/** Run a node script, streaming its output, and keep the output. Resolves {status, output}. */
function runTee(script, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; process.stdout.write(chunk); });
    child.stderr.on("data", (chunk) => { output += chunk; process.stderr.write(chunk); });
    child.on("error", (error) => resolve({ status: 2, output: String(error) }));
    child.on("close", (status) => resolve({ status: status ?? 1, output }));
  });
}

/** Ask a local URL for the site's manifest. Returns "ours", "other" or "down". */
async function probe(site) {
  try {
    const response = await fetch(`${siteUrl(site)}agent-manifest.json`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return "other";
    const manifest = await response.json();
    const names = (manifest.networks || []).map((n) => n && n.name);
    return names.includes(site.network) ? "ours" : "other";
  } catch {
    return "down";
  }
}

const started = [];
/** Make sure a ready site is served on its local port. Returns an error message or null. */
async function ensureServed(site) {
  const state = await probe(site);
  if (state === "ours") {
    console.log(`${site.key}: already served at ${siteUrl(site)}; using that server.`);
    return null;
  }
  if (state === "other") {
    return `port ${site.port} answers, but not with ${site.folder}'s manifest. Stop that server or run serve-all.`;
  }
  const child = spawn(process.execPath, [join(SKILL_SCRIPTS, "serve_site.mjs"), site.folder, "--host", site.listen, "--port", String(site.port), "--open-as", site.host], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  started.push(child);
  const ok = await new Promise((resolve) => {
    let text = "";
    const done = (value) => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => done(false), 5000);
    child.stdout.on("data", (chunk) => { text += chunk; if (text.includes("Open ")) done(true); });
    child.stderr.on("data", (chunk) => { text += chunk; });
    child.on("exit", () => { process.stderr.write(text); done(false); });
  });
  if (!ok) return `could not serve ${site.folder} on port ${site.port}.`;
  console.log(`${site.key}: serving ${site.folder} at ${siteUrl(site)} for this check.`);
  return null;
}

function stopStarted() {
  for (const child of started) if (child.exitCode === null) child.kill();
}
process.on("SIGINT", () => { stopStarted(); process.exit(130); });

let failed = false;
try {
  // 1. Build files.
  heading("1. Generated files (build-all local --check)");
  const build = runNode("scripts/build-all.mjs", ["local", "--check"], { capture: true });
  process.stdout.write(build.stdout.split("\n=== Summary")[1] ? `=== Summary${build.stdout.split("\n=== Summary")[1]}` : build.stdout);
  process.stderr.write(build.stderr);
  for (const site of chosen) {
    const pattern = new RegExp(`^(PASS|FAIL|SKIP)\\s+${site.folder}\\s`, "m");
    const match = build.stdout.match(pattern);
    rows.get(site.key).build = match ? match[1] : "FAIL";
  }
  if (build.status !== 0) {
    failed = true;
    console.log("(Run `node scripts/build-all.mjs local --check` to see the full build output.)");
  }

  // Local: every ready site must answer on its port, partners included.
  if (!prod) {
    heading("Local servers");
    for (const site of ready) {
      const problem = await ensureServed(site);
      if (problem) {
        console.error(`ERROR: ${site.key}: ${problem}`);
        rows.get(site.key).note = problem;
        failed = true;
      }
    }
  }

  // 2. Partner links.
  for (const site of chosen) {
    for (const partnerKey of site.partners) {
      const partner = siteByKey(partnerKey);
      const row = rows.get(site.key);
      if (!ready.includes(partner)) {
        console.log(`\n${site.key} -> ${partner.network}: SKIP, ${siteState(partner).reason}.`);
        row.partner = "SKIP";
        continue;
      }
      heading(`2. Partner link ${site.key} -> ${networkUrl(partner)}`);
      const result = await runTee(join(SKILL_SCRIPTS, "check_partner.mjs"), [networkUrl(partner), "--origin", origin(site)]);
      row.partner = result.status === 0 ? "PASS" : "FAIL";
      if (result.status !== 0) failed = true;
    }
  }

  // 3. Conformance.
  const checker = join(CONFORMANCE, "check_site.mjs");
  if (!existsSync(checker)) {
    heading("3. Conformance");
    console.error(`ERROR: the conformance checker is not at ${checker}.`);
    console.error("Clone https://github.com/cognizant-ai-labs/agentic-web next to this repo as reference-repo/ (see vendor/README.md).");
    for (const site of chosen) rows.get(site.key).conformance = "MISSING";
    failed = true;
  } else {
    const keys = Object.keys(process.env).filter((name) => /^CONFORMANCE_[A-Z_]+_API_KEY$/.test(name) && process.env[name]);
    console.log(keys.length
      ? `\nKeys for the checker's real model request: ${keys.join(", ")} (values not shown).`
      : "\nNo CONFORMANCE_*_API_KEY is set, so the checker skips its one real model request.");
    for (const site of chosen) {
      heading(`3. Conformance ${site.key}: ${siteUrl(site)}`);
      const args = [siteUrl(site)];
      if (filesOnly) args.push("--files-only");
      else if (!prod) args.push("--local-site");
      const result = await runTee(checker, args);
      const resultLine = result.output.split(/\r?\n/).find((l) => l.startsWith("Result:")) || "";
      const pass = result.status === 0 && resultLine.startsWith("Result: PASS");
      rows.get(site.key).conformance = pass ? "PASS" : "FAIL";
      if (resultLine) rows.get(site.key).note = resultLine.slice(0, 160);
      if (!pass) failed = true;
    }
  }
} finally {
  stopStarted();
}

heading(`Summary (${envName}${filesOnly ? ", files only" : ""})`);
console.log(`${"site".padEnd(9)} ${"build".padEnd(6)} ${"partner".padEnd(8)} ${"conform".padEnd(8)} note`);
for (const site of SITES) {
  const row = rows.get(site.key);
  const skipped = !ready.includes(site) || !chosen.includes(site);
  const label = skipped && !row.note ? "not selected" : row.note;
  console.log(`${site.key.padEnd(9)} ${(skipped ? "SKIP" : row.build).padEnd(6)} ${(skipped ? "-" : row.partner).padEnd(8)} ${(skipped ? "-" : row.conformance).padEnd(8)} ${label}`);
}
if (filesOnly) console.log("\nNote: with --files-only the checker's own result is always FAIL (it skips the page check).");
console.log(failed ? "\nFAIL: see the sections above." : "\nPASS: every ready site passed.");
process.exitCode = failed ? 1 : 0;
