// Shapeshift Docs: the page itself.
//
// The shapeshift.js library (js/lib/shapeshift/, a generated copy of packages/shapeshift)
// owns the sections, code samples, glossary tips, reading signals and every reshaping
// change. DocsPage adds what is particular to this guide: the level and time badges, the
// table of contents, the reading progress, the goal bar and the partner links. The
// page's buttons and the agents' site actions call the same library methods, so the
// visitor and the assistant share one set of rules.

import { createShapeshift } from "./lib/shapeshift/shapeshift.js";
import { FEEDBACK_KINDS, LANGUAGES, SHELLS, TERMS } from "./guide-config.js";

const PREFS_KEY = "shapeshift.prefs.v1";
const FEEDBACK_KEY = "shapeshift.feedback.v1";

export class DocsPage {
  constructor(root = document) {
    this.root = root;
    this.sections = [...root.querySelectorAll(".doc-section")];
    this.partners = [];
  }

  /** Wire up every interactive part of the page, then hand the sections to the library. */
  init() {
    this.renderSectionMeta();
    this.buildToc();
    this.shaper = createShapeshift({
      root: this.root,
      terms: TERMS,
      languages: LANGUAGES,
      shells: SHELLS,
      storageKey: PREFS_KEY,
      pageUrl: new URL("./", document.baseURI).href,
      ui: {
        bar: "#shape-bar",
        count: "#shape-count",
        list: "#shape-list",
        undoAll: "#shape-undo-all",
        paths: [
          { list: "#path-list", empty: "#path-empty", title: "#path-title" },
          { list: "#path-inline-list", title: "#path-inline-title", card: "#path-inline" },
        ],
        termTip: "#term-tip",
        prefButtons: ".seg-btn",
      },
      feedback: { kinds: FEEDBACK_KINDS, deliver: DocsPage.deliverFeedback },
      linkReason: "suggested by your study agent",
      linkSkipReason: "your study agent thinks you can skip it for now",
      extraState: () => ({ partnerPages: this.partners || [] }),
      onLayout: () => this.buildToc(),
      onVisible: (id) => this.highlightToc(id),
      onRead: (id) => {
        this.root.querySelector(`#toc a[data-target="${id}"]`)?.classList.add("is-read");
        this.updateProgress();
      },
    });
    this.initGoalForm();
    this.updateProgress();
    this.loadPartners();
    this.showNetworkUrl();
    return this;
  }

  /** The reader's code preferences ({code, shell}), kept by the library. */
  get prefs() {
    return this.shaper.prefs;
  }

  /** The reading signals, kept by the library. */
  get signals() {
    return this.shaper.signals;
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
    return this.shaper.getOutline();
  }

  sectionIds() {
    return this.sections.map((s) => s.id);
  }

  section(id) {
    return this.shaper.section(id);
  }

  /**
   * Switch code samples to a language ("code") or shell ("shell").
   *
   * :return: {ok, changed} or a refusal.
   */
  setPreference(pref, value) {
    return this.shaper.setPreference(pref, value);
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
      if (this.shaper?.signals.read.has(el.id)) a.classList.add("is-read");
      li.append(a);
      list.append(li);
    }
    toc.append(list);
  }

  // ---------------------------------------------------------------- reading progress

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
    return this.shaper.getReaderSignals();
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
      this.shaper.setGoal(goal);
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

  // ---------------------------------------------------------------- feedback

  /**
   * Keep a feedback receipt in this browser's "maintainers' inbox". A demo: nothing
   * leaves the browser.
   *
   * :param receipt: The library's receipt.
   * :return: The delivery note the library adds to the receipt.
   */
  static deliverFeedback(receipt) {
    const delivery = { delivery: "demo: stored in this browser's maintainers' inbox" };
    try {
      const outbox = JSON.parse(localStorage.getItem(FEEDBACK_KEY) || "[]");
      outbox.push({ ...receipt, ...delivery });
      localStorage.setItem(FEEDBACK_KEY, JSON.stringify(outbox));
    } catch {
      /* storage blocked: the receipt still stands for this visit */
    }
    return delivery;
  }
}

const page = new DocsPage().init();

// Docs.page is the guide; Docs.shaper is the shapeshift.js instance that reads and
// reshapes it. site-actions.js wraps both.
export const Docs = { page, shaper: page.shaper };

// A shaped link from another site's agent reshapes the page as it opens.
const shapedChanges = Docs.shaper.applyShapeFromUrl();
if (shapedChanges) {
  page.setStatus(`Opened shaped for you by your study agent: ${shapedChanges} change${shapedChanges === 1 ? "" : "s"}, each with an Undo. Use "Undo all" to see the original guide.`);
}
