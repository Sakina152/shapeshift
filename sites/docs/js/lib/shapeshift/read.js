// GENERATED copy of packages/shapeshift/src/read.js by scripts/sync-lib.mjs. Do not edit:
// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).
// Pure readers for a documentation page held in any Document: the live page, or a copy
// of its HTML parsed elsewhere (such as an action bridge, which has no page).
// No side effects.

/**
 * The markup contract. Every selector can be replaced in createShapeshift({markup}).
 *
 * - section: one element per section, with an id and optional data-level, data-goals,
 *   data-topics (space-separated) and data-minutes.
 * - head / title / body: inside a section: its header, its title, its body text.
 * - codeGroup: a group of alternative code samples, each a <pre data-lang data-label>.
 * - term: an inline glossary word, <span class="term" data-term="id">.
 */
export const DEFAULT_MARKUP = {
  section: ".doc-section",
  head: ".section-head",
  title: ".section-head h2",
  body: ".section-body",
  codeGroup: ".code-group",
  term: ".term",
};

/**
 * Merge a site's markup selectors over the defaults.
 *
 * :param markup: Partial selectors.
 * :return: The full set.
 */
export function markupWith(markup = {}) {
  return { ...DEFAULT_MARKUP, ...markup };
}

/**
 * A section's title, without anything the page adds around it.
 *
 * :param el: A section element.
 * :param markup: The selectors.
 */
export function titleOf(el, markup = DEFAULT_MARKUP) {
  return (el.querySelector(markup.title)?.textContent || el.id).trim();
}

/** Split a space-separated data attribute into a list. */
export function words(value) {
  return String(value || "").split(" ").filter(Boolean);
}

/**
 * The sections of a page with their tags, in document order.
 *
 * :param doc: A Document (or element) holding the page.
 * :param markup: The selectors.
 * :return: [{id, title, level, goals, topics, minutes}]
 */
export function outlineOf(doc, markup = DEFAULT_MARKUP) {
  return [...doc.querySelectorAll(markup.section)].map((el) => ({
    id: el.id,
    title: titleOf(el, markup),
    level: el.dataset.level,
    goals: words(el.dataset.goals),
    topics: words(el.dataset.topics),
    minutes: Number(el.dataset.minutes) || 0,
  }));
}

/**
 * The maintainers' plain text of one section, without page chrome or boxes added by
 * Shapeshift, and with one code variant per code group.
 *
 * :param doc: A Document holding the page.
 * :param id: A section id.
 * :param markup: The selectors.
 * :return: {ok, id, title, text} or {ok: false, reason, field}.
 */
export function sectionTextOf(doc, id, markup = DEFAULT_MARKUP) {
  const el = typeof id === "string" && id ? doc.querySelector(`[id="${quoteAttr(id)}"]`) : null;
  if (!el || !el.matches(markup.section)) {
    return { ok: false, reason: `No section "${String(id).slice(0, 60)}".`, field: "section_id" };
  }
  const body = (el.querySelector(markup.body) || el).cloneNode(true);
  body.querySelectorAll(".code-tabs, .code-label, .copy-btn, .prereq-box, .simplified, .adapted-tag, .collapsed-note")
    .forEach((n) => n.remove());
  body.querySelectorAll(markup.codeGroup).forEach((g) => [...g.querySelectorAll("pre")].slice(1).forEach((p) => p.remove()));
  const text = body.textContent.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  return { ok: true, id: el.id, title: titleOf(el, markup), text: text.slice(0, 6000) };
}

/** Escape an id for an attribute selector (works where CSS.escape does not exist). */
function quoteAttr(value) {
  return String(value).replace(/["\\]/g, "\\$&");
}
