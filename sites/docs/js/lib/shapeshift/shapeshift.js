// GENERATED copy of packages/shapeshift/src/shapeshift.js by scripts/sync-lib.mjs. Do not edit:
// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).
// shapeshift.js: an adaptive-page library for documentation sites.
//
// createShapeshift() reads a page's sections and reshapes them for one reader: sections
// moved first, sections collapsed, code samples in the reader's language, a "Before you
// start" glossary box, a plain-words version, a reading path. Every change is recorded
// with its own Undo, tagged on the page and listed in an optional shape bar.
//
// The page's own buttons, its agents' site actions (see actions.js), a shaped link and
// the browser's WebMCP agent all call these same methods, so they share one set of rules:
// - every id is checked against the page; a refusal is {ok: false, reason, field} and
//   changes nothing;
// - text from a model is inserted with textContent, never parsed as HTML.
//
// No dependencies. Apache-2.0.

import { markupWith, sectionTextOf, titleOf } from "./read.js";
import { buildShapedLink, parseShape } from "./shape-link.js";

export { DEFAULT_MARKUP, outlineOf, sectionTextOf, titleOf } from "./read.js";
export { buildShapedLink, parseShape } from "./shape-link.js";
export { siteActions, bridgeActions, shapedLinkAction, sectionTextAction } from "./actions.js";
export { registerWebMcp, webMcpContext } from "./webmcp.js";

const MAX_TEXT = 400;

/** Selectors for the optional parts of the page Shapeshift fills in. All optional. */
export const DEFAULT_UI = {
  bar: "[data-shapeshift=bar]", // shown while changes are active
  count: "[data-shapeshift=count]", // "3 changes"
  list: "[data-shapeshift=list]", // one row per change, with Undo
  undoAll: "[data-shapeshift=undo-all]", // a button
  // Where the reading path is drawn. A target with no "empty" element is hidden while
  // there is no path (its "card" is the element to hide).
  paths: [{ card: "[data-shapeshift=path]", title: "[data-shapeshift=path-title]", list: "[data-shapeshift=path-list]", empty: "[data-shapeshift=path-empty]" }],
  termTip: "[data-shapeshift=term-tip]", // a tooltip element for glossary terms
  prefButtons: "[data-pref][data-value]", // buttons that set a code preference
};

/**
 * Create a Shapeshift instance for a page and wire up its code samples, preference
 * buttons, glossary tips and reading signals.
 *
 * :param options: See README.md. The main ones:
 *   root: Document or element (default document).
 *   markup: Selector overrides (see DEFAULT_MARKUP).
 *   terms: {id: {term, short}} glossary.
 *   languages / shells: {id: "Label"} or {id: {label, hint}}; the first is the default.
 *   storageKey: localStorage key for code preferences (null: do not store).
 *   ui: Selector overrides (see DEFAULT_UI).
 *   feedback: {kinds: {id: label}, deliver(receipt)} to enable reader feedback.
 *   onLayout(): called after sections move, collapse or expand.
 *   onRead(id) / onVisible(id): reading signals.
 * :return: A Shapeshift.
 */
export function createShapeshift(options = {}) {
  return new Shapeshift(options).init();
}

export class Shapeshift {
  constructor(options = {}) {
    this.options = options;
    this.root = options.root || document;
    this.markup = markupWith(options.markup);
    this.ui = { ...DEFAULT_UI, ...(options.ui || {}) };
    this.terms = options.terms || {};
    this.languages = Shapeshift.choices(options.languages);
    this.shells = Shapeshift.choices(options.shells);
    this.sections = [...this.root.querySelectorAll(this.markup.section)].filter((el) => el.id);
    this.container = this.sections[0]?.parentElement || null;
    // Sections are re-inserted before whatever followed the last one.
    this.anchor = this.sections[this.sections.length - 1]?.nextElementSibling || null;
    this.defaults = { code: Object.keys(this.languages)[0], shell: Object.keys(this.shells)[0] };
    this.prefs = this.loadPrefs();
    this.changes = []; // {id, kind, label, sections, tagSections, undo, tags}
    this.nextId = 1;
    this.currentPath = null;
    this.signals = {
      startedAt: Date.now(),
      goal: "",
      read: new Set(),
      dwellMs: Object.fromEntries(this.sections.map((s) => [s.id, 0])),
      copied: [], // {section, lang}
      termsLooked: new Set(),
      tabSwitches: [], // {group, lang}
    };
  }

