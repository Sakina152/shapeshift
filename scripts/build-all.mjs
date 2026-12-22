// Build (or check) every site's agent files for one environment.
//
//   node scripts/build-all.mjs <local|prod> [--check] [--only docs,concepts,my-agent]
//
// 1. Renders the templates (scripts/render-env.mjs <env>): each sites/*/*.in file.
// 2. For each site that has an agent-manifest.json and a <network>.hocon, checks that its
//    runtime/ is an unchanged copy of vendor/agentify-website/runtime/, then runs the
//    vendored build_network.mjs, which writes <network>.network.json, agent-mcp.json,
//    .well-known/ and bridge/. With --check it writes nothing and fails when those files
//    are out of date. For prod it also requires a _headers file that covers the public files.
// 3. For the docs site, first copies the shapeshift.js library (packages/shapeshift/src)
//    into sites/docs/js/lib/shapeshift/ (scripts/sync-lib.mjs); with --check it fails
//    when that committed copy is stale.
// Sites that do not exist yet are skipped with a note. Exits 1 when any site fails.
// --only builds just those sites (templates are still rendered for all), so a Cloudflare
// project for one site does not fail because another site is broken.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, SKILL, SKILL_SCRIPTS, SITES, environments, heading, runNode, siteState } from "./sites.mjs";

const envs = environments();
const USAGE = `Usage: node scripts/build-all.mjs <${Object.keys(envs).join("|")}> [--check] [--only docs,concepts,my-agent]`;
let check = false;
let envName = null;
let only = null;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--check") check = true;
  else if (arg === "--only" && argv[i + 1]) only = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
  else if (!arg.startsWith("--") && envName === null) envName = arg;
  else {
    console.error(USAGE);
    process.exit(2);
  }
}
if (!envName || !envs[envName]) {
  console.error(USAGE);
  process.exit(2);
}
if (only && only.some((key) => !SITES.some((site) => site.key === key))) {
  console.error(`Unknown site in --only. Known: ${SITES.map((s) => s.key).join(", ")}.`);
  process.exit(2);
}
if (!existsSync(join(SKILL_SCRIPTS, "build_network.mjs"))) {
  console.error("ERROR: vendor/agentify-website/scripts/build_network.mjs is missing. See vendor/README.md.");
  process.exit(2);
}

/** List the files under a folder, as paths relative to it with "/" separators. */
function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full).split("\\").join("/"));
  }
  return out.sort();
}

/** Compare a site's runtime/ with the vendored one, ignoring CRLF/LF. Returns problems. */
function runtimeProblems(site) {
  const vendored = join(SKILL, "runtime");
  const copy = join(ROOT, site.folder, "runtime");
  if (!existsSync(copy)) {
    return [`${site.folder}/runtime/ is missing. Copy it: cp -r vendor/agentify-website/runtime ${site.folder}/runtime`];
  }
  const problems = [];
  const want = listFiles(vendored);
  const have = new Set(listFiles(copy));
  for (const file of want) {
    if (!have.has(file)) {
      problems.push(`${site.folder}/runtime/${file} is missing`);
      continue;
    }
    have.delete(file);
    const a = readFileSync(join(vendored, file), "utf8").replace(/\r\n/g, "\n");
    const b = readFileSync(join(copy, file), "utf8").replace(/\r\n/g, "\n");
    if (a !== b) problems.push(`${site.folder}/runtime/${file} differs from vendor/agentify-website/runtime/${file}`);
  }
  for (const extra of have) problems.push(`${site.folder}/runtime/${extra} is not in the vendored runtime`);
  if (problems.length) {
    problems.push(`The runtime must be an unchanged copy. Fix: rm -rf ${site.folder}/runtime && cp -r vendor/agentify-website/runtime ${site.folder}/runtime`);
  }
  return problems;
}

/** Check that the site's Cloudflare _headers file covers the public agent files. */
function headersProblems(site) {
  const file = join(ROOT, site.folder, "_headers");
  if (!existsSync(file)) return [`${site.folder}/_headers is missing, so the host sends no CORS header (see docs/DEPLOY.md).`];
  const text = readFileSync(file, "utf8");
  const needed = ["/agent-manifest.json", `/${site.network}.network.json`, "/.well-known/", "/runtime/sandbox-worker.js"];
  return needed
    .filter((path) => !text.split(/\r?\n/).some((line) => line.trim().startsWith(path)))
    .map((path) => `${site.folder}/_headers has no rule for ${path}.`);
}

heading(`Render templates for "${envName}"`);
const render = runNode("scripts/render-env.mjs", [envName]);
if (render.status !== 0) {
  console.error(`\nFAIL: rendering templates for "${envName}" failed, so nothing was built.`);
  process.exit(1);
}

const results = [];
for (const site of SITES.filter((s) => !only || only.includes(s.key))) {
  heading(`${site.folder} (${site.network})`);
  const state = siteState(site);
  if (!state.ready) {
    console.log(`SKIP: ${state.reason}.`);
    results.push({ site, outcome: "SKIP", note: state.reason });
    continue;
  }
  const problems = runtimeProblems(site);
  if (problems.length) {
    for (const problem of problems) console.error(`ERROR: ${problem}`);
    results.push({ site, outcome: "FAIL", note: "runtime/ is not the vendored copy" });
    continue;
  }
  const headerIssues = headersProblems(site);
  if (headerIssues.length && envName === "prod") {
    for (const issue of headerIssues) console.error(`ERROR: ${issue}`);
    results.push({ site, outcome: "FAIL", note: "_headers does not cover the public agent files" });
    continue;
  }
  for (const issue of headerIssues) console.log(`WARNING: ${issue} (an error for prod builds)`);
  if (site.key === "docs") {
    const sync = runNode("scripts/sync-lib.mjs", check ? ["--check"] : []);
    if (sync.status !== 0) {
      results.push({ site, outcome: "FAIL", note: "js/lib/shapeshift/ is not the packages/shapeshift copy" });
      continue;
    }
  }
  const buildArgs = [
    `${site.folder}/${site.network}.hocon`,
    "--manifest",
    `${site.folder}/agent-manifest.json`,
  ];
  if (check) buildArgs.push("--check");
  const build = runNode("vendor/agentify-website/scripts/build_network.mjs", buildArgs);
  if (build.status === 0) {
    results.push({ site, outcome: "PASS", note: check ? "generated files are up to date" : "built" });
  } else {
    results.push({ site, outcome: "FAIL", note: `build_network.mjs exited with ${build.status}` });
  }
}

heading(`Summary (${envName}${check ? ", --check" : ""})`);
for (const { site, outcome, note } of results) {
  console.log(`${outcome.padEnd(4)}  ${site.folder.padEnd(15)} ${note}`);
}
const failed = results.filter((r) => r.outcome === "FAIL").length;
const built = results.filter((r) => r.outcome === "PASS").length;
if (failed) {
  console.log(`\nFAIL: ${failed} site(s) failed.`);
  if (check && envName !== "local") {
    console.log(`Note: the generated files in git are rendered for "local". "--check" for "${envName}" fails until you build for "${envName}" without --check.`);
  }
  process.exit(1);
}
console.log(`\nOK: ${built} site(s) ${check ? "checked" : "built"} for ${envName}${built === 0 ? " (no site is ready yet)" : ""}.`);
