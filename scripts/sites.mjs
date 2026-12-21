// The three sites, as CONVENTIONS.md lists them, and helpers the other scripts share.

import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SKILL = join(ROOT, "vendor", "agentify-website");
export const SKILL_SCRIPTS = join(SKILL, "scripts");
// The judges' checker is not vendored (see vendor/README.md).
export const CONFORMANCE = join(ROOT, "..", "reference-repo", "conformance");

/**
 * key: short name for --only; originVar: the config/environments.json value for its origin;
 * host and port: where serve-all serves it locally; partners: networks this site calls.
 */
export const SITES = [
  {
    key: "docs",
    folder: "sites/docs",
    network: "shapeshift_docs",
    originVar: "DOCS_ORIGIN",
    host: "127.0.0.1",
    listen: "127.0.0.1",
    port: 8090,
    partners: ["concepts"],
  },
  {
    key: "concepts",
    folder: "sites/concepts",
    network: "concepts_desk",
    originVar: "CONCEPTS_ORIGIN",
    host: "localhost",
    listen: "127.0.0.1",
    port: 8091,
    partners: [],
  },
  {
    key: "my-agent",
    folder: "sites/my-agent",
    network: "my_study_agent",
    originVar: "MYAGENT_ORIGIN",
    host: "[::1]",
    listen: "::1",
    port: 8092,
    partners: ["docs"],
  },
];

export function siteByKey(key) {
  return SITES.find((site) => site.key === key);
}

export function environments() {
  return JSON.parse(readFileSync(join(ROOT, "config", "environments.json"), "utf8"));
}

/**
 * Say whether a site is ready to build, and why not.
 *
 * :return: {ready: true} or {ready: false, reason}.
 */
export function siteState(site) {
  const dir = join(ROOT, site.folder);
  if (!existsSync(dir)) {
    return { ready: false, reason: `${site.folder}/ does not exist yet` };
  }
  const hasManifest = existsSync(join(dir, "agent-manifest.json")) || existsSync(join(dir, "agent-manifest.json.in"));
  if (!hasManifest) {
    return { ready: false, reason: `${site.folder}/ has no agent-manifest.json yet` };
  }
  const hasHocon = existsSync(join(dir, `${site.network}.hocon`)) || existsSync(join(dir, `${site.network}.hocon.in`));
  if (!hasHocon) {
    return { ready: false, reason: `${site.folder}/ has no ${site.network}.hocon(.in) yet` };
  }
  return { ready: true };
}

/** Run `node <script> ...args` from the repo root, showing its output. Returns the exit code. */
export function runNode(script, args, options = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: ROOT,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    env: options.env || process.env,
  });
  if (result.error) {
    console.error(`Could not run ${script}: ${result.error.message}`);
    return { status: 2, stdout: "", stderr: "" };
  }
  return { status: result.status ?? 1, stdout: result.stdout || "", stderr: result.stderr || "" };
}

/** Print a section heading. */
export function heading(text) {
  console.log(`\n=== ${text} ===`);
}
