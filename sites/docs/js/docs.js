// Shapeshift Docs: the page itself.
//
// DocsPage owns the guide's sections, code samples and reading signals. The buttons on
// the page and (from step 2) the agents' site actions call the same methods, so the
// visitor and the assistant share one set of rules.

import { TERMS } from "./terms.js";
import { PageShaper } from "./shaper.js";

const PREFS_KEY = "shapeshift.prefs.v1";
const DEFAULT_PREFS = { code: "js", shell: "bash" };
// A section counts as read after this long mostly in view.
const READ_AFTER_MS = 6000;

export class DocsPage {
  constructor(root = document) {
    this.root = root;
    this.sections = [...root.querySelectorAll(".doc-section")];
    this.prefs = DocsPage.loadPrefs();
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

  /** Wire up every interactive part of the page. */
  init() {
    this.renderSectionMeta();
    this.buildToc();
    this.initCodeGroups();
    this.initPrefButtons();
    this.initTerms();
    this.initReadingTracker();
    this.initGoalForm();
    this.applyPrefs();
    this.updateProgress();
    this.partners = [];
    this.loadPartners();
    this.showNetworkUrl();
    return this;
  }

  /** Show this site's network URL, resolved against wherever the page is served. */
  showNetworkUrl() {
    const el = this.root.querySelector("#network-url");
    if (el) el.textContent = new URL("./shapeshift_docs", document.baseURI).href;
  }

  // ---------------------------------------------------------------- outline

  /**
   * The guide's sections in their current visible order, with their tags.
   *
   * :return: A plain JSON list the agents can read.
   */
  getOutline() {
    const ordered = [...this.root.querySelectorAll("#content > .doc-section")];
    return ordered.map((el, index) => ({
      id: el.id,
      title: el.querySelector(".section-head h2").textContent.trim(),
      position: index + 1,
      level: el.dataset.level,
      goals: el.dataset.goals.split(" "),
      topics: el.dataset.topics.split(" "),
      minutes: Number(el.dataset.minutes),
      collapsed: el.classList.contains("is-collapsed"),
      read: this.signals.read.has(el.id),
      codeLanguages: [...new Set([...el.querySelectorAll("pre[data-lang]")].map((p) => p.dataset.lang))],
    }));
  }

  sectionIds() {
    return this.sections.map((s) => s.id);
  }

  section(id) {
    return this.sections.find((s) => s.id === id) || null;
  }

  /** Show each section's level and reading time, read from its data tags. */
  renderSectionMeta() {
    const labels = { intro: "Beginner", core: "Core", advanced: "Advanced" };
    for (const el of this.sections) {
      const meta = document.createElement("div");
      meta.className = "section-meta";
      const level = document.createElement("span");
      level.className = `badge badge-${el.dataset.level}`;
      level.textContent = labels[el.dataset.level] || el.dataset.level;
      const time = document.createElement("span");
      time.className = "badge";
      time.textContent = `${el.dataset.minutes} min`;
      meta.append(level, time);
      el.querySelector(".section-head").append(meta);
    }
  }

  /**
   * Read the partner sites' names and page links from this site's own network file
   * (link_labels), so links work in every environment. Same-origin only: the partner
   * itself is never contacted here.
   */
  async loadPartners() {
    try {
      const network = await (await fetch(new URL("../shapeshift_docs.network.json", import.meta.url))).json();
      this.partners = Object.entries(network.link_labels || {}).map(([networkUrl, name]) => ({
        name,
        url: networkUrl.slice(0, networkUrl.lastIndexOf("/") + 1),
      }));
    } catch {
      this.partners = [];
    }
    const link = this.root.querySelector("#concepts-link");
    const concepts = this.partners.find((p) => p.name === "Concepts Desk");
    if (link && concepts) {
      link.href = concepts.url;
      link.hidden = false;
    }
    return this.partners;
  }

  // ---------------------------------------------------------------- table of contents

  buildToc() {
    const toc = this.root.querySelector("#toc");
    toc.replaceChildren();
    const list = document.createElement("ol");
    for (const el of this.root.querySelectorAll("#content > .doc-section")) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#${el.id}`;
      a.dataset.target = el.id;
      a.textContent = el.querySelector(".section-head h2").textContent.trim();
      if (el.classList.contains("is-collapsed")) a.classList.add("is-collapsed");
      if (this.signals.read.has(el.id)) a.classList.add("is-read");
      li.append(a);
      list.append(li);
    }
    toc.append(list);
  }

  // ---------------------------------------------------------------- code samples

