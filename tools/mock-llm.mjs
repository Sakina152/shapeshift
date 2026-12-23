// A stand-in AI provider for end-to-end tests with no key: an OpenAI-compatible
// /v1/chat/completions endpoint (streaming) that plays a fixed script per agent.
// It drives the real runtime through the real network, tools and page actions,
// and logs every request with the agent, what it answered and the time.
//
//   node tools/mock-llm.mjs [--port 8099] [--delay 4000] [--fail-summary] [--dump <dir>]
//
// --dump writes every request body to <dir>, numbered, to see where the tokens go.
//
// --fail-summary answers the guide's closing summary of a goal-box reshape with HTTP 429,
// as a rate-limited free tier does, to test how the page reports it.
//
// --delay waits before each answer, to see whether a turn fits the runtime's 90 seconds
// at the speed of a real model. Point a page at it with tools/mock-llm-setup.js.

import { createServer } from "node:http";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const PORT = Number(opt("port", 8099));
const DELAY = Number(opt("delay", 0));
const FAIL_SUMMARY = args.includes("--fail-summary");
const DUMP = opt("dump", "");
let dumped = 0;
const started = Date.now();

/** Which agent is asking, from its system prompt. */
function agentOf(messages) {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const text = typeof system === "string" ? system : JSON.stringify(system);
  if (text.includes("You reshape the")) return "page_shaper";
  if (text.includes("help the Shapeshift Docs guide understand a reader")) return "reader_profiler";
  if (text.includes("You are the guide on")) return "docs_guide";
  if (text.includes("You are the reader's own study agent")) return "study_buddy";
  return "unknown";
}

/** Tool results since the last user message, by tool name. */
function resultsSinceUser(messages) {
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");
  const calls = new Map();
  for (const m of messages.slice(lastUser + 1)) {
    for (const c of m.tool_calls ?? []) calls.set(c.id, c.function.name);
  }
  return messages.slice(lastUser + 1).filter((m) => m.role === "tool").map((m) => ({ name: calls.get(m.tool_call_id), content: m.content }));
}

const call = (name, args) => ({ tool: name, args });
const SHAPE = {
  code_language: "python",
  shell: "powershell",
  read_first: ["quickstart", "publishing", "testing"],
  skip: ["overview", "extensions"],
  skip_reason: "you want to ship today; come back later",
  missing_terms: ["cors", "manifest"],
  path: [
    { section_id: "quickstart", why: "get a working site first" },
    { section_id: "publishing", why: "put it online today" },
    { section_id: "testing", why: "pass the judges' check" },
  ],
  path_title: "Live today",
  reason: "you want your site live today",
};
const SHAPED = /https?:\/\/[^\s"'()<>\\]+\?shape=1[^\s"'()<>\\]*/;
/** The first shaped link in any message, tool result or earlier answer. */
const shapedLinkIn = (messages) => {
  for (const m of [...messages].reverse()) {
    const found = String(typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "")).match(SHAPED);
    if (found) return found[0];
  }
  return "";
};
const say = (text) => ({ text });

/** The scripted next step for one agent. */
function nextStep(agent, messages, toolNames) {
  const done = resultsSinceUser(messages);
  const has = (name) => done.some((d) => d.name === name);
  const userText = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  if (agent === "docs_guide" && /^Reader:/i.test(String(userText).trim())) {
    // Called by another site's agent: answer with a shaped link.
    if (!has("website_make_shaped_link")) {
      return call("website_make_shaped_link", {
        code_language: "python", shell: "powershell",
        read_first: ["partners", "manifest"], skip: ["overview"],
        missing_terms: ["peer", "consent-card"], path_title: "Add a partner site",
        note: "you want to add a partner site",
      });
    }
    return say(`Read "Calling another site's agents" first, then "The site manifest". [Open the guide shaped for this reader](${shapedLinkIn(messages)})`);
  }
  if (agent === "study_buddy") {
    if (/save it/i.test(String(userText))) {
      if (!has("website_add_to_study_plan")) {
        return call("website_add_to_study_plan", { title: "Add a partner site", url: shapedLinkIn(messages), why: "Partner section first, with Python and PowerShell" });
      }
      return say("Saved to your study plan.");
    }
    if (!has("website_get_my_profile")) return call("website_get_my_profile", {});
    if (!has("shapeshift_docs")) {
      return call("shapeshift_docs", { request: "Reader: Python, Windows, new to agents, wants to add a partner site. What to read + shaped link?" });
    }
    return say(`Shapeshift Docs says: read the partner section first, then the manifest. [Open your shaped guide](${shapedLinkIn(messages)}): opening it reshapes the guide for you, with an Undo for every change. Want me to save it to your study plan?`);
  }
  if (agent === "docs_guide" && /^About me and my goal/.test(String(userText)) && /From the page/.test(String(userText))) {
    // The goal box sends the section list, so the guide reshapes in one call.
    if (!has("website_apply_shape")) return call("website_apply_shape", SHAPE);
    return say("I moved the quickstart and publishing sections up, switched the samples to Python and PowerShell, folded away what you can skip and built a reading path. Every change has an Undo in the bar above the guide.");
  }
  if (agent === "docs_guide") {
    if (!has("page_shaper")) return call("page_shaper", { request: `Reader's words: "${String(userText).slice(0, 300)}"` });
    return say("I moved the quickstart and publishing sections up, switched the samples to Python and PowerShell, folded away what you can skip and built a reading path. Every change has an Undo in the bar above the guide.");
  }
  if (agent === "page_shaper") {
    if (!has("website_get_page_state")) {
      return { tools: [call("website_get_page_state", {}), call("website_get_reader_signals", {})] };
    }
    if (!has("website_apply_shape")) {
      return call("website_apply_shape", SHAPE);
    }
    return say("- code: Python, PowerShell\n- first: quickstart, publishing, testing\n- collapsed: overview, extensions\n- terms box: cors, manifest\n- path: Live today");
  }
  return say(`(mock) no script for ${agent}; tools: ${toolNames.join(", ")}`);
}

