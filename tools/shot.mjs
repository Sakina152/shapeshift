// Screenshot a page in headless Chrome with real device emulation, and report layout facts.
//
//   node tools/shot.mjs <url> <out.png> [--width 390] [--height 844] [--mobile] [--full]
//                       [--eval "<js expression>"] [--eval-file f.js] [--init-script f.js]
//                       [--dark|--light] [--wait 1500]
//
// --init-script runs a file in every document before the page's own scripts (for example
// to point the agents at a local stand-in model with tools/mock-llm.mjs).
// --csp "http://127.0.0.1:8090=sites/docs/_headers,..." adds the Content-Security-Policy
// from each site's _headers ("/" block) to that origin's pages and frames, as Cloudflare
// would; the local server does not send it. Violations are listed in consoleErrors.
//
// Prints JSON: { innerWidth, scrollWidth, overflowX, evalResult }.
// Needs Node 22+ (global WebSocket) and Chrome. Set CHROME to override the binary path.

import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const [url, out] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.match(/^--(width|height|eval|eval-file|init-script|csp|wait)$/));
if (!url || !out) {
  console.error("Usage: node tools/shot.mjs <url> <out.png> [--width N] [--height N] [--mobile] [--full] [--eval js] [--dark|--light] [--wait ms]");
  process.exit(2);
}
const width = Number(opt("width", 1440));
const height = Number(opt("height", 900));
const wait = Number(opt("wait", 1500));

const chromePath = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profile = mkdtempSync(join(tmpdir(), "shot-"));
const chrome = spawn(chromePath, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  // Pages answered through --csp lose their address, so Chrome would treat them as public
  // and block their calls to loopback (the stand-in model, local partners). Tests only.
  ...(args.includes("--csp") ? ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"] : []),
  "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = "";
  chrome.stderr.on("data", (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  setTimeout(() => reject(new Error("Chrome did not start")), 15000);
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let nextId = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method) {
    listeners.forEach((fn) => fn(msg));
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

/** The Content-Security-Policy of the "/" block of a _headers file (the page). */
function cspFromHeaders(text) {
  let inAll = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) inAll = line.trim() === "/";
    const m = inAll && line.match(/^\s+Content-Security-Policy:\s*(.+)$/);
    if (m) return m[1].trim();
  }
  throw new Error("No Content-Security-Policy in the / block");
}

try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Page.enable");
  await s("Runtime.enable");
  const consoleErrors = [];
  listeners.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await s("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: flag("mobile") ? 2 : 1, mobile: flag("mobile"),
  });
  if (flag("dark") || flag("light")) {
    await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: flag("dark") ? "dark" : "light" }] });
  }
  await s("Log.enable");
  listeners.push((msg) => {
    if (msg.sessionId === sessionId && msg.method === "Log.entryAdded" && msg.params.entry.level === "error") consoleErrors.push(msg.params.entry.text);
  });
  if (opt("csp")) {
    const policies = new Map(opt("csp").split(",").map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), cspFromHeaders(readFileSync(pair.slice(at + 1), "utf8"))];
    }));
    await s("Fetch.enable", { patterns: [{ resourceType: "Document", requestStage: "Response" }] });
    listeners.push(async (msg) => {
      if (msg.sessionId !== sessionId || msg.method !== "Fetch.requestPaused") return;
      const { requestId, request, responseHeaders = [], responseStatusCode } = msg.params;
      const policy = policies.get(new URL(request.url).origin);
      if (!policy || responseStatusCode >= 300) return s("Fetch.continueResponse", { requestId }).catch(() => {});
      const { body, base64Encoded } = await s("Fetch.getResponseBody", { requestId });
      await s("Fetch.fulfillRequest", {
        requestId, responseCode: responseStatusCode,
        responseHeaders: [...responseHeaders, { name: "Content-Security-Policy", value: policy }],
        body: base64Encoded ? body : Buffer.from(body).toString("base64"),
      }).catch(() => {});
    });
  }
  if (opt("init-script")) {
    await s("Page.addScriptToEvaluateOnNewDocument", { source: readFileSync(opt("init-script"), "utf8") });
  }
  const loaded = new Promise((r) => listeners.push((m) => m.method === "Page.loadEventFired" && m.sessionId === sessionId && r()));
  await s("Page.navigate", { url });
  await loaded;
  await new Promise((r) => setTimeout(r, wait));

  let evalResult;
  const expression = opt("eval-file") ? readFileSync(opt("eval-file"), "utf8") : opt("eval");
  if (expression) {
    const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    evalResult = r.exceptionDetails ? `ERROR: ${r.exceptionDetails.exception?.description}` : r.result.value;
    await new Promise((r2) => setTimeout(r2, wait));
  }
  const facts = (await s("Runtime.evaluate", {
    expression: "({innerWidth, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight})",
    returnByValue: true,
  })).result.value;

  const shotParams = { format: "png" };
  if (flag("full")) {
    shotParams.captureBeyondViewport = true;
    shotParams.clip = { x: 0, y: 0, width, height: Math.min(facts.scrollHeight, 12000), scale: 1 };
  }
  const { data } = await s("Page.captureScreenshot", shotParams);
  writeFileSync(out, Buffer.from(data, "base64"));
  console.log(JSON.stringify({ ...facts, overflowX: facts.scrollWidth > facts.innerWidth, evalResult, consoleErrors }, null, 2));
} finally {
  ws.close();
  chrome.kill();
  setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold files */ } }, 500);
}
