// Browser test for the Concepts Desk site (sites/concepts). Runs inside the page, no AI:
//   node tools/shot.mjs http://localhost:8091/ out.png --eval-file tests/concepts.browser.js
// Evaluates to {passed, failed, failures}. It leaves the page as it found it.
(async () => {
  const { definitions, registerActions } = await import("/site-actions.js");
  const bridge = await import("/bridge/bridge-actions.js");
  const { CONCEPTS, COMPARISONS, CATEGORIES } = await import("/js/concepts-data.js");
  const { App } = await import("/js/app.js");
  const manifest = await (await fetch("/agent-manifest.json")).json();
  const network = await (await fetch("/concepts_desk.network.json")).json();
  const results = [];
  const check = (name, cond, detail = "") => results.push({ name, ok: Boolean(cond), detail: cond ? "" : String(detail) });
  const byName = Object.fromEntries(definitions().map((d) => [d.name, d]));
  const run = (name, args = {}) => byName[name].execute(args);
  const ids = CONCEPTS.map((c) => c.id);

  // 1. Content.
  check("about 30+ concepts", CONCEPTS.length >= 30, CONCEPTS.length);
  check("ids are unique kebab-case", new Set(ids).size === ids.length && ids.every((id) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)));
  const cats = CATEGORIES.map((c) => c.id);
  check("six categories", cats.join() === "basics,agents,publishing,inference,safety,protocols", cats.join());
  check("every concept has all fields", CONCEPTS.every((c) => c.term && cats.includes(c.category) && c.plain && c.analogy && c.example && c.source && c.related.length), CONCEPTS.filter((c) => !c.analogy || !c.example).map((c) => c.id).join());
  check("every category has cards", cats.every((cat) => CONCEPTS.some((c) => c.category === cat)));
  const badRelated = CONCEPTS.flatMap((c) => c.related.filter((r) => !ids.includes(r) || r === c.id).map((r) => `${c.id}->${r}`));
  check("related ids are real", badRelated.length === 0, badRelated.join());
  const required = ["agent-network", "front-agent", "manifest", "hocon", "resolved-network", "site-action", "effect", "byok", "llm-router", "default-inference", "peer-site", "caller-site", "origin", "cors", "consent-card", "private-context", "allow-rules", "mcp", "webmcp", "a2a-agent-card", "grounded-capability", "fail-closed", "unknown-outcome", "execution-limits", "coded-tools", "links-json", "untrusted-instructions", "https", "json-schema"];
  check("required concepts present", required.every((id) => ids.includes(id)), required.filter((id) => !ids.includes(id)).join());
  check("6-10 curated comparisons with real ids", COMPARISONS.length >= 6 && COMPARISONS.length <= 10 && COMPARISONS.every((p) => p.ids.length === 2 && p.ids.every((id) => ids.includes(id)) && p.difference.length > 40));

  // 2. Registration: names, effects, schemas use only keywords the runtime accepts.
  const allowed = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "format", "title", "description", "default"]);
  const badKeys = [];
  const walk = (schema, path) => {
    for (const [k, v] of Object.entries(schema)) {
      if (!allowed.has(k) && !k.startsWith("x-")) badKeys.push(`${path}.${k}`);
      if (k === "additionalProperties" && v !== false) badKeys.push(`${path}.additionalProperties must be false`);
      if (k === "properties") for (const [p, s] of Object.entries(v)) walk(s, `${path}.${p}`);
      if (k === "items") walk(v, `${path}[]`);
    }
  };
  const registered = [];
  registerActions({ register: (d) => registered.push(d) });
  registered.forEach((d) => walk(d.inputSchema, d.name));
  check("registers the 3 actions in manifest order", registered.map((d) => d.name).join() === manifest.actions.agentTools.join(), registered.map((d) => d.name).join());
  check("all actions are local-only reads", registered.every((d) => d.effect === "read" && !d.availability));
  check("schemas use allowed keywords only", badKeys.length === 0, badKeys.join("; "));
  check("id enums are the real ids", byName.get_concept.inputSchema.properties.id.enum.join() === ids.join() && byName.explain_difference.inputSchema.properties.b.enum.join() === ids.join());
  check("category enum is the real categories", byName.find_concepts.inputSchema.properties.category.enum.join() === cats.join());
  const shared = [];
  bridge.registerActions({ register: (d) => shared.push(d) });
  check("bridge shares the same 3 reads with every site", shared.map((d) => d.name).join() === registered.map((d) => d.name).join() && shared.every((d) => d.effect === "read" && d.availability === "bridge" && d.callerOrigins.length === 1 && d.callerOrigins[0] === "*"));

  // 3. Manifest and network.
  const net = manifest.networks[0];
  check("manifest names concepts_desk / concepts_librarian", net.name === "concepts_desk" && net.front_man === "concepts_librarian" && net.hocon === "./concepts_desk.network.json");
  check("manifest router is hosted Otari", manifest.llm_router.base_url === "https://api.otari.ai/api/v1" && manifest.llm_router.byok_router === "https://api.otari.ai/api/v1");
  check("no peers, closed policy", manifest.allowed_peers.length === 0 && manifest.peer_policy.mode === "closed");
  const agents = network.tools.filter((t) => t.instructions);
  check("one front agent with the three website tools", agents.length === 1 && agents[0].name === "concepts_librarian" && ["website_find_concepts", "website_get_concept", "website_explain_difference"].every((t) => agents[0].tools.includes(t)));
  check("no API key in public files", !/(sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|gsk_[A-Za-z0-9]{20,})/.test(JSON.stringify(manifest) + JSON.stringify(network)));

  // 4. find_concepts.
  const f1 = run("find_concepts", { query: "difference between MCP and a site action" });
  check("find returns MCP and site action", f1.ok && f1.matches.some((m) => m.id === "mcp") && f1.matches.some((m) => m.id === "site-action"), JSON.stringify(f1.matches?.map((m) => m.id)));
  check("find returns at most 6, only id/term/plain", f1.matches.length <= 6 && f1.matches.every((m) => Object.keys(m).join() === "id,term,plain"));
  const f2 = run("find_concepts", { query: "key", category: "inference" });
  check("category filter keeps one shelf", f2.ok && f2.count > 0 && f2.matches.every((m) => CONCEPTS.find((c) => c.id === m.id).category === "inference"), JSON.stringify(f2));
  check("byok is found by 'key' in inference", f2.matches[0]?.id === "byok", f2.matches[0]?.id);
  const f3 = run("find_concepts", { query: "sly_data" });
  check("sly_data finds private context first", f3.matches[0]?.id === "private-context", f3.matches[0]?.id);
  const f4 = run("find_concepts", { query: "banana bread recipe" });
  check("unknown topic returns no matches and says so", f4.ok && f4.count === 0 && /does not cover/.test(f4.note));
  const f5 = run("find_concepts", { query: "   " });
  check("blank query is refused with field", f5.ok === false && f5.field === "query" && f5.reason);
  const f6 = run("find_concepts", { query: "x", category: "cooking" });
  check("unknown category is refused with field", f6.ok === false && f6.field === "category");

  // 5. get_concept.
  const g1 = run("get_concept", { id: "consent-card" });
  check("get returns the full entry", g1.ok && g1.concept.analogy && g1.concept.example && g1.concept.source && g1.concept.related.every((r) => r.id && r.term));
  const g2 = run("get_concept", { id: "not-a-concept" });
  check("unknown id is refused with field", g2.ok === false && g2.field === "id");

  // 6. explain_difference.
  const d1 = run("explain_difference", { a: "site-action", b: "mcp" });
  check("curated comparison found in either order", d1.ok && d1.comparison && d1.comparison.title === "MCP vs a site action" && d1.a.id === "site-action" && d1.b.id === "mcp");
  const d2 = run("explain_difference", { a: "origin", b: "hocon" });
  check("uncurated pair says none is curated", d2.ok && d2.comparison === null && /No comparison is curated/.test(d2.note));
  const d3 = run("explain_difference", { a: "mcp", b: "mcp" });
  check("same id twice is refused", d3.ok === false && d3.field === "b");
  const d4 = run("explain_difference", { a: "nope", b: "mcp" });
  check("unknown first id is refused with field a", d4.ok === false && d4.field === "a");

  // 7. Reads change nothing on the page.
  const before = JSON.stringify(App.page.getState()) + document.querySelector("#cards").innerHTML.length;
  run("find_concepts", { query: "cors" }); run("get_concept", { id: "cors" }); run("explain_difference", { a: "cors", b: "consent-card" });
  check("actions leave the page as it was", JSON.stringify(App.page.getState()) + document.querySelector("#cards").innerHTML.length === before);

  // 8. Page: cards, search, chips, expand, related links.
  const cards = document.querySelectorAll("#cards .card");
  check("page shows one card per concept", cards.length === CONCEPTS.length, cards.length);
  check("chips: All + 6 shelves", document.querySelectorAll("#chips .chip").length === 7);
  check("pairs section lists the comparisons", document.querySelectorAll("#pairs .pair").length === COMPARISONS.length);
  const search = document.querySelector("#search");
  search.value = "consent"; search.dispatchEvent(new Event("input"));
  const visible = [...cards].filter((c) => !c.hidden).map((c) => c.dataset.id);
  check("search filters the cards", visible.length >= 1 && visible.length < CONCEPTS.length && visible.includes("consent-card"), visible.join());
  check("best match is first in the grid", document.querySelector("#cards .card:not([hidden])")?.dataset.id === "consent-card");
  check("result count says how many", /match/.test(document.querySelector("#result-count").textContent));
  search.value = "zzzzqqq"; search.dispatchEvent(new Event("input"));
  check("no match shows the empty note", !document.querySelector("#empty").hidden);
  search.value = ""; search.dispatchEvent(new Event("input"));
  document.querySelector('#chips .chip[data-category="safety"]').click();
  const safety = [...cards].filter((c) => !c.hidden);
  check("safety chip shows only safety cards", safety.length > 0 && safety.every((c) => c.dataset.shelf === "safety"));
  check("chip state is announced", document.querySelector('#chips .chip[data-category="safety"]').getAttribute("aria-pressed") === "true");
  const toggle = document.querySelector("#c-fail-closed .card-toggle");
  toggle.click();
  check("card expands with analogy and example", toggle.getAttribute("aria-expanded") === "true" && !document.querySelector("#d-fail-closed").hidden && document.querySelector("#d-fail-closed .detail-analogy").textContent.includes("fire door"));
  // fail-closed relates to network-url, which the safety shelf hides.
  document.querySelector('#d-fail-closed a.concept-link[data-concept="network-url"]').click();
  check("related link clears filters and opens its card", !document.querySelector("#c-network-url").hidden && document.querySelector("#c-network-url").classList.contains("is-open") && App.page.category === "");
  check("chips reset to All", document.querySelector('#chips .chip[data-category=""]').getAttribute("aria-pressed") === "true");
  App.page.toggleCard("fail-closed", false);
  App.page.toggleCard("network-url", false);
  history.replaceState(null, "", location.pathname);
  check("page back to all cards", App.page.getState().visible.length === CONCEPTS.length && App.page.getState().open.length === 0);

  // 9. Safety of rendering: page text comes from textContent; no inline handlers.
  check("no inline event handlers", !document.querySelector("[onclick],[onerror],[onload]"));
  check("no third-party scripts", [...document.scripts].every((s) => !s.src || new URL(s.src).origin === location.origin));
  check("network URL shown for callers", document.querySelector("#network-url").textContent === `${location.origin}/concepts_desk`, document.querySelector("#network-url").textContent);
  check("footer credits the spec (Apache-2.0)", /Apache-2\.0/.test(document.querySelector("footer").textContent) && /unofficial/.test(document.querySelector("footer").textContent));
  check("assistant mount present", document.querySelector("#agent-app [data-ns-slot=chat]") && document.querySelector("#assistant-status"));

  const failed = results.filter((r) => !r.ok);
  return { passed: results.length - failed.length, failed: failed.length, failures: failed };
})()
