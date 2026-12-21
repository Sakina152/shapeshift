// The Concepts Desk page: search, shelf chips, index cards and the "often mixed up" pairs.
// The search box uses Glossary.search, the same rule as the find_concepts site action.
// All text goes into the page with textContent.
import { Glossary } from "./glossary.js";

/**
 * Renders the catalogue and keeps its search and filter state.
 */
export class ConceptsPage {
  constructor(doc) {
    this.doc = doc;
    this.query = "";
    this.category = "";
    this.cards = new Map();
    this.labels = Object.fromEntries(Glossary.categories().map((c) => [c.id, c.label]));
    this.terms = Object.fromEntries(Glossary.all().map((c) => [c.id, c.term]));
  }

  /** Build the page and wire its controls. */
  start() {
    const doc = this.doc;
    this.grid = doc.querySelector("#cards");
    this.count = doc.querySelector("#result-count");
    this.empty = doc.querySelector("#empty");
    this.search = doc.querySelector("#search");
    this.renderChips();
    for (const concept of Glossary.all()) {
      const card = this.renderCard(concept);
      this.cards.set(concept.id, card);
      this.grid.append(card);
    }
    this.renderPairs();
    this.search.addEventListener("input", () => this.setQuery(this.search.value));
    this.doc.addEventListener("click", (event) => this.onLinkClick(event));
    this.setupTheme();
    this.setupNetworkUrl();
    this.apply();
    this.openFromHash();
    window.addEventListener("hashchange", () => this.openFromHash());
  }

  /** Read-only view of what the page shows, for tests. */
  getState() {
    return {
      query: this.query,
      category: this.category || "all",
      visible: [...this.cards].filter(([, card]) => !card.hidden).map(([id]) => id),
      open: [...this.cards].filter(([, card]) => card.classList.contains("is-open")).map(([id]) => id),
    };
  }

  renderChips() {
    const chips = this.doc.querySelector("#chips");
    const all = [{ id: "", label: "All shelves" }, ...Glossary.categories()];
    for (const cat of all) {
      const chip = this.doc.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.dataset.category = cat.id;
      if (cat.id) chip.dataset.shelf = cat.id;
      chip.setAttribute("aria-pressed", String(cat.id === this.category));
      chip.textContent = cat.label;
      chip.addEventListener("click", () => this.setCategory(cat.id));
      chips.append(chip);
    }
  }

  renderCard(concept) {
    const doc = this.doc;
    const card = doc.createElement("article");
    card.className = "card";
    card.id = `c-${concept.id}`;
    card.dataset.id = concept.id;
    card.dataset.shelf = concept.category;

    const tag = doc.createElement("p");
    tag.className = "card-shelf";
    tag.textContent = this.labels[concept.category];

    const title = doc.createElement("h3");
    title.className = "card-term";
    title.textContent = concept.term;

    const plain = doc.createElement("p");
    plain.className = "card-plain";
    plain.textContent = concept.plain;

    const toggle = doc.createElement("button");
    toggle.type = "button";
    toggle.className = "card-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", `d-${concept.id}`);
    const toggleText = doc.createElement("span");
    toggleText.textContent = "Analogy, example and related";
    const visuallyHidden = doc.createElement("span");
    visuallyHidden.className = "visually-hidden";
    visuallyHidden.textContent = ` for ${concept.term}`;
    toggle.append(toggleText, visuallyHidden);
    toggle.addEventListener("click", () => this.toggleCard(concept.id));

    const details = doc.createElement("div");
    details.className = "card-details";
    details.id = `d-${concept.id}`;
    details.hidden = true;
    details.append(
      this.detailRow("Think of it like", concept.analogy, "analogy"),
      this.detailRow("For example", concept.example, "example"),
    );
    const related = doc.createElement("div");
    related.className = "card-related";
    const relatedLabel = doc.createElement("p");
    relatedLabel.className = "detail-label";
    relatedLabel.textContent = "See also";
    const list = doc.createElement("ul");
    for (const rid of concept.related) {
      const item = doc.createElement("li");
      item.append(this.conceptLink(rid));
      list.append(item);
    }
    related.append(relatedLabel, list);
    const source = doc.createElement("p");
    source.className = "card-source";
    source.textContent = `Source: ${concept.source}`;
    details.append(related, source);

