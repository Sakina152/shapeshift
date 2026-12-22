// Browser test for My Study Agent's actions. Runs inside the page (no AI involved):
//   node tools/shot.mjs "http://[::1]:8092/" out.png --eval-file tests/my-agent.browser.js
// Evaluates to {passed, failed, failures}. It saves and restores this browser's profile
// and study plan, so it leaves the page as it found it. Set window.__KEEP_PLAN = true
// before it (or pass ?keep in the URL) to leave a demo profile and plan for a screenshot.
(async () => {
  const { definitions, registerActions } = await import("/site-actions.js");
  const { App } = await import("/js/app.js");
  const { AssistantMount } = await import("/site.js");
  const { ActionRegistry } = await import("/runtime/actions.js");
  const { filterSlyData, allowedDownstreamSly } = await import("/runtime/kernel.js");
  const Store = App.store;
  const results = [];
  const check = (name, cond, detail = "") => results.push({ name, ok: Boolean(cond), detail: cond ? "" : String(detail) });
  const byName = Object.fromEntries(definitions().map((d) => [d.name, d]));
  const run = (name, args = {}) => byName[name].execute(args);
  const planDom = () => [...document.querySelectorAll("#plan-list .plan-item")];
  const tick = () => new Promise((r) => setTimeout(r, 50));

  // Keep the reader's own data and restore it at the end.
  const saved = { profile: localStorage.getItem("my-study-agent:profile"), plan: localStorage.getItem("my-study-agent:plan") };
  localStorage.removeItem("my-study-agent:profile");
  localStorage.removeItem("my-study-agent:plan");
  App.page.render();

  try {
    // 1. Registration: the runtime's own registry accepts every definition.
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
    check("registers 5 actions", registered.length === 5, registered.length);
    check("schemas use allowed keywords only", badKeys.length === 0, badKeys.join("; "));
    check("only clear_my_profile is irreversible", registered.filter((d) => d.effect === "irreversible").map((d) => d.name).join() === "clear_my_profile");
    const manifest = await (await fetch("/agent-manifest.json")).json();
    check("manifest agentTools match the actions", manifest.actions.agentTools.join() === registered.map((d) => d.name).join(), manifest.actions.agentTools);
    const registry = new ActionRegistry();
    const scope = { base: `${location.origin}/`, network: "my_study_agent" };
    let refs = {};
    try {
      for (const d of definitions()) refs[d.name] = registry.register(scope, d);
      check("the runtime's registry accepts every action", Object.keys(refs).length === 5);
    } catch (error) {
      check("the runtime's registry accepts every action", false, error.message);
    }
    check("get_my_profile says the name stays private", /never returns the reader's name/.test(byName.get_my_profile.description));

    // 2. Partners come from the network's link_labels.
    const network = await (await fetch("/my_study_agent.network.json")).json();
    const docsNetworkUrl = Object.keys(network.link_labels).find((u) => u.endsWith("/shapeshift_docs"));
    const docsOrigin = new URL(docsNetworkUrl).origin;
    check("partner list read from link_labels", App.partners.list.some((p) => p.origin === docsOrigin && p.name === "Shapeshift Docs"), JSON.stringify(App.partners.list));
    check("page names the partner with a link", document.querySelector("#partner-line a")?.href === `${docsOrigin}/`);

    // 3. No profile yet.
    const empty = run("get_my_profile");
    check("no profile: has_profile false with a note", empty.ok && empty.has_profile === false && empty.note && !empty.sly_data, JSON.stringify(empty));

    // 4. Profile form saves; refusals change nothing.
    const badProfile = Store.saveProfile({ code_language: "ruby", os: "windows", experience: "new" });
    check("unknown language is refused", badProfile.ok === false && badProfile.field === "code_language", JSON.stringify(badProfile));
    check("refused profile saved nothing", Store.profile() === null);
    const form = document.querySelector("#profile-form");
    form.querySelector('input[name="code_language"][value="python"]').checked = true;
    form.querySelector('input[name="os"][value="windows"]').checked = true;
    form.querySelector('input[name="experience"][value="new"]').checked = true;
    form.elements.goal.value = "Link my bakery site with a partner site";
    form.elements.display_name.value = "Riya";
    form.requestSubmit();
    await tick();
    const stored = Store.profile();
    check("form saves the profile", stored?.code_language === "python" && stored?.os === "windows" && stored?.experience === "new" && stored?.display_name === "Riya", JSON.stringify(stored));
    check("page greets by the private name", document.querySelector("#hello-name").textContent === "Riya");

    // 5. get_my_profile: the model never gets the display name.
    const profile = run("get_my_profile");
    const { sly_data: privateCopy, ...modelPart } = profile;
    check("get_my_profile returns language, OS, experience, goal", modelPart.has_profile && modelPart.code_language === "python" && modelPart.os === "windows" && modelPart.shell === "powershell" && modelPart.experience === "new" && modelPart.goal.includes("bakery"), JSON.stringify(modelPart));
    check("display name never in what the model reads", !JSON.stringify(modelPart).includes("Riya") && !("display_name" in modelPart), JSON.stringify(modelPart));
    check("get_my_profile lists partner pages", modelPart.partnerPages?.[0]?.url === `${docsOrigin}/`, JSON.stringify(modelPart.partnerPages));
    check("private copy holds the name for sly_data", privateCopy?.display_name === "Riya" && privateCopy?.code_language === "python", JSON.stringify(privateCopy));

    // 6. Through the runtime: sly_data is taken out of the result, and the allow rule
    //    forwards only code_language to the partner network.
    if (refs.get_my_profile) {
      const plan = registry.prepare({ kind: "action", action: refs.get_my_profile, arguments: {} });
      const [receipt] = await registry.execute(plan, async () => true, "test");
      check("runtime strips sly_data from the receipt the model reads", receipt.status === "succeeded" && !("sly_data" in receipt.result) && !JSON.stringify(receipt.result).includes("Riya"), JSON.stringify(receipt));
      check("runtime keeps the private fields apart", receipt.slyData?.display_name === "Riya" && receipt.slyData?.code_language === "python", JSON.stringify(receipt.slyData));
      const buddy = network.tools.find((t) => t.name === "study_buddy");
      const rule = allowedDownstreamSly(buddy);
      check("allow rule names one field, not true or *", Array.isArray(rule) && rule.join() === "code_language", JSON.stringify(rule));
      const toPartner = filterSlyData(receipt.slyData, rule);
      check("partner gets only code_language", JSON.stringify(toPartner) === JSON.stringify({ code_language: "python" }), JSON.stringify(toPartner));
      check("display name absent at the partner", !JSON.stringify(toPartner).includes("Riya"));
    }

    // 7. Study plan: add, refuse, render as text.
    const docsLink = `${docsOrigin}/?shape=1&lang=python&shell=powershell&first=partners,quickstart&title=Partner+site`;
    const add = run("add_to_study_plan", { title: "Add a partner site, Python path", url: docsLink, why: "Partners section first, Python and PowerShell samples" });
    check("add_to_study_plan saves a docs link", add.ok && add.item_id === "p1" && planDom().length === 1, JSON.stringify(add));
    check("saved link opens the docs link", planDom()[0]?.querySelector("a.plan-title")?.href === new URL(docsLink).href);
    check("saved link shows why and the date", planDom()[0]?.querySelector(".plan-why")?.textContent.includes("Partners section") && planDom()[0]?.querySelector("time")?.dateTime === new Date().toISOString().slice(0, 10));
    const dup = run("add_to_study_plan", { title: "Again", url: docsLink, why: "" });
    check("duplicate link is refused", dup.ok === false && dup.field === "url", JSON.stringify(dup));
    for (const bad of [`${docsOrigin}.evil.example/`, "https://evil.example/?shape=1", "javascript:alert(1)", "not a url", `${docsOrigin.replace("http:", "ftp:")}/`]) {
      const r = run("add_to_study_plan", { title: "Bad", url: bad, why: "x" });
      check(`refuses ${bad.slice(0, 40)}`, r.ok === false && r.field === "url", JSON.stringify(r));
    }
    const noTitle = Store.addToPlan({ title: "   ", url: `${docsOrigin}/#x`, why: "" });
    check("empty title is refused", noTitle.ok === false && noTitle.field === "title");
    check("refusals left one item", Store.plan().length === 1 && planDom().length === 1, Store.plan().length);

    const evil = '<img src=x onerror="window.__pwned=1">Read me';
    const add2 = run("add_to_study_plan", { title: evil, url: `${docsOrigin}/?shape=1&lang=python`, why: '<b onmouseover="window.__pwned=1">why</b>' });
    await tick();
    const item2 = planDom()[1];
    check("second link saved", add2.ok && add2.item_id === "p2" && planDom().length === 2, JSON.stringify(add2));
    check("model text is not parsed as HTML", item2 && !item2.querySelector("img, b") && item2.textContent.includes("<img") && !window.__pwned);

    const plan = run("get_study_plan");
    check("get_study_plan lists items with ids", plan.ok && plan.items.map((i) => i.item_id).join() === "p1,p2" && plan.items[0].url === new URL(docsLink).href, JSON.stringify(plan));

    // 8. Remove: by the agent and by the page's own button.
    const badRemove = run("unsave_from_study_plan", { item_id: "p99" });
    check("unknown item is refused", badRemove.ok === false && badRemove.field === "item_id" && Store.plan().length === 2);
    const removed = run("unsave_from_study_plan", { item_id: "p2" });
    check("unsave_from_study_plan removes it", removed.ok && Store.plan().length === 1 && planDom().length === 1, JSON.stringify(removed));
    check("page offers Undo after a removal", !document.querySelector("#plan-undo").hidden && document.querySelector("#plan-undo-text").textContent.includes("<img"));
    document.querySelector("#plan-undo-button").click();
    check("Undo puts the link back in place", Store.plan().map((i) => i.id).join() === "p1,p2" && planDom().length === 2 && document.querySelector("#plan-undo").hidden, Store.plan().map((i) => i.id));
    check("nothing left to undo is refused", Store.undoRemove().ok === false);
    run("unsave_from_study_plan", { item_id: "p2" });
    run("add_to_study_plan", { title: "Temp", url: `${docsOrigin}/?shape=1&lang=js`, why: "" });
    planDom()[1]?.querySelector("button[data-remove]")?.click();
    check("page Remove button removes it", Store.plan().length === 1 && planDom().length === 1, Store.plan().length);

    // 9. clear_my_profile: the dialog's words and details, and asking even when empty.
    const content = AssistantMount.dialogContent({ action: "clear_my_profile", origin: location.origin, effect: "irreversible", arguments: {} });
    check("clear dialog has plain words", content.title.startsWith("Forget") && content.confirm === "Delete everything" && content.decline === "Keep my notebook");
    check("clear dialog lists what is deleted", content.details["Study plan"] === "1 saved link" && content.details["Learning profile"].includes("Python"), JSON.stringify(content.details));

    // The page's own Forget me button: declining deletes nothing.
    document.querySelector("#forget-me").click();
    await tick();
    const dialog = document.querySelector("dialog.review-dialog");
    check("Forget me opens a dialog", dialog?.open);
    [...(dialog?.querySelectorAll("button") || [])].find((b) => b.textContent === "Keep my notebook")?.click();
    await tick();
    check("declining keeps everything", !document.querySelector("dialog.review-dialog") && Store.profile() && Store.plan().length === 1);

    // The runtime confirmation hook uses the same dialog; declining returns false.
    const pending = AssistantMount.review([{ action: "clear_my_profile", origin: location.origin, effect: "irreversible", arguments: {} }]);
    await tick();
    const dialog2 = document.querySelector("dialog.review-dialog");
    check("agent's clear opens the page dialog", dialog2?.querySelector("h2")?.textContent === content.title);
    [...(dialog2?.querySelectorAll("button") || [])].find((b) => b.textContent === "Keep my notebook")?.click();
    check("declined review returns false", (await pending) === false && Store.profile());

    const cleared = run("clear_my_profile");
    await tick();
    check("clear_my_profile deletes profile and plan", cleared.ok && cleared.deleted_profile && cleared.deleted_plan_items === 1 && !Store.profile() && !Store.plan().length, JSON.stringify(cleared));
    check("page forgets the name and plan", document.querySelector("#hello-name").textContent === "there" && planDom().length === 0 && !document.querySelector("#plan-empty").hidden);
    const again = run("clear_my_profile");
    check("clearing nothing deletes nothing", again.ok === true && again.deleted_profile === false && again.deleted_plan_items === 0, JSON.stringify(again));
    const emptyDialog = AssistantMount.dialogContent({ action: "clear_my_profile", origin: location.origin, effect: "irreversible", arguments: {} });
    check("dialog still asks when nothing is saved", !emptyDialog.refusal, JSON.stringify(emptyDialog).slice(0, 200));
  } catch (error) {
    check("test ran without throwing", false, error.stack || error.message);
  } finally {
    const keep = window.__KEEP_PLAN || location.search.includes("keep");
    if (keep) {
      Store.saveProfile({ code_language: "python", os: "windows", experience: "new", goal: "Link my bakery site with a partner site", display_name: "Riya" });
      const origin = App.partners.list[0]?.origin;
      if (origin) {
        Store.addToPlan({ title: "Add a partner site, Python path", url: `${origin}/?shape=1&lang=python&shell=powershell&first=partners,quickstart&title=Partner+site`, why: "Partner section first, with Python and PowerShell samples" });
        Store.addToPlan({ title: "Keys, consent and private data", url: `${origin}/?shape=1&lang=python&first=safety,private-context`, why: "Read before I share my site with others" });
      }
    } else {
      for (const [key, value] of Object.entries(saved)) {
        if (value === null) localStorage.removeItem(`my-study-agent:${key}`);
        else localStorage.setItem(`my-study-agent:${key}`, value);
      }
    }
    App.page.render();
    App.page.formStatus("");
  }

  const failed = results.filter((r) => !r.ok);
  return { passed: results.length - failed.length, failed: failed.length, failures: failed };
})()
