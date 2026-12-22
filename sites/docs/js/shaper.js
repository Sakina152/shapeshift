// PageShaper: every way the page can be reshaped, each one undoable.
//
// The agents' site actions (site-actions.js) and the page's own buttons call these
// methods. Each change is recorded with its own undo, shown on the page as an
// "Adapted for you · Undo" tag, and listed in the shape bar with "Undo all".
//
// All text the model supplies is inserted with textContent, never as HTML.

import { TERMS } from "./terms.js";
import { sectionTextOf } from "./guide-text.js";
import { buildShapedLink, parseShape } from "./shape-link.js";

const MAX_TEXT = 400;

export class PageShaper {
  /**
   * :param page: The DocsPage that owns the sections.
   */
  constructor(page) {
    this.page = page;
    this.root = page.root;
    this.changes = []; // {id, kind, label, sections, undo, tags}
    this.nextId = 1;
    this.feedbackOutbox = PageShaper.loadOutbox();
    this.bar = this.root.querySelector("#shape-bar");
    this.root.querySelector("#shape-undo-all")?.addEventListener("click", () => this.resetPage());
    this.renderBar();
  }

  // ---------------------------------------------------------------- reading

  /**
   * The page's current shape: sections in order, preferences, active changes, terms.
   *
   * :return: Plain JSON for the agents.
   */
  getPageState() {
    return {
      sections: this.page.getOutline(),
      preferences: { ...this.page.prefs },
      activeChanges: this.changes.map((c) => ({ id: c.id, kind: c.kind, label: c.label, sections: c.sections })),
      readingPath: this.currentPath,
      glossaryTerms: Object.keys(TERMS),
      partnerPages: this.page.partners || [],
    };
  }

  /**
   * The plain text of one section, as written by the maintainers.
   *
   * :param sectionId: A section id.
   * :return: {ok, id, title, text} or a refusal.
   */
  getSectionText(sectionId) {
    return sectionTextOf(this.root, sectionId);
  }

  /**
   * Build a link that opens this guide already shaped for a reader.
   *
   * :param shape: See shape-link.js buildShapedLink.
   */
  makeShapedLink(shape) {
    return buildShapedLink(new URL("./", document.baseURI).href, shape);
  }

  /**
   * Apply a shaped link's changes when the page opens with one. No AI call: the
   * changes are the ones the link names, and each keeps its Undo.
   *
   * :param search: location.search.
   * :return: How many changes were made, or 0 when the URL holds no shape.
   */
  applyShapeFromUrl(search = location.search) {
    const shape = parseShape(search);
    if (!shape) return 0;
    const result = this.applyShape({
      ...shape,
      path: shape.read_first.length >= 2 ? shape.read_first.map((id) => ({ section_id: id, why: "" })) : [],
      reason: shape.note || "suggested by your study agent",
      skip_reason: "your study agent thinks you can skip it for now",
    });
    // Keep the address clean, so a reload or a bookmark shows the original guide.
    history.replaceState(null, "", location.pathname + location.hash);
    return result.ok ? result.change_ids.length : 0;
  }