    card.append(tag, title, plain, toggle, details);
    return card;
  }

  detailRow(label, text, kind) {
    const row = this.doc.createElement("div");
    row.className = `detail detail-${kind}`;
    const head = this.doc.createElement("p");
    head.className = "detail-label";
    head.textContent = label;
    const body = this.doc.createElement("p");
    body.textContent = text;
    row.append(head, body);
    return row;
  }

  conceptLink(id) {
    const link = this.doc.createElement("a");
    link.href = `#c-${id}`;
    link.className = "concept-link";
    link.dataset.concept = id;
    link.textContent = this.terms[id] || id;
    return link;
  }

  renderPairs() {
    const box = this.doc.querySelector("#pairs");
    for (const pair of Glossary.comparisons()) {
      const card = this.doc.createElement("article");
      card.className = "pair";
      card.id = `p-${pair.ids.join("--")}`;
      const title = this.doc.createElement("h3");
      title.textContent = pair.title;
      const text = this.doc.createElement("p");
      text.textContent = pair.difference;
      const links = this.doc.createElement("p");
      links.className = "pair-links";
      links.append(this.conceptLink(pair.ids[0]), this.doc.createTextNode(" · "), this.conceptLink(pair.ids[1]));
      card.append(title, text, links);
      box.append(card);
    }
  }

  setQuery(query) {
    this.query = String(query);
    this.apply();
  }

  setCategory(category) {
    this.category = category;
    for (const chip of this.doc.querySelectorAll("#chips .chip")) {
      chip.setAttribute("aria-pressed", String(chip.dataset.category === category));
    }
    this.apply();
  }

  /** Show the cards that match the search and shelf, best match first. */
  apply() {
    const result = Glossary.search(this.query, this.category || undefined);
    const matches = result.ok ? result.matches.map((c) => c.id) : [];
    const shown = new Set(matches);
    // Keep page order with no query; order by relevance while searching.
    const order = this.query.trim() ? matches : Glossary.ids().filter((id) => shown.has(id));
    for (const id of order) {
      this.grid.append(this.cards.get(id));
    }
    for (const [id, card] of this.cards) {
      if (!shown.has(id)) this.grid.append(card);
      card.hidden = !shown.has(id);
    }
    const n = matches.length;
    const shelf = this.category ? ` on the ${this.labels[this.category]} shelf` : "";
    this.count.textContent = this.query.trim()
      ? `${n} ${n === 1 ? "card matches" : "cards match"} “${this.query.trim()}”${shelf}.`
      : `${n} ${n === 1 ? "card" : "cards"}${shelf}.`;
    this.empty.hidden = n > 0;
  }

  toggleCard(id, open) {
    const card = this.cards.get(id);
    if (!card) return false;
    const toggle = card.querySelector(".card-toggle");
    const details = card.querySelector(".card-details");
    const next = open === undefined ? details.hidden : open;
    details.hidden = !next;
    toggle.setAttribute("aria-expanded", String(next));
    card.classList.toggle("is-open", next);
    return true;
  }

  /** Open one card, clearing filters that hide it, and bring it into view. */
  reveal(id) {
    const card = this.cards.get(id);
    if (!card) return false;
    if (card.hidden) {
      this.search.value = "";
      this.query = "";
      this.setCategory("");
    }
    this.toggleCard(id, true);
    card.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    card.querySelector(".card-toggle").focus({ preventScroll: true });
    return true;
  }

  onLinkClick(event) {
    const link = event.target.closest && event.target.closest("a.concept-link");
    if (!link) return;
    event.preventDefault();
    if (this.reveal(link.dataset.concept)) {
      history.replaceState(null, "", `#c-${link.dataset.concept}`);
    }
  }

  openFromHash() {
    const match = /^#c-([a-z0-9-]+)$/.exec(location.hash);
    if (match && this.cards.has(match[1])) this.reveal(match[1]);
  }

  setupTheme() {
    const button = this.doc.querySelector("#theme-toggle");
    const root = this.doc.documentElement;
    const label = button.querySelector(".theme-label");
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : media.matches);
    const sync = () => {
      label.textContent = isDark() ? "Switch to light mode" : "Switch to dark mode";
    };
    button.addEventListener("click", () => {
      root.dataset.theme = isDark() ? "light" : "dark";
      try { localStorage.setItem("concepts-theme", root.dataset.theme); } catch (error) { /* ignore */ }
      sync();
    });
    media.addEventListener("change", sync);
    sync();
  }

  setupNetworkUrl() {
    const el = this.doc.querySelector("#network-url");
    if (el) el.textContent = new URL("concepts_desk", location.href).href.replace(/[?#].*$/, "");
  }
}

/** The one page object, shared by the page and its tests. */
export class App {
  static page = null;
}

if (typeof document !== "undefined" && document.querySelector("#cards")) {
  App.page = new ConceptsPage(document);
  App.page.start();
}