  /** Wire up the page. Called by createShapeshift. */
  init() {
    this.initCodeGroups();
    this.initPrefButtons();
    this.initTermTips();
    if (this.options.track !== false) this.initReadingTracker();
    this.applyPrefs();
    this.one(this.ui.undoAll)?.addEventListener("click", () => this.resetPage());
    this.renderBar();
    return this;
  }

  // ---------------------------------------------------------------- vocabulary

  /** Normalise {id: "Label"} or {id: {label, hint}} to {id: {label, hint}}. */
  static choices(map = {}) {
    const out = {};
    for (const [id, v] of Object.entries(map || {})) {
      out[id] = typeof v === "string" ? { label: v, hint: v } : { label: v.label, hint: v.hint || v.label };
    }
    return out;
  }

  /** The section ids, in the maintainers' order. */
  sectionIds() {
    return this.sections.map((s) => s.id);
  }

  /** The section element with this id, or null. */
  section(id) {
    return (typeof id === "string" && this.sections.find((s) => s.id === id)) || null;
  }

  hasTerm(id) {
    return typeof id === "string" && Object.hasOwn(this.terms, id);
  }

  /** The ids the page accepts, for shaped links and action schemas. */
  vocabulary() {
    return { sectionIds: this.sectionIds(), termIds: Object.keys(this.terms), languages: this.languages, shells: this.shells };
  }

  // ---------------------------------------------------------------- reading

  /**
   * The sections in their current visible order, with their tags and state.
   *
   * :return: Plain JSON.
   */
  getOutline() {
    return this.currentOrder().map((id, index) => {
      const el = this.section(id);
      return {
        id,
        title: titleOf(el, this.markup),
        position: index + 1,
        level: el.dataset.level,
        goals: (el.dataset.goals || "").split(" "),
        topics: (el.dataset.topics || "").split(" "),
        minutes: Number(el.dataset.minutes),
        collapsed: el.classList.contains("is-collapsed"),
        read: this.signals.read.has(id),
        codeLanguages: [...new Set([...el.querySelectorAll("pre[data-lang]")].map((p) => p.dataset.lang))],
      };
    });
  }

  /**
   * The page's current shape: sections in order, preferences, active changes, terms,
   * plus whatever options.extraState() adds.
   *
   * :return: Plain JSON for the agents.
   */
  getPageState() {
    return {
      sections: this.getOutline(),
      preferences: { ...this.prefs },
      activeChanges: this.changes.map((c) => ({ id: c.id, kind: c.kind, label: c.label, sections: c.sections })),
      readingPath: this.currentPath,
      glossaryTerms: Object.keys(this.terms),
      ...(this.options.extraState ? this.options.extraState() : {}),
    };
  }

  /**
   * The maintainers' plain text of one section.
   *
   * :param sectionId: A section id.
   * :return: {ok, id, title, text} or a refusal.
   */
  getSectionText(sectionId) {
    if (!this.section(sectionId)) return Shapeshift.refuse(`No section "${String(sectionId).slice(0, 60)}".`, "section_id");
    return sectionTextOf(this.root, sectionId, this.markup);
  }

  /**
   * How the reader has used the page, for an agent that profiles the reader.
   *
   * :return: Plain JSON with no personal data beyond the goal the reader typed.
   */
  getReaderSignals() {
    const s = this.signals;
    const secondsOnPage = Math.round((Date.now() - s.startedAt) / 1000);
    const dwell = Object.entries(s.dwellMs)
      .filter(([, ms]) => ms >= 1000)
      .map(([id, ms]) => ({ section: id, seconds: Math.round(ms / 1000) }));
    const glanced = dwell.filter((d) => d.seconds < 3 && !s.read.has(d.section)).map((d) => d.section);
    return {
      goal: s.goal,
      secondsOnPage,
      sectionsRead: [...s.read],
      sectionsGlancedOver: glanced,
      timePerSection: dwell,
      copiedCode: s.copied,
      codeTabsChosen: s.tabSwitches,
      termsLookedUp: [...s.termsLooked],
      preferences: { ...this.prefs },
    };
  }