  /**
   * Reshape the guide in one step: code language, sections first, sections to skip, a
   * "before you start" box and a reading path. Everything is checked before anything
   * changes, so a refusal leaves the page as it was. Each part is its own change with
   * its own Undo, exactly as if the separate actions had been called.
   *
   * :param shape: {code_language, shell, read_first, skip, skip_reason, missing_terms,
   *   path: [{section_id, why}], path_title, reason}; every field optional.
   * :returns: {ok, change_ids, done} or a refusal.
   */
  applyShape(shape = {}) {
    const first = [...new Set(shape.read_first ?? [])];
    const skip = [...new Set(shape.skip ?? [])];
    const terms = [...new Set(shape.missing_terms ?? [])];
    const path = (shape.path ?? []).filter((s) => s && s.section_id);
    const unknown = (ids) => ids.filter((id) => !this.page.section(id));
    if (unknown(first).length) return PageShaper.refuse(`No section ${unknown(first).join(", ")}.`, "read_first");
    if (unknown(skip).length) return PageShaper.refuse(`No section ${unknown(skip).join(", ")}.`, "skip");
    const pathIds = path.map((s) => s.section_id);
    if (unknown(pathIds).length) return PageShaper.refuse(`No section ${unknown(pathIds).join(", ")}.`, "path");
    const clash = skip.filter((id) => first.includes(id) || pathIds.includes(id));
    if (clash.length) return PageShaper.refuse(`Do not skip a section the reader should read: ${clash.join(", ")}.`, "skip");
    if (skip.length >= this.page.sectionIds().length) return PageShaper.refuse("Leave at least one section open.", "skip");
    const badTerms = terms.filter((t) => !TERMS[t]);
    if (badTerms.length) return PageShaper.refuse(`Unknown term ${badTerms.join(", ")}.`, "missing_terms");
    const boxAt = first[0] ?? pathIds[0];
    if (terms.length && !boxAt) return PageShaper.refuse("Missing terms need a section to read first.", "missing_terms");

    const reason = PageShaper.clip(shape.reason || "picked for your goal", 100);
    const ids = [];
    const done = [];
    const keep = (r, what) => {
      if (r?.change_id) { ids.push(r.change_id); done.push(what); }
    };
    if (shape.code_language || shape.shell) keep(this.setCodeLanguage(shape.code_language, shape.shell), "code language");
    if (first.length) keep(this.moveSectionsFirst(first, reason), "sections first");
    if (skip.length) keep(this.setCollapsed(skip, true, shape.skip_reason || "you can skip this for now"), "sections collapsed");
    if (terms.length) keep(this.addPrereqBox(boxAt, terms), "before-you-start box");
    if (path.length) keep(this.setReadingPath(path, shape.path_title), "reading path");
    return { ok: true, change_ids: ids, done: done.length ? `Changed: ${done.join(", ")}.` : "Nothing needed changing." };
  }

  // ---------------------------------------------------------------- reshaping

  /**
   * Move sections to the top of the guide, in the given order. Others keep their order.
   *
   * :param ids: Section ids to put first.
   * :param reason: A short reason shown to the reader.
   */
  moveSectionsFirst(ids, reason) {
    const bad = ids.filter((id) => !this.page.section(id));
    if (bad.length) return PageShaper.refuse(`No section ${bad.join(", ")}.`, "section_ids");
    const unique = [...new Set(ids)];
    const before = this.currentOrder();
    const after = [...unique, ...before.filter((id) => !unique.includes(id))];
    if (after.join() === before.join()) return { ok: true, unchanged: true, note: "Those sections are already first." };
    this.applyOrder(after);
    return this.record({
      kind: "reorder",
      label: reason ? `Moved up: ${PageShaper.clip(reason, 80)}` : "Moved up for you",
      sections: unique,
      tagSections: unique,
      undo: () => this.applyOrder(before.filter((id) => this.page.section(id))),
    });
  }

  /**
   * Collapse or expand sections.
   *
   * :param ids: Section ids.
   * :param collapsed: True to collapse, false to expand.
   * :param reason: A short reason shown to the reader on each collapsed section.
   */
  setCollapsed(ids, collapsed, reason) {
    const bad = ids.filter((id) => !this.page.section(id));
    if (bad.length) return PageShaper.refuse(`No section ${bad.join(", ")}.`, "section_ids");
    const targets = [...new Set(ids)].filter((id) => this.page.section(id).classList.contains("is-collapsed") !== collapsed);
    if (!targets.length) return { ok: true, unchanged: true, note: `Already ${collapsed ? "collapsed" : "expanded"}.` };
    const notes = [];
    for (const id of targets) {
      const el = this.page.section(id);
      el.classList.toggle("is-collapsed", collapsed);
      el.querySelector(":scope > .collapsed-note")?.remove();
      if (collapsed) {
        const note = PageShaper.collapsedNote(reason, () => this.showOne(id));
        el.querySelector(".section-head").after(note);
        notes.push(note);
      }
      PageShaper.flash(el);
    }
    this.page.buildToc();
    return this.record({
      kind: collapsed ? "collapse" : "expand",
      label: collapsed ? `Collapsed: ${PageShaper.clip(reason || "you may not need this yet", 80)}` : "Expanded for you",
      sections: targets,
      tagSections: collapsed ? [] : targets,
      undo: () => {
        for (const id of targets) {
          const el = this.page.section(id);
          if (!el) continue;
          el.classList.toggle("is-collapsed", !collapsed);
          el.querySelector(":scope > .collapsed-note")?.remove();
        }
        this.page.buildToc();
      },
    });
  }