/** Write one answer as an OpenAI streaming response. */
function stream(res, step) {
  const chunk = (delta, finish = null) =>
    res.write(`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 0, model: "mock", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  chunk({ role: "assistant" });
  const tools = step.tools ?? (step.tool ? [step] : []);
  if (tools.length) {
    tools.forEach((t, index) => chunk({ tool_calls: [{ index, id: `call_${Date.now()}_${index}`, type: "function", function: { name: t.tool, arguments: JSON.stringify(t.args) } }] }));
    chunk({}, "tool_calls");
  } else {
    for (const part of step.text.match(/.{1,40}/gs)) chunk({ content: part });
    chunk({}, "stop");
  }
  res.write("data: [DONE]\n\n");
  res.end();
}

createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (req.method === "GET" && req.url.endsWith("/models")) {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ object: "list", data: [{ id: "mock", object: "model" }] }));
  }
  if (req.method !== "POST" || !req.url.endsWith("/chat/completions")) return res.writeHead(404).end();
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    const payload = JSON.parse(body || "{}");
    const messages = payload.messages ?? [];
    const toolNames = (payload.tools ?? []).map((t) => t.function?.name);
    const agent = agentOf(messages);
    const step = nextStep(agent, messages, toolNames);
    const what = step.text ? "answer" : (step.tools ?? [step]).map((t) => t.tool).join(" + ");
    const t = ((Date.now() - started) / 1000).toFixed(1);
    const chars = (key) => JSON.stringify(payload[key] ?? "").length;
    console.log(`${t}s  ${agent.padEnd(15)} -> ${what}   [~${Math.round(body.length / 4)} tokens: messages ~${Math.round(chars("messages") / 4)}, tools ~${Math.round(chars("tools") / 4)}]`);
    if (DUMP) writeFileSync(`${DUMP}/${String(++dumped).padStart(2, "0")}-${agent}.json`, JSON.stringify(payload, null, 1));
    setTimeout(() => {
      if (FAIL_SUMMARY && agent === "docs_guide" && step.text && /^About me and my goal/.test(String([...messages].reverse().find((m) => m.role === "user")?.content ?? ""))) {
        res.writeHead(429, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: { message: "Rate limit reached for model `mock` on tokens per minute (TPM)", type: "tokens", code: "rate_limit_exceeded" } }));
      }
      if (payload.stream === false) {
        res.setHeader("Content-Type", "application/json");
        const tools = step.tools ?? (step.tool ? [step] : []);
        const message = tools.length
          ? { role: "assistant", content: null, tool_calls: tools.map((x, i) => ({ id: `call_${i}`, type: "function", function: { name: x.tool, arguments: JSON.stringify(x.args) } })) }
          : { role: "assistant", content: step.text };
        return res.end(JSON.stringify({ id: "mock", object: "chat.completion", model: "mock", choices: [{ index: 0, message, finish_reason: tools.length ? "tool_calls" : "stop" }] }));
      }
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      stream(res, step);
    }, DELAY);
  });
}).listen(PORT, "127.0.0.1", () => console.log(`mock model on http://127.0.0.1:${PORT}/v1 (delay ${DELAY} ms)`));