  initCodeGroups() {
    for (const group of this.root.querySelectorAll(".code-group")) {
      const blocks = [...group.querySelectorAll(":scope > pre")];
      blocks.forEach((pre) => DocsPage.addCopyButton(pre, () => this.recordCopy(pre)));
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
        tab.textContent = pre.dataset.label;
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
        await navigator.clipboard.writeText(pre.querySelector("code").textContent);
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
    const section = pre.closest(".doc-section")?.id || "";
    this.signals.copied.push({ section, lang: pre.dataset.lang });
  }

  // ---------------------------------------------------------------- preferences

  static loadPrefs() {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs));
    } catch {
      /* storage may be blocked; preferences then last for this visit only */
    }
  }

  initPrefButtons() {
    for (const btn of this.root.querySelectorAll(".seg-btn")) {
      btn.addEventListener("click", () => this.setPreference(btn.dataset.pref, btn.dataset.value));
    }
  }

  /**
   * Switch code samples to a language or shell everywhere a matching sample exists.
   *
   * :param pref: "code" (js or python) or "shell" (bash or powershell).
   * :param value: The language to prefer.
   * :return: How many code groups changed.
   */
  setPreference(pref, value) {
    if (!(pref in DEFAULT_PREFS)) return { ok: false, reason: `Unknown preference ${pref}` };
    this.prefs[pref] = value;
    this.savePrefs();
    return { ok: true, changed: this.applyPrefs() };
  }

  applyPrefs() {
    let changed = 0;
    const wanted = new Set([this.prefs.code, this.prefs.shell]);
    for (const group of this.root.querySelectorAll(".code-group")) {
      const blocks = [...group.querySelectorAll(":scope > pre")];
      const index = blocks.findIndex((pre) => wanted.has(pre.dataset.lang));
      if (index >= 0 && blocks.length > 1) {
        if (blocks[index].hidden) changed += 1;
        this.showBlock(group, index);
      }
    }
    for (const btn of this.root.querySelectorAll(".seg-btn")) {
      btn.setAttribute("aria-pressed", String(this.prefs[btn.dataset.pref] === btn.dataset.value));
    }
    return changed;
  }

  // ---------------------------------------------------------------- glossary tips

  initTerms() {
    const tip = this.root.querySelector("#term-tip");
    let hideTimer = null;
    const show = (el) => {
      const entry = TERMS[el.dataset.term];
      if (!entry) return;
      clearTimeout(hideTimer);
      this.signals.termsLooked.add(el.dataset.term);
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
    for (const el of this.root.querySelectorAll(".term")) {
      el.tabIndex = 0;
      el.setAttribute("aria-describedby", "term-tip");
      el.addEventListener("mouseenter", () => show(el));
      el.addEventListener("focus", () => show(el));
      el.addEventListener("mouseleave", hide);
      el.addEventListener("blur", hide);
    }
  }

  // ---------------------------------------------------------------- reading signals

  initReadingTracker() {
    const visible = new Map();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.35) visible.set(e.target.id, true);
          else visible.delete(e.target.id);
        }
        this.highlightToc([...visible.keys()][0]);
      },
      { threshold: [0, 0.35, 0.7] },
    );
    this.sections.forEach((s) => observer.observe(s));

    let last = Date.now();
    setInterval(() => {
      const now = Date.now();
      const step = document.visibilityState === "visible" ? now - last : 0;
      last = now;
      for (const id of visible.keys()) {
        this.signals.dwellMs[id] += step;
        if (!this.signals.read.has(id) && this.signals.dwellMs[id] >= READ_AFTER_MS) {
          this.signals.read.add(id);
          this.root.querySelector(`#toc a[data-target="${id}"]`)?.classList.add("is-read");
          this.updateProgress();
        }
      }
    }, 1000);
  }

  highlightToc(id) {
    for (const a of this.root.querySelectorAll("#toc a")) {
      a.classList.toggle("is-active", a.dataset.target === id);
    }
  }

  updateProgress() {
    const total = this.sections.length;
    const done = this.signals.read.size;
    this.root.querySelector("#progress-bar").style.width = `${Math.round((done / total) * 100)}%`;
    this.root.querySelector("#progress-text").textContent = `${done} of ${total} sections read`;
  }

  /**
   * A summary of how the visitor has used the page, for the reader profiler.
   *
   * :return: Plain JSON with no personal data beyond what the visitor typed as a goal.
   */
  getReaderSignals() {
    const secondsOnPage = Math.round((Date.now() - this.signals.startedAt) / 1000);
    const dwell = Object.entries(this.signals.dwellMs)
      .filter(([, ms]) => ms >= 1000)
      .map(([id, ms]) => ({ section: id, seconds: Math.round(ms / 1000) }));
    const glanced = dwell.filter((d) => d.seconds < 3 && !this.signals.read.has(d.section)).map((d) => d.section);
    return {
      goal: this.signals.goal,
      secondsOnPage,
      sectionsRead: [...this.signals.read],
      sectionsGlancedOver: glanced,
      timePerSection: dwell,
      copiedCode: this.signals.copied,
      codeTabsChosen: this.signals.tabSwitches,
      termsLookedUp: [...this.signals.termsLooked],
      preferences: { ...this.prefs },
    };
  }

  // ---------------------------------------------------------------- goal bar

  initGoalForm() {
    const form = this.root.querySelector("#goal-form");
    const input = this.root.querySelector("#goal-input");
    for (const chip of this.root.querySelectorAll(".chip")) {
      chip.addEventListener("click", () => {
        input.value = chip.dataset.goal;
        form.requestSubmit();
      });
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const goal = input.value.trim();
      if (!goal) {
        input.focus();
        return;
      }
      this.signals.goal = goal;
      // site.js listens for this and asks the agents to shape the page.
      const handled = !document.dispatchEvent(
        new CustomEvent("shapeshift:goal", { detail: { goal }, cancelable: true }),
      );
      if (!handled) {
        this.setStatus("The adaptive agents aren't connected yet, so the page stays as it is. Set up an AI model under AI settings.");
      }
    });
  }

  setStatus(text) {
    this.root.querySelector("#goal-status").textContent = text;
  }
}

const page = new DocsPage().init();

// Docs.page reads the guide; Docs.shaper reshapes it. site-actions.js wraps both.
export const Docs = { page, shaper: new PageShaper(page) };

// A shaped link from another site's agent reshapes the page as it opens.
const shapedChanges = Docs.shaper.applyShapeFromUrl();
if (shapedChanges) {
  page.setStatus(`Opened shaped for you by your study agent: ${shapedChanges} change${shapedChanges === 1 ? "" : "s"}, each with an Undo. Use "Undo all" to see the original guide.`);
}