  /**
   * Switch code samples to a language and/or shell.
   *
   * :param language: "js", "python" or undefined to keep.
   * :param shell: "bash", "powershell" or undefined to keep.
   */
  setCodeLanguage(language, shell) {
    if (!language && !shell) return PageShaper.refuse("Give a language or a shell.", "language");
    const before = { ...this.page.prefs };
    if (language) this.page.setPreference("code", language);
    if (shell) this.page.setPreference("shell", shell);
    const changedGroups = [...this.root.querySelectorAll(".code-group")].filter((g) => g.querySelector(".code-tab")).length;
    const label = [language && `code in ${language === "js" ? "JavaScript" : "Python"}`, shell && `commands for ${shell === "bash" ? "macOS / Linux" : "Windows"}`]
      .filter(Boolean).join(", ");
    return this.record({
      kind: "code-language",
      label: `Switched ${label}`,
      sections: [],
      tagSections: [],
      undo: () => {
        this.page.setPreference("code", before.code);
        this.page.setPreference("shell", before.shell);
      },
      extra: { codeGroupsWithChoices: changedGroups },
    });
  }

  /**
   * Add a "Before you start" box to a section, defining glossary terms.
   *
   * :param sectionId: Where to add it.
   * :param termIds: Glossary term ids (see glossaryTerms in the page state).
   */
  addPrereqBox(sectionId, termIds) {
    const el = this.page.section(sectionId);
    if (!el) return PageShaper.refuse(`No section "${sectionId}".`, "section_id");
    const bad = termIds.filter((t) => !TERMS[t]);
    if (bad.length) return PageShaper.refuse(`Unknown term ${bad.join(", ")}.`, "term_ids");
    el.querySelector(":scope .prereq-box")?.remove();
    const box = document.createElement("aside");
    box.className = "prereq-box";
    const h = document.createElement("h3");
    h.textContent = "Before you start: words used below";
    const dl = document.createElement("dl");
    for (const t of [...new Set(termIds)]) {
      const dt = document.createElement("dt");
      dt.textContent = TERMS[t].term;
      const dd = document.createElement("dd");
      dd.textContent = TERMS[t].short;
      dl.append(dt, dd);
    }
    box.append(h, dl);
    el.querySelector(".section-body").prepend(box);
    PageShaper.flash(el);
    return this.record({
      kind: "prereq",
      label: `Added ${termIds.length} key term${termIds.length > 1 ? "s" : ""} to know first`,
      sections: [sectionId],
      tagSections: [sectionId],
      undo: () => box.remove(),
    });
  }

  /**
   * Show a plain-words version of a section above the original.
   *
   * :param sectionId: The section.
   * :param paragraphs: The model's plain-language paragraphs.
   */
  showSimplified(sectionId, paragraphs) {
    const el = this.page.section(sectionId);
    if (!el) return PageShaper.refuse(`No section "${sectionId}".`, "section_id");
    const clean = paragraphs.map((p) => String(p).trim()).filter(Boolean);
    if (!clean.length) return PageShaper.refuse("Give at least one paragraph.", "paragraphs");
    el.querySelector(":scope .simplified")?.remove();
    const box = document.createElement("aside");
    box.className = "simplified";
    const h = document.createElement("h3");
    h.textContent = "In plain words";
    box.append(h);
    for (const text of clean) {
      const p = document.createElement("p");
      p.textContent = PageShaper.clip(text, MAX_TEXT);
      box.append(p);
    }
    const note = document.createElement("p");
    note.className = "simplified-note";
    note.textContent = "Written by your AI model from this section's own text. The original follows below; trust it over this summary.";
    box.append(note);
    el.querySelector(".section-body").prepend(box);
    PageShaper.flash(el);
    return this.record({
      kind: "simplify",
      label: "Added a plain-words version",
      sections: [sectionId],
      tagSections: [sectionId],
      undo: () => box.remove(),
    });
  }

