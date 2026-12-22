// Browser test for the docs site's actions. Runs inside the page (no AI involved):
//   node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/actions.browser.js
// Evaluates to {passed, failed, results}. Set window.__KEEP_CHANGES = true before it
// (or pass ?keep in the URL) to leave the page shaped for a screenshot.
(async () => {
  const { definitions, registerActions } = await import("/site-actions.js");
  const { Docs } = await import("/js/docs.js");
  const results = [];
  const check = (name, cond, detail = "") => results.push({ name, ok: Boolean(cond), detail: cond ? "" : String(detail) });
  const byName = Object.fromEntries(definitions().map((d) => [d.name, d]));
  const run = (name, args = {}) => byName[name].execute(args);
  const order = () => [...document.querySelectorAll("#content > .doc-section")].map((s) => s.id);
  const visibleLang = (group) => document.querySelector(`[data-code="${group}"] > pre:not([hidden])`)?.dataset.lang;

  // 1. Registration and schemas use only keywords the runtime accepts.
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
  check("registers 14 actions", registered.length === 14, registered.length);
  check("schemas use allowed keywords only", badKeys.length === 0, badKeys.join("; "));
  check("effects are valid", registered.every((d) => ["read", "write", "irreversible"].includes(d.effect)));
  check("only send_feedback is irreversible", registered.filter((d) => d.effect === "irreversible").map((d) => d.name).join() === "send_feedback");

  // 2. Reads.
  const original = order();
  const prefsBefore = { ...Docs.page.prefs };
  const state = run("get_page_state");
  check("page state lists 14 sections", state.sections.length === 14, state.sections.length);
  check("page state lists glossary terms", state.glossaryTerms.includes("cors"));
  const signals = run("get_reader_signals");
  check("reader signals have expected fields", "sectionsRead" in signals && "copiedCode" in signals && "preferences" in signals);
  const text = run("get_section_text", { section_id: "partners" });
  check("section text is plain and grounded", text.ok && text.text.includes("network name") && !text.text.includes("Copy"), text.text?.slice(0, 80));

  const link = run("make_shaped_link", { code_language: "python", read_first: ["quickstart", "publishing"], skip: ["overview"], missing_terms: ["cors"], path_title: "Live today" });
  const lq = link.ok ? new URL(link.url).searchParams : new URLSearchParams();
  check("make_shaped_link builds a link", link.ok && lq.get("shape") === "1" && lq.get("first") === "quickstart,publishing" && lq.get("lang") === "python", JSON.stringify(link));
  const linkBad = Docs.shaper.makeShapedLink({ read_first: ["nope"] });
  check("make_shaped_link refuses unknown ids", linkBad.ok === false);

  const clash = run("apply_shape", { read_first: ["quickstart"], skip: ["quickstart"], reason: "x" });
  check("apply_shape refuses a skipped section that is also read first, changing nothing", clash.ok === false && clash.field === "skip" && Docs.shaper.changes.length === 0, JSON.stringify(clash));
  const shaped = run("apply_shape", {
    code_language: "python", shell: "powershell",
    read_first: ["quickstart", "publishing"], skip: ["extensions"], skip_reason: "later",
    missing_terms: ["cors"], path: [{ section_id: "quickstart", why: "start" }, { section_id: "publishing", why: "go live" }],
    path_title: "Live today", reason: "you want to publish today",
  });
  check("apply_shape makes 5 undoable changes in one call", shaped.ok && shaped.change_ids.length === 5
    && document.querySelector("#content > .doc-section").id === "quickstart"
    && document.querySelector("#extensions").classList.contains("is-collapsed")
    && document.querySelectorAll("#path-list li:not(.path-total)").length === 2, JSON.stringify(shaped));
  Docs.shaper.resetPage();

  // 3. Writes.
  const r1 = run("move_sections_first", { section_ids: ["publishing", "testing"], reason: "you want to deploy today" });
  check("move_sections_first reorders", r1.ok && order()[0] === "publishing" && order()[1] === "testing", order().slice(0, 3));
  check("toc follows new order", document.querySelector("#toc a")?.dataset.target === "publishing");
  check("moved section shows an undo tag", document.querySelector("#publishing .adapted-tag button")?.textContent === "Undo");

  const r2 = run("set_sections_collapsed", { section_ids: ["overview", "how-it-works"], collapsed: true, reason: "you already know the idea" });
  check("collapse works", r2.ok && document.querySelector("#overview").classList.contains("is-collapsed"));
  check("collapsed note shows reason", document.querySelector("#overview .collapsed-note")?.textContent.includes("you already know the idea"));

  const r3 = run("set_code_language", { language: "python", shell: "powershell" });
  check("code switches to python", r3.ok && visibleLang("network-write") === "python", visibleLang("network-write"));
  check("commands switch to powershell", visibleLang("conformance") === "powershell", visibleLang("conformance"));

  const r4 = run("add_prereq_box", { section_id: "quickstart", term_ids: ["cors", "manifest"] });
  check("prereq box added with glossary text", r4.ok && document.querySelector("#quickstart .prereq-box dd")?.textContent.includes("Access-Control-Allow-Origin"));

  const evil = '<img src=x onerror="window.__pwned=1">Plain words.';
  const r5 = run("show_simplified_section", { section_id: "partners", paragraphs: [evil, "Second paragraph."] });
  const simp = document.querySelector("#partners .simplified");
  check("simplified box shown", r5.ok && simp?.querySelectorAll("p").length === 3);
  check("model text is not parsed as HTML", !simp?.querySelector("img") && simp?.textContent.includes("<img") && !window.__pwned);

  const r6 = run("set_reading_path", { title: "Live today", steps: [{ section_id: "quickstart", why: "the four steps" }, { section_id: "publishing", why: "HTTPS and CORS" }, { section_id: "testing", why: "pass the checker" }] });
  check("reading path rendered", r6.ok && document.querySelectorAll("#path-list li a").length === 3 && document.querySelector("#path-title").textContent === "Live today");
  check("path shows total minutes", document.querySelector("#path-list .path-total")?.textContent.includes("13 min"), document.querySelector("#path-list .path-total")?.textContent);

  check("shape bar visible with 6 changes", !document.querySelector("#shape-bar").hidden && document.querySelector("#shape-count").textContent === "6 changes", document.querySelector("#shape-count").textContent);

  // 4. Refusals change nothing.
  const bad1 = Docs.shaper.moveSectionsFirst(["nope"], "x");
  check("unknown section is refused", bad1.ok === false && bad1.field === "section_ids");
  const bad2 = Docs.shaper.addPrereqBox("quickstart", ["not-a-term"]);
  check("unknown term is refused", bad2.ok === false);
  const bad3 = Docs.shaper.undoChange("c999");
  check("unknown change id is refused", bad3.ok === false);
  check("refusals left 6 changes", Docs.shaper.changes.length === 6, Docs.shaper.changes.length);

  // 5. Undo one, show one, and keep the rest.
  const u = run("undo_change", { change_id: r4.change_id });
  check("undo removes the prereq box", u.ok && !document.querySelector("#quickstart .prereq-box"));
  Docs.shaper.showOne("how-it-works");
  check("Show section expands only that one", !document.querySelector("#how-it-works").classList.contains("is-collapsed") && document.querySelector("#overview").classList.contains("is-collapsed"));

  // 6. Irreversible action returns a receipt.
  const fb = run("send_feedback", { section_id: "partners", kind: "confusing", message: "The URL anatomy took me a while." });
  check("feedback returns a receipt", fb.ok && /^FB-/.test(fb.receipt_id), JSON.stringify(fb));
  const fbBad = Docs.shaper.sendFeedback("partners", "confusing", "no");
  check("too-short feedback is refused", fbBad.ok === false);

  const keep = window.__KEEP_CHANGES || location.search.includes("keep");
  if (!keep) {
    // 7. Reset restores the maintainers' page exactly.
    const reset = run("reset_page");
    await new Promise((r) => setTimeout(r, 400)); // let a view transition finish
    check("reset undoes everything", reset.ok && Docs.shaper.changes.length === 0);
    check("reset restores original order", order().join() === original.join(), order().slice(0, 3));
    check("reset removes tags, boxes and collapse", !document.querySelector(".adapted-tag, .simplified, .prereq-box, .doc-section.is-collapsed, .doc-section.is-adapted"));
    check("reset restores code preferences", Docs.page.prefs.code === prefsBefore.code && Docs.page.prefs.shell === prefsBefore.shell, JSON.stringify(Docs.page.prefs));
    check("reset hides path and bar", document.querySelector("#path-list").hidden && document.querySelector("#shape-bar").hidden);
  }

  const failed = results.filter((r) => !r.ok);
  return { passed: results.length - failed.length, failed: failed.length, failures: failed };
})()