  /** Remember the goal the reader typed (part of the reader signals). */
  setGoal(goal) {
    this.signals.goal = String(goal || "").slice(0, 300);
  }

  // ---------------------------------------------------------------- shaped links

  /** The page address shaped links point to. */
  pageUrl() {
    return this.options.pageUrl || location.href;
  }

  /**
   * Build a link that opens this page already shaped for a reader.
   *
   * :param shape: See shape-link.js buildShapedLink.
   */
  makeShapedLink(shape) {
    return buildShapedLink(this.pageUrl(), shape, this.vocabulary());
  }

  /**
   * Apply a shaped link's changes when the page opens with one. No AI call: the changes
   * are the ones the link names, and each keeps its Undo.
   *
   * :param search: location.search.
   * :return: How many changes were made, or 0 when the URL holds no shape.
   */
  applyShapeFromUrl(search = location.search) {
    const shape = parseShape(search, this.vocabulary());
    if (!shape) return 0;
    const result = this.applyShape({
      ...shape,
      path: shape.read_first.length >= 2 ? shape.read_first.map((id) => ({ section_id: id, why: "" })) : [],
      reason: shape.note || this.options.linkReason || "suggested for you",
      skip_reason: this.options.linkSkipReason || "you can skip this for now",
    });
    // Keep the address clean, so a reload or a bookmark shows the original page.
    history.replaceState(null, "", location.pathname + location.hash);
    return result.ok ? result.change_ids.length : 0;
  }

  // ---------------------------------------------------------------- reshaping

  /**
   * Reshape the page in one step: code language, sections first, sections to skip, a
   * "before you start" box and a reading path. Everything is checked before anything
   * changes, so a refusal leaves the page as it was. Each part is its own change with
   * its own Undo, exactly as if the separate methods had been called.
   *
   * :param shape: {code_language, shell, read_first, skip, skip_reason, missing_terms,
   *   path: [{section_id, why}], path_title, reason}; every field optional.
   * :return: {ok, change_ids, done} or a refusal.
   */
  applyShape(shape = {}) {
    const list = (v) => (Array.isArray(v) ? v : []);
    const first = [...new Set(list(shape.read_first))];
    const skip = [...new Set(list(shape.skip))];
    const terms = [...new Set(list(shape.missing_terms))];
    const path = list(shape.path).filter((s) => s && s.section_id);
    const unknown = (ids) => ids.filter((id) => !this.section(id));
    if (unknown(first).length) return Shapeshift.refuse(`No section ${unknown(first).join(", ")}.`, "read_first");
    if (unknown(skip).length) return Shapeshift.refuse(`No section ${unknown(skip).join(", ")}.`, "skip");
    const pathIds = path.map((s) => s.section_id);
    if (unknown(pathIds).length) return Shapeshift.refuse(`No section ${unknown(pathIds).join(", ")}.`, "path");
    const clash = skip.filter((id) => first.includes(id) || pathIds.includes(id));
    if (clash.length) return Shapeshift.refuse(`Do not skip a section the reader should read: ${clash.join(", ")}.`, "skip");
    if (skip.length >= this.sections.length) return Shapeshift.refuse("Leave at least one section open.", "skip");
    const badTerms = terms.filter((t) => !this.hasTerm(t));
    if (badTerms.length) return Shapeshift.refuse(`Unknown term ${badTerms.join(", ")}.`, "missing_terms");
    const boxAt = first[0] ?? pathIds[0];
    if (terms.length && !boxAt) return Shapeshift.refuse("Missing terms need a section to read first.", "missing_terms");
    if (shape.code_language && !Object.hasOwn(this.languages, shape.code_language)) return Shapeshift.refuse("Unknown language.", "code_language");
    if (shape.shell && !Object.hasOwn(this.shells, shape.shell)) return Shapeshift.refuse("Unknown shell.", "shell");

    const reason = Shapeshift.clip(shape.reason || "picked for your goal", 100);
    const ids = [];
    const done = [];
    const keep = (r, what) => {
      if (r?.change_id) {
        ids.push(r.change_id);
        done.push(what);
      }
    };
    if (shape.code_language || shape.shell) keep(this.setCodeLanguage(shape.code_language, shape.shell), "code language");
    if (first.length) keep(this.moveSectionsFirst(first, reason), "sections first");
    if (skip.length) keep(this.setCollapsed(skip, true, shape.skip_reason || "you can skip this for now"), "sections collapsed");
    if (terms.length) keep(this.addPrereqBox(boxAt, terms), "before-you-start box");
    if (path.length) keep(this.setReadingPath(path, shape.path_title), "reading path");
    return { ok: true, change_ids: ids, done: done.length ? `Changed: ${done.join(", ")}.` : "Nothing needed changing." };
  }