  /**
   * Show a personal reading path in the side rail (and at the top on small screens).
   *
   * :param steps: [{section_id, why}] in reading order.
   * :param title: A short title for the path.
   */
  setReadingPath(steps, title) {
    const bad = steps.filter((s) => !this.page.section(s.section_id)).map((s) => s.section_id);
    if (bad.length) return PageShaper.refuse(`No section ${bad.join(", ")}.`, "steps");
    const before = this.currentPath;
    this.renderPath({ title: PageShaper.clip(title || "Your path", 60), steps: steps.map((s) => ({ section_id: s.section_id, why: PageShaper.clip(s.why || "", 90) })) });
    return this.record({
      kind: "path",
      label: "Built your reading path",
      sections: steps.map((s) => s.section_id),
      tagSections: [],
      undo: () => this.renderPath(before),
    });
  }

  /**
   * The reader opened one collapsed section: undo the collapse for that section only.
   *
   * :param id: The section id.
   */
  showOne(id) {
    const el = this.page.section(id);
    el.classList.remove("is-collapsed");
    el.querySelector(":scope > .collapsed-note")?.remove();
    const change = this.changes.find((c) => c.kind === "collapse" && c.sections.includes(id));
    if (change) {
      change.sections = change.sections.filter((s) => s !== id);
      if (!change.sections.length) {
        this.changes.splice(this.changes.indexOf(change), 1);
        this.renderBar();
      }
    }
    this.page.buildToc();
    el.scrollIntoView({ block: "start" });
  }

  /** Undo every change, newest first. */
  resetPage() {
    const count = this.changes.length;
    while (this.changes.length) this.undoChange(this.changes[this.changes.length - 1].id);
    return { ok: true, undone: count };
  }

  /**
   * Undo one change by id.
   *
   * :param changeId: Such as "c3".
   */
  undoChange(changeId) {
    const i = this.changes.findIndex((c) => c.id === changeId);
    if (i < 0) return PageShaper.refuse(`No active change "${changeId}".`, "change_id");
    const [change] = this.changes.splice(i, 1);
    change.undo();
    change.tags.forEach((t) => t.remove());
    for (const id of change.sections) {
      const el = this.page.section(id);
      if (el && !this.changes.some((c) => c.tagSections.includes(id))) el.classList.remove("is-adapted");
    }
    this.renderBar();
    return { ok: true, undone: change.id, label: change.label };
  }

  // ---------------------------------------------------------------- feedback (irreversible)

  /**
   * Send feedback about a section to the maintainers. Irreversible: the runtime asks the
   * visitor to confirm before this runs.
   *
   * Demo: the "maintainers' inbox" is this browser's storage; nothing leaves the browser.
   *
   * :param sectionId: The section the feedback is about.
   * :param kind: confusing, outdated, missing_example or error.
   * :param message: The visitor's feedback.
   */
  sendFeedback(sectionId, kind, message) {
    const el = this.page.section(sectionId);
    if (!el) return PageShaper.refuse(`No section "${sectionId}".`, "section_id");
    const text = String(message || "").trim();
    if (text.length < 5) return PageShaper.refuse("The message is too short.", "message");
    const receipt = {
      receipt_id: `FB-${Date.now().toString(36).toUpperCase()}`,
      section_id: sectionId,
      section_title: PageShaper.titleOf(el),
      kind,
      message: PageShaper.clip(text, 500),
      sent_at: new Date().toISOString(),
      delivery: "demo: stored in this browser's maintainers' inbox",
    };
    this.feedbackOutbox.push(receipt);
    try {
      localStorage.setItem("shapeshift.feedback.v1", JSON.stringify(this.feedbackOutbox));
    } catch {
      /* storage blocked: the receipt still stands for this visit */
    }
    return { ok: true, ...receipt };
  }

  static loadOutbox() {
    try {
      return JSON.parse(localStorage.getItem("shapeshift.feedback.v1") || "[]");
    } catch {
      return [];
    }
  }

  // ---------------------------------------------------------------- internals

  record({ kind, label, sections, tagSections, undo, extra }) {
    const change = { id: `c${this.nextId++}`, kind, label, sections, tagSections, undo, tags: [] };
    for (const id of tagSections) {
      const el = this.page.section(id);
      el.classList.add("is-adapted");
      const tag = this.makeTag(change);
      el.querySelector(".section-head").after(tag);
      change.tags.push(tag);
    }
    this.changes.push(change);
    this.renderBar();
    return { ok: true, change_id: change.id, done: label, ...(extra || {}) };
  }

