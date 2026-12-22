// In-page test of shapeshift.js on the example site (no AI involved). Serve the package
// folder and run, from the repo root:
//   node vendor/agentify-website/scripts/serve_site.mjs packages/shapeshift --port 8096
//   node tools/shot.mjs http://127.0.0.1:8096/example/ out.png --eval-file packages/shapeshift/example/example.test.js
// Evaluates to {passed, failed, failures}.
(async () => {
  const ex = await import("/example/example.js");
  const { bridgeActions, buildShapedLink, parseShape } = await import("/src/shapeshift.js");
  const { ss, definitions, inbox, SAMPLE } = ex;
  const results = [];
  const check = (name, cond, detail = "") => results.push({ name, ok: Boolean(cond), detail: cond ? "" : String(detail) });
  const byName = Object.fromEntries(definitions().map((d) => [d.name, d]));
  const run = (name, args = {}) => byName[name].execute(args);
  const order = () => [...document.querySelectorAll("#docs > .doc-section")].map((s) => s.id);
  const visible = (group) => document.querySelector(`[data-code="${group}"] > pre:not([hidden])`)?.dataset.lang;
  const original = order();

  // 1. Action definitions: names, enums from this page, allowed schema keywords only.
  const allowed = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "format", "title", "description", "default"]);
  const bad = [];
  const walk = (schema, path) => {
    for (const [k, v] of Object.entries(schema)) {
      if (!allowed.has(k) && !k.startsWith("x-")) bad.push(`${path}.${k}`);
      if (k === "additionalProperties" && v !== false) bad.push(`${path}.additionalProperties`);
      if (k === "properties") for (const [p, s] of Object.entries(v)) walk(s, `${path}.${p}`);
      if (k === "items") walk(v, `${path}[]`);
    }
  };
  const defs = definitions();
  defs.forEach((d) => walk(d.inputSchema, d.name));
  check("14 actions, send_feedback the only irreversible one", defs.length === 14 && defs.filter((d) => d.effect === "irreversible").map((d) => d.name).join() === "send_feedback", defs.map((d) => d.name).join());
  check("schemas use allowed keywords only", bad.length === 0, bad.join("; "));
  check("section enums are this page's ids", byName.move_sections_first.inputSchema.properties.section_ids.items.enum.join() === "install,first-sort,rules,troubleshooting");
  check("language enum comes from the options", byName.set_code_language.inputSchema.properties.language.enum.join() === "toml,yaml");

  // 2. Reads.
  const state = run("get_page_state");
  check("page state lists 4 sections and 3 terms", state.sections.length === 4 && state.glossaryTerms.length === 3, JSON.stringify(state).slice(0, 120));
  const text = run("get_section_text", { section_id: "rules" });
  check("section text has one code variant and no buttons", text.ok && text.text.includes("[[rule]]") && !text.text.includes("rules:") && !text.text.includes("Copy"), text.text);
  check("unknown section text is refused", run("get_section_text", { section_id: "nope" }).ok === false);

  // 3. apply_shape is all or nothing.
  const refused = run("apply_shape", { read_first: ["rules"], skip: ["rules"], reason: "x" });
  check("a clash is refused and changes nothing", refused.ok === false && refused.field === "skip" && ss.changes.length === 0 && order().join() === original.join());
  const badLang = run("apply_shape", { code_language: "cobol", read_first: ["rules"], reason: "x" });
  check("an unknown language is refused and changes nothing", badLang.ok === false && ss.changes.length === 0);
  const shaped = run("apply_shape", { ...SAMPLE, path: [{ section_id: "rules", why: "the main job" }, { section_id: "first-sort", why: "try it" }], reason: "you already have it" });
  check("apply_shape makes 5 changes", shaped.ok && shaped.change_ids.length === 5, JSON.stringify(shaped));
  check("rules moved first", order()[0] === "rules" && order()[1] === "first-sort", order());
  check("install collapsed with a Show button", document.querySelector("#install").classList.contains("is-collapsed") && document.querySelector("#install .collapsed-note button"));
  check("config in YAML, commands for Windows", visible("rules") === "yaml" && visible("first") === "powershell", `${visible("rules")} ${visible("first")}`);
  check("glossary box from the site's terms", document.querySelector("#rules .prereq-box dd")?.textContent === ex.TERMS.glob.short);
  check("reading path drawn with minutes", document.querySelectorAll("[data-shapeshift=path-list] li a").length === 2 && document.querySelector(".path-total")?.textContent.includes("7 min"));
  check("shape bar shows 5 changes", !document.querySelector("[data-shapeshift=bar]").hidden && document.querySelector("[data-shapeshift=count]").textContent === "5 changes");

  // 4. Model text is never parsed as HTML.
  const simp = run("show_simplified_section", { section_id: "rules", paragraphs: ['<img src=x onerror="window.__pwned=1">Rules sort files.'] });
  const box = document.querySelector("#rules .simplified");
  check("plain-words box is text only", simp.ok && !box.querySelector("img") && box.textContent.includes("<img") && !window.__pwned);

  // 5. Undo one, then reset everything.
  check("undo by id", run("undo_change", { change_id: simp.change_id }).ok && !document.querySelector("#rules .simplified"));
  check("unknown change id refused", run("undo_change", { change_id: "c99" }).ok === false);
  run("reset_page");
  check("reset restores the page", ss.changes.length === 0 && order().join() === original.join()
    && !document.querySelector(".adapted-tag, .prereq-box, .is-collapsed, .is-adapted")
    && document.querySelector("[data-shapeshift=bar]").hidden && document.querySelector("[data-shapeshift=path]").hidden);

  // 6. Shaped links: build, parse (unknown ids dropped), apply.
  const link = ss.makeShapedLink(SAMPLE);
  const q = new URL(link.url).searchParams;
  check("shaped link built", link.ok && q.get("first") === "rules,first-sort" && q.get("lang") === "yaml" && q.get("terms") === "glob", link.url);
  check("shaped link refuses unknown ids", ss.makeShapedLink({ read_first: ["nope"] }).ok === false);
  const vocab = ss.vocabulary();
  const parsed = parseShape("?shape=1&first=rules,evil&lang=constructor&terms=__proto__,glob", vocab);
  check("parse drops unknown ids", parsed.read_first.join() === "rules" && parsed.code_language === undefined && parsed.missing_terms.join() === "glob", JSON.stringify(parsed));
  check("standalone buildShapedLink", buildShapedLink("https://docs.example/x?y=1", { shell: "bash" }, vocab).url === "https://docs.example/x?shape=1&shell=bash");
  const applied = ss.applyShapeFromUrl(new URL(link.url).search);
  check("applyShapeFromUrl makes 5 changes", applied === 5 && order()[0] === "rules", applied);
  ss.resetPage();

  // 7. Feedback goes to the site's deliver() and is validated.
  const fb = run("send_feedback", { section_id: "rules", kind: "confusing", message: "What does the first match mean?" });
  check("feedback receipt", fb.ok && /^FB-/.test(fb.receipt_id) && inbox.length === 1 && fb.delivery === "kept in this page's memory", JSON.stringify(fb));
  check("unknown feedback kind refused", run("send_feedback", { section_id: "rules", kind: "spam", message: "hello there" }).ok === false && inbox.length === 1);

  // 8. Bridge reads work from the page's HTML alone.
  const bridge = bridgeActions({ pageUrl: new URL("/example/", location.href).href, sectionIds: ss.sectionIds(), terms: ex.TERMS, languages: { toml: "TOML", yaml: "YAML" }, shells: { bash: "macOS / Linux", powershell: "Windows" } });
  const bState = await bridge[0].execute({});
  check("bridge: 3 shared reads for every site", bridge.length === 3 && bridge.every((d) => d.availability === "bridge" && d.callerOrigins[0] === "*"));
  check("bridge: outline from fetched HTML", bState.sections.map((s) => s.id).join() === "install,first-sort,rules,troubleshooting", JSON.stringify(bState).slice(0, 200));
  const bText = await bridge[1].execute({ section_id: "troubleshooting" });
  check("bridge: section text", bText.ok && bText.text.includes("journal"), JSON.stringify(bText).slice(0, 200));

  // 9. WebMCP: reversible actions only.
  const { registerWebMcp } = await import("/src/webmcp.js");
  const tools = {};
  const names = registerWebMcp({ registerTool: (t) => (tools[t.name] = t) }, definitions());
  const moved = JSON.parse((await tools.move_sections_first.execute({ section_ids: ["troubleshooting"], reason: "via WebMCP" })).content[0].text);
  check("WebMCP: 13 tools, writes work", names.length === 13 && !tools.send_feedback && moved.ok && order()[0] === "troubleshooting");
  ss.resetPage();

  const failed = results.filter((r) => !r.ok);
  return { passed: results.length - failed.length, failed: failed.length, failures: failed };
})()