  /**
   * Move sections to the top, in the given order. Others keep their order.
   *
   * :param ids: Section ids to put first.
   * :param reason: A short reason shown to the reader.
   */
  moveSectionsFirst(ids, reason) {
    ids = Array.isArray(ids) ? ids : [];
    const bad = ids.filter((id) => !this.section(id));
    if (bad.length || !ids.length) return Shapeshift.refuse(bad.length ? `No section ${bad.join(", ")}.` : "Give at least one section.", "section_ids");
    const unique = [...new Set(ids)];
    const before = this.currentOrder();
    const after = [...unique, ...before.filter((id) => !unique.includes(id))];
    if (after.join() === before.join()) return { ok: true, unchanged: true, note: "Those sections are already first." };
    this.applyOrder(after);
    return this.record({
      kind: "reorder",
      label: reason ? `Moved up: ${Shapeshift.clip(reason, 80)}` : "Moved up for you",
      sections: unique,
      tagSections: unique,
      undo: () => this.applyOrder(before.filter((id) => this.section(id))),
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
    ids = Array.isArray(ids) ? ids : [];
    collapsed = Boolean(collapsed);
    const bad = ids.filter((id) => !this.section(id));
    if (bad.length || !ids.length) return Shapeshift.refuse(bad.length ? `No section ${bad.join(", ")}.` : "Give at least one section.", "section_ids");
    const unique = [...new Set(ids)];
    if (collapsed) {
      const open = this.sections.filter((s) => !s.classList.contains("is-collapsed") && !unique.includes(s.id));
      if (!open.length) return Shapeshift.refuse("Leave at least one section open.", "section_ids");
    }
    const targets = unique.filter((id) => this.section(id).classList.contains("is-collapsed") !== collapsed);
    if (!targets.length) return { ok: true, unchanged: true, note: `Already ${collapsed ? "collapsed" : "expanded"}.` };
    for (const id of targets) {
      const el = this.section(id);
      el.classList.toggle("is-collapsed", collapsed);
      el.querySelector(":scope > .collapsed-note")?.remove();
      if (collapsed) this.afterHead(el, Shapeshift.collapsedNote(reason, () => this.showOne(id)));
      Shapeshift.flash(el);
    }
    this.layoutChanged();
    return this.record({
      kind: collapsed ? "collapse" : "expand",
      label: collapsed ? `Collapsed: ${Shapeshift.clip(reason || "you may not need this yet", 80)}` : "Expanded for you",
      sections: targets,
      tagSections: collapsed ? [] : targets,
      undo: () => {
        for (const id of targets) {
          const el = this.section(id);
          el.classList.toggle("is-collapsed", !collapsed);
          el.querySelector(":scope > .collapsed-note")?.remove();
        }
        this.layoutChanged();
      },
    });
  }

  /**
   * Switch code samples to a language and/or shell.
   *
   * :param language: A language id, or undefined to keep.
   * :param shell: A shell id, or undefined to keep.
   */
  setCodeLanguage(language, shell) {
    if (!language && !shell) return Shapeshift.refuse("Give a language or a shell.", "language");
    if (language && !Object.hasOwn(this.languages, language)) return Shapeshift.refuse(`Unknown language "${String(language).slice(0, 30)}".`, "language");
    if (shell && !Object.hasOwn(this.shells, shell)) return Shapeshift.refuse(`Unknown shell "${String(shell).slice(0, 30)}".`, "shell");
    const before = { ...this.prefs };
    if (language) this.setPreference("code", language);
    if (shell) this.setPreference("shell", shell);
    const changedGroups = [...this.root.querySelectorAll(this.markup.codeGroup)].filter((g) => g.querySelector(".code-tab")).length;
    const label = [language && `code in ${this.languages[language].label}`, shell && `commands for ${this.shells[shell].label}`]
      .filter(Boolean).join(", ");
    return this.record({
      kind: "code-language",
      label: `Switched ${label}`,
      sections: [],
      tagSections: [],
      undo: () => {
        if (before.code) this.setPreference("code", before.code);
        if (before.shell) this.setPreference("shell", before.shell);
      },
      extra: { codeGroupsWithChoices: changedGroups },
    });
  }

  /**
   * Add a "Before you start" box to a section, defining glossary terms. The definitions
   * come from the site's glossary, never from the model.
   *
   * :param sectionId: Where to add it.
   * :param termIds: Glossary term ids.
   */
  addPrereqBox(sectionId, termIds) {
    const el = this.section(sectionId);
    if (!el) return Shapeshift.refuse(`No section "${String(sectionId).slice(0, 60)}".`, "section_id");
    termIds = Array.isArray(termIds) ? termIds : [];
    const bad = termIds.filter((t) => !this.hasTerm(t));
    if (bad.length || !termIds.length) return Shapeshift.refuse(bad.length ? `Unknown term ${bad.join(", ")}.` : "Give at least one term.", "term_ids");
    const previous = el.querySelector(":scope .prereq-box");
    const box = document.createElement("aside");
    box.className = "prereq-box";
    const h = document.createElement("h3");
    h.textContent = "Before you start: words used below";
    const dl = document.createElement("dl");
    for (const t of [...new Set(termIds)]) {
      const dt = document.createElement("dt");
      dt.textContent = this.terms[t].term;
      const dd = document.createElement("dd");
      dd.textContent = this.terms[t].short;
      dl.append(dt, dd);
    }
    box.append(h, dl);
    previous?.remove();
    this.bodyOf(el).prepend(box);
    Shapeshift.flash(el);
    return this.record({
      kind: "prereq",
      label: `Added ${termIds.length} key term${termIds.length > 1 ? "s" : ""} to know first`,
      sections: [sectionId],
      tagSections: [sectionId],
      undo: () => box.remove(),
    });
  }

  /**
   * Show a plain-words version of a section above the original, labelled as written by
   * the reader's AI model.
   *
   * :param sectionId: The section.
   * :param paragraphs: The model's plain-language paragraphs (text, never HTML).
   */
  showSimplified(sectionId, paragraphs) {
    const el = this.section(sectionId);
    if (!el) return Shapeshift.refuse(`No section "${String(sectionId).slice(0, 60)}".`, "section_id");
    const clean = (Array.isArray(paragraphs) ? paragraphs : []).map((p) => String(p).trim()).filter(Boolean).slice(0, 6);
    if (!clean.length) return Shapeshift.refuse("Give at least one paragraph.", "paragraphs");
    el.querySelector(":scope .simplified")?.remove();
    const box = document.createElement("aside");
    box.className = "simplified";
    const h = document.createElement("h3");
    h.textContent = "In plain words";
    box.append(h);
    for (const text of clean) {
      const p = document.createElement("p");
      p.textContent = Shapeshift.clip(text, MAX_TEXT);
      box.append(p);
    }
    const note = document.createElement("p");
    note.className = "simplified-note";
    note.textContent = "Written by your AI model from this section's own text. The original follows below; trust it over this summary.";
    box.append(note);
    this.bodyOf(el).prepend(box);
    Shapeshift.flash(el);
    return this.record({
      kind: "simplify",
      label: "Added a plain-words version",
      sections: [sectionId],
      tagSections: [sectionId],
      undo: () => box.remove(),
    });
  }

  /**
   * Show a personal reading path in the page's path targets.
   *
   * :param steps: [{section_id, why}] in reading order.
   * :param title: A short title for the path.
   */
  setReadingPath(steps, title) {
    steps = (Array.isArray(steps) ? steps : []).filter((s) => s && typeof s === "object");
    const bad = steps.filter((s) => !this.section(s.section_id)).map((s) => String(s.section_id));
    if (bad.length || !steps.length) return Shapeshift.refuse(bad.length ? `No section ${bad.join(", ")}.` : "Give at least one step.", "steps");
    const before = this.currentPath;
    this.renderPath({
      title: Shapeshift.clip(title || "Your path", 60),
      steps: steps.map((s) => ({ section_id: s.section_id, why: Shapeshift.clip(s.why || "", 90) })),
    });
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
    const el = this.section(id);
    if (!el) return Shapeshift.refuse(`No section "${String(id).slice(0, 60)}".`, "section_id");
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
    this.layoutChanged();
    el.scrollIntoView({ block: "start" });
    return { ok: true, shown: id };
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
    if (i < 0) return Shapeshift.refuse(`No active change "${String(changeId).slice(0, 20)}".`, "change_id");
    const [change] = this.changes.splice(i, 1);
    change.undo();
    change.tags.forEach((t) => t.remove());
    for (const id of change.sections) {
      const el = this.section(id);
      if (el && !this.changes.some((c) => c.tagSections.includes(id))) el.classList.remove("is-adapted");
    }
    this.renderBar();
    return { ok: true, undone: change.id, label: change.label };
  }

  // ---------------------------------------------------------------- feedback (irreversible)

  /**
   * Send the reader's feedback about a section. Irreversible: a site's runtime should ask
   * the reader to confirm first. Needs options.feedback = {kinds, deliver(receipt)}.
   *
   * :param sectionId: The section the feedback is about.
   * :param kind: One of options.feedback.kinds.
   * :param message: The reader's feedback.
   * :return: {ok, receipt_id, ...} or a refusal.
   */
  sendFeedback(sectionId, kind, message) {
    const fb = this.options.feedback;
    if (!fb || typeof fb.deliver !== "function") return Shapeshift.refuse("This page takes no feedback.", "kind");
    const el = this.section(sectionId);
    if (!el) return Shapeshift.refuse(`No section "${String(sectionId).slice(0, 60)}".`, "section_id");
    if (fb.kinds && !Object.hasOwn(fb.kinds, kind)) return Shapeshift.refuse(`Unknown kind "${String(kind).slice(0, 30)}".`, "kind");
    const text = String(message || "").trim();
    if (text.length < 5) return Shapeshift.refuse("The message is too short.", "message");
    const receipt = {
      receipt_id: `FB-${Date.now().toString(36).toUpperCase()}`,
      section_id: sectionId,
      section_title: titleOf(el, this.markup),
      kind,
      message: Shapeshift.clip(text, 500),
      sent_at: new Date().toISOString(),
    };
    const extra = fb.deliver({ ...receipt });
    return { ok: true, ...receipt, ...(extra && typeof extra === "object" ? extra : {}) };
  }

  // ---------------------------------------------------------------- code samples

  initCodeGroups() {
    for (const group of this.root.querySelectorAll(this.markup.codeGroup)) {
      const blocks = [...group.querySelectorAll(":scope > pre")];
      if (this.options.copyButtons !== false) blocks.forEach((pre) => Shapeshift.addCopyButton(pre, () => this.recordCopy(pre)));
      if (blocks.length < 2) {
        const label = document.createElement("div");
        label.className = "code-label";
        label.textContent = blocks[0]?.dataset.label || "";
        group.prepend(label);
        continue;
      }
      const tabs = document.createElement("div");
      tabs.className = "code-tabs";
      tabs.setAttribute("role", "tablist");
      blocks.forEach((pre, i) => {
        const id = `${group.dataset.code}-${i}`;
        pre.id = `panel-${id}`;
        pre.setAttribute("role", "tabpanel");
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "code-tab";
        tab.id = `tab-${id}`;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-controls", pre.id);
        tab.dataset.lang = pre.dataset.lang;
        tab.textContent = pre.dataset.label || pre.dataset.lang || `Option ${i + 1}`;
        tab.addEventListener("click", () => {
          this.showBlock(group, i);
          this.signals.tabSwitches.push({ group: group.dataset.code, lang: pre.dataset.lang });
        });
        tabs.append(tab);
      });
      group.prepend(tabs);
      this.showBlock(group, 0);
    }
  }

  showBlock(group, index) {
    const blocks = [...group.querySelectorAll(":scope > pre")];
    const tabs = [...group.querySelectorAll(".code-tab")];
    blocks.forEach((pre, i) => (pre.hidden = i !== index));
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
  }

  static addCopyButton(pre, onCopy) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "Copy";
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText((pre.querySelector("code") || pre).textContent);
        btn.textContent = "Copied";
      } catch {
        btn.textContent = "Select and copy";
      }
      onCopy();
      setTimeout(() => (btn.textContent = "Copy"), 1600);
    });
    pre.append(btn);
  }

  recordCopy(pre) {
    const section = pre.closest(this.markup.section)?.id || "";
    this.signals.copied.push({ section, lang: pre.dataset.lang });
  }

  // ---------------------------------------------------------------- preferences

  loadPrefs() {
    const prefs = { ...this.defaults };
    try {
      const key = this.options.storageKey === undefined ? "shapeshift.prefs.v1" : this.options.storageKey;
      const saved = key ? JSON.parse(localStorage.getItem(key) || "{}") : {};
      if (Object.hasOwn(this.languages, saved.code)) prefs.code = saved.code;
      if (Object.hasOwn(this.shells, saved.shell)) prefs.shell = saved.shell;
    } catch {
      /* storage blocked or unreadable: defaults */
    }
    return prefs;
  }

  savePrefs() {
    const key = this.options.storageKey === undefined ? "shapeshift.prefs.v1" : this.options.storageKey;
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(this.prefs));
    } catch {
      /* storage may be blocked; preferences then last for this visit only */
    }
  }

  initPrefButtons() {
    if (!this.ui.prefButtons) return;
    for (const btn of this.root.querySelectorAll(this.ui.prefButtons)) {
      btn.addEventListener("click", () => this.setPreference(btn.dataset.pref, btn.dataset.value));
    }
  }

  /**
   * Show code samples in a language ("code") or shell ("shell") everywhere a matching
   * sample exists. Not recorded as a change: the reader's own buttons call this.
   *
   * :param pref: "code" or "shell".
   * :param value: A language or shell id.
   * :return: {ok, changed} or a refusal.
   */
  setPreference(pref, value) {
    const allowed = pref === "code" ? this.languages : pref === "shell" ? this.shells : null;
    if (!allowed) return Shapeshift.refuse(`Unknown preference ${String(pref).slice(0, 30)}`, "pref");
    if (!Object.hasOwn(allowed, value)) return Shapeshift.refuse(`Unknown ${pref} "${String(value).slice(0, 30)}".`, "value");
    this.prefs[pref] = value;
    this.savePrefs();
    return { ok: true, changed: this.applyPrefs() };
  }

  applyPrefs() {
    let changed = 0;
    const wanted = new Set([this.prefs.code, this.prefs.shell].filter(Boolean));
    for (const group of this.root.querySelectorAll(this.markup.codeGroup)) {
      const blocks = [...group.querySelectorAll(":scope > pre")];
      const index = blocks.findIndex((pre) => wanted.has(pre.dataset.lang));
      if (index >= 0 && blocks.length > 1) {
        if (blocks[index].hidden) changed += 1;
        this.showBlock(group, index);
      }
    }
    if (this.ui.prefButtons) {
      for (const btn of this.root.querySelectorAll(this.ui.prefButtons)) {
        btn.setAttribute("aria-pressed", String(this.prefs[btn.dataset.pref] === btn.dataset.value));
      }
    }
    return changed;
  }

  // ---------------------------------------------------------------- glossary tips

  initTermTips() {
    const tip = this.one(this.ui.termTip);
    if (!tip) return;
    if (!tip.id) tip.id = "shapeshift-term-tip";
    let hideTimer = null;
    const show = (el) => {
      const id = el.dataset.term;
      if (!this.hasTerm(id)) return;
      const entry = this.terms[id];
      clearTimeout(hideTimer);
      this.signals.termsLooked.add(id);
      tip.replaceChildren();
      const strong = document.createElement("strong");
      strong.textContent = entry.term;
      const p = document.createElement("span");
      p.textContent = entry.short;
      tip.append(strong, p);
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      const top = r.bottom + window.scrollY + 8;
      const left = Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - 320);
      tip.style.top = `${top}px`;
      tip.style.left = `${Math.max(8, left)}px`;
    };
    const hide = () => {
      hideTimer = setTimeout(() => (tip.hidden = true), 120);
    };
    for (const el of this.root.querySelectorAll(this.markup.term)) {
      el.tabIndex = 0;
      el.setAttribute("aria-describedby", tip.id);
      el.addEventListener("mouseenter", () => show(el));
      el.addEventListener("focus", () => show(el));
      el.addEventListener("mouseleave", hide);
      el.addEventListener("blur", hide);
    }
  }

  // ---------------------------------------------------------------- reading signals

  initReadingTracker() {
    if (typeof IntersectionObserver === "undefined") return;
    const readAfter = this.options.readAfterMs ?? 6000;
    const visible = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.35) visible.set(e.target.id, true);
          else visible.delete(e.target.id);
        }
        this.options.onVisible?.([...visible.keys()][0]);
      },
      { threshold: [0, 0.35, 0.7] },
    );
    this.sections.forEach((s) => observer.observe(s));

    let last = Date.now();
    this.tracker = setInterval(() => {
      const now = Date.now();
      const step = document.visibilityState === "visible" ? now - last : 0;
      last = now;
      for (const id of visible.keys()) {
        this.signals.dwellMs[id] += step;
        if (!this.signals.read.has(id) && this.signals.dwellMs[id] >= readAfter) {
          this.signals.read.add(id);
          this.options.onRead?.(id);
        }
      }
    }, 1000);
  }

  // ---------------------------------------------------------------- internals

  one(selector) {
    return selector ? this.root.querySelector(selector) : null;
  }

  layoutChanged() {
    this.options.onLayout?.();
  }

  afterHead(el, node) {
    const head = el.querySelector(this.markup.head);
    if (head) head.after(node);
    else el.prepend(node);
  }

  bodyOf(el) {
    return el.querySelector(this.markup.body) || el;
  }

  record({ kind, label, sections, tagSections, undo, extra }) {
    const change = { id: `c${this.nextId++}`, kind, label, sections, tagSections, undo, tags: [] };
    for (const id of tagSections) {
      const el = this.section(id);
      el.classList.add("is-adapted");
      const tag = this.makeTag(change);
      this.afterHead(el, tag);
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
    const n = this.changes.length;
    const bar = this.one(this.ui.bar);
    if (bar) bar.hidden = n === 0;
    const count = this.one(this.ui.count);
    if (count) count.textContent = `${n} change${n === 1 ? "" : "s"}`;
    const list = this.one(this.ui.list);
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

  /** The section ids in their current order on the page. */
  currentOrder() {
    if (!this.container) return [];
    return [...this.container.children].filter((el) => el.id && el.matches(this.markup.section)).map((el) => el.id);
  }

  applyOrder(ids) {
    // Every section is re-inserted, in the new order, before whatever followed the last
    // section. The DOM changes synchronously, so an action's result matches the page;
    // the slide animation (FLIP) is only visual.
    const sections = ids.map((id) => this.section(id));
    const before = new Map(sections.map((el) => [el, el.getBoundingClientRect().top]));
    for (const el of sections) this.container.insertBefore(el, this.anchor);
    this.layoutChanged();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of sections) {
      const delta = before.get(el) - el.getBoundingClientRect().top;
      if (Math.abs(delta) < 2 || typeof el.animate !== "function") continue;
      el.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  }

  renderPath(path) {
    this.currentPath = path || null;
    for (const sel of this.ui.paths || []) {
      const list = this.one(sel.list);
      if (!list) continue;
      const empty = this.one(sel.empty);
      const title = this.one(sel.title);
      const card = empty ? null : this.one(sel.card);
      list.replaceChildren();
      if (card) card.hidden = !path;
      if (title) title.textContent = path ? path.title : "Your path";
      list.hidden = !path;
      if (empty) empty.hidden = Boolean(path);
      if (!path) continue;
      let minutes = 0;
      for (const step of path.steps) {
        const el = this.section(step.section_id);
        minutes += Number(el.dataset.minutes) || 0;
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${step.section_id}`;
        a.textContent = titleOf(el, this.markup);
        li.append(a);
        if (step.why) {
          const why = document.createElement("span");
          why.className = "path-why";
          why.textContent = step.why;
          li.append(why);
        }
        list.append(li);
      }
      const total = document.createElement("li");
      total.className = "path-total";
      total.textContent = `About ${minutes} min of reading`;
      list.append(total);
    }
  }

  static collapsedNote(reason, onShow) {
    const note = document.createElement("p");
    note.className = "collapsed-note";
    const span = document.createElement("span");
    span.textContent = `Collapsed for you${reason ? `: ${Shapeshift.clip(reason, 100)}` : ""}. `;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-btn";
    btn.textContent = "Show section";
    btn.addEventListener("click", onShow);
    note.append(span, btn);
    return note;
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