  makeTag(change) {
    const tag = document.createElement("p");
    tag.className = "adapted-tag";
    tag.dataset.change = change.id;
    const text = document.createElement("span");
    text.textContent = `✦ ${change.label}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Undo";
    btn.addEventListener("click", () => this.undoChange(change.id));
    tag.append(text, " · ", btn);
    return tag;
  }

  renderBar() {
    if (!this.bar) return;
    const n = this.changes.length;
    this.bar.hidden = n === 0;
    const count = this.root.querySelector("#shape-count");
    if (count) count.textContent = `${n} change${n === 1 ? "" : "s"}`;
    const list = this.root.querySelector("#shape-list");
    if (list) {
      list.replaceChildren(...this.changes.map((c) => {
        const li = document.createElement("li");
        const span = document.createElement("span");
        span.textContent = c.label;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "link-btn";
        btn.textContent = "Undo";
        btn.addEventListener("click", () => this.undoChange(c.id));
        li.append(span, btn);
        return li;
      }));
    }
  }

  currentOrder() {
    return [...this.root.querySelectorAll("#content > .doc-section")].map((s) => s.id);
  }

  applyOrder(ids) {
    // Every section is re-inserted just before the assistant, in the new order. The shape
    // bar and inline path sit before all sections and are not moved.
    // The DOM changes synchronously, so the action's result matches the page; the slide
    // animation (FLIP) is only visual.
    const container = this.root.querySelector("#content");
    const assistant = container.querySelector("#assistant");
    const sections = ids.map((id) => this.page.section(id));
    const before = new Map(sections.map((el) => [el, el.getBoundingClientRect().top]));
    for (const el of sections) container.insertBefore(el, assistant);
    this.page.buildToc();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of sections) {
      const delta = before.get(el) - el.getBoundingClientRect().top;
      if (Math.abs(delta) < 2) continue;
      el.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  }

  renderPath(path) {
    this.currentPath = path || null;
    const targets = [
      { list: this.root.querySelector("#path-list"), empty: this.root.querySelector("#path-empty"), title: this.root.querySelector("#path-title") },
      { list: this.root.querySelector("#path-inline-list"), empty: null, title: this.root.querySelector("#path-inline-title"), card: this.root.querySelector("#path-inline") },
    ];
    for (const t of targets) {
      if (!t.list) continue;
      t.list.replaceChildren();
      if (t.card) t.card.hidden = !path;
      if (t.title) t.title.textContent = path ? path.title : "Your path";
      t.list.hidden = !path;
      if (t.empty) t.empty.hidden = Boolean(path);
      if (!path) continue;
      let minutes = 0;
      for (const step of path.steps) {
        const el = this.page.section(step.section_id);
        minutes += Number(el.dataset.minutes) || 0;
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${step.section_id}`;
        a.textContent = PageShaper.titleOf(el);
        li.append(a);
        if (step.why) {
          const why = document.createElement("span");
          why.className = "path-why";
          why.textContent = step.why;
          li.append(why);
        }
        t.list.append(li);
      }
      const total = document.createElement("li");
      total.className = "path-total";
      total.textContent = `About ${minutes} min of reading`;
      t.list.append(total);
    }
  }

  static collapsedNote(reason, onShow) {
    const note = document.createElement("p");
    note.className = "collapsed-note";
    const span = document.createElement("span");
    span.textContent = `Collapsed for you${reason ? `: ${PageShaper.clip(reason, 100)}` : ""}. `;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-btn";
    btn.textContent = "Show section";
    btn.addEventListener("click", onShow);
    note.append(span, btn);
    return note;
  }

  static titleOf(el) {
    return el.querySelector(".section-head h2").textContent.trim();
  }

  static clip(text, max) {
    const s = String(text);
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }

  static flash(el) {
    el.classList.remove("just-changed");
    void el.offsetWidth;
    el.classList.add("just-changed");
  }

  static refuse(reason, field) {
    return { ok: false, reason, field };
  }
}
