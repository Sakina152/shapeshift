// Serve every existing site locally, each on its own host name and port (CONVENTIONS.md).
//
//   node scripts/serve-all.mjs [--only docs,concepts] [--port-offset N]
//
// Uses the vendored serve_site.mjs, which sends the CORS and worker headers the spec asks
// for. Default URLs: http://127.0.0.1:8090/, http://localhost:8091/, http://[::1]:8092/.
// --port-offset adds N to every port (for example 100 gives 8190-8192). Ctrl+C stops all.
// If one server cannot start (such as a port in use), the others are stopped too.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SITES, SKILL_SCRIPTS } from "./sites.mjs";

const USAGE = "Usage: node scripts/serve-all.mjs [--only docs,concepts,my-agent] [--port-offset N]";
const argv = process.argv.slice(2);
let only = null;
let offset = 0;
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--only" && argv[i + 1]) {
    only = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
  } else if (arg === "--port-offset" && argv[i + 1]) {
    offset = Number(argv[++i]);
    if (!Number.isInteger(offset) || offset < 0 || offset > 50000) {
      console.error("--port-offset needs a whole number from 0 to 50000.");
      process.exit(2);
    }
  } else if (arg === "--help" || arg === "-h") {
    console.log(USAGE);
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${arg}\n${USAGE}`);
    process.exit(2);
  }
}
if (only) {
  const bad = only.filter((key) => !SITES.some((site) => site.key === key));
  if (bad.length) {
    console.error(`Unknown site(s): ${bad.join(", ")}. Known: ${SITES.map((s) => s.key).join(", ")}.`);
    process.exit(2);
  }
}

const chosen = SITES.filter((site) => !only || only.includes(site.key));
const children = [];
let stopping = false;

function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode === null) child.kill();
  }
  setTimeout(() => process.exit(code), 300);
}

function prefixLines(stream, label, out) {
  let buffer = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) out.write(`[${label}] ${line}\n`);
  });
}

for (const site of chosen) {
  const dir = join(ROOT, site.folder);
  if (!existsSync(dir)) {
    console.log(`[${site.key}] SKIP: ${site.folder}/ does not exist yet.`);
    continue;
  }
  if (!existsSync(join(dir, "index.html"))) {
    console.log(`[${site.key}] SKIP: ${site.folder}/ has no index.html yet.`);
    continue;
  }
  const port = site.port + offset;
  const args = [join(SKILL_SCRIPTS, "serve_site.mjs"), site.folder, "--host", site.listen, "--port", String(port), "--open-as", site.host];
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  prefixLines(child.stdout, site.key, process.stdout);
  prefixLines(child.stderr, site.key, process.stderr);
  child.on("exit", (code, signal) => {
    if (stopping) return;
    console.error(`[${site.key}] server stopped (${signal || (code > 255 ? "killed" : `exit ${code}`)}). Stopping the others.`);
    stopAll(1);
  });
  children.push({ site, child, url: `http://${site.host}:${port}/` });
}

if (!children.length) {
  console.log("Nothing to serve.");
  process.exit(0);
}

console.log("\nServing (Ctrl+C stops all):");
for (const { site, url } of children) {
  console.log(`  ${site.key.padEnd(9)} ${url}   network URL: ${url}${site.network}`);
}
console.log("");

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
process.on("SIGBREAK", () => stopAll(0));
