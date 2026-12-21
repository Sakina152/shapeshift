// Pure helpers that read the guide from a Document: the live page, or a copy of
// index.html parsed in the action bridge (which has no page). No side effects.

/** The guide's section ids, in the maintainers' order. tests check the page matches. */
export const SECTION_IDS = [
  "overview", "how-it-works", "quickstart", "network", "manifest", "site-actions",
  "models-keys", "partners", "private-context", "safety", "runtime", "publishing",
  "testing", "extensions",
];

export const LEVEL_LABELS = { intro: "Beginner", core: "Core", advanced: "Advanced" };

/**
 * The sections of a guide document with their tags, in document order.
 *
 * :param doc: A Document holding the guide.
 * :return: [{id, title, level, goals, topics, minutes}]
 */
export function outlineOf(doc) {
  return [...doc.querySelectorAll(".doc-section")].map((el) => ({
    id: el.id,
    title: titleOf(el),
    level: el.dataset.level,
    goals: (el.dataset.goals || "").split(" ").filter(Boolean),
    topics: (el.dataset.topics || "").split(" ").filter(Boolean),
    minutes: Number(el.dataset.minutes) || 0,
  }));
}

/**
 * A section's title, without the level and time badges the page adds.
 *
 * :param el: A .doc-section element.
 */
export function titleOf(el) {
  return el.querySelector(".section-head h2").textContent.trim();
}

/**
 * The maintainers' plain text of one section, without page chrome or added boxes, and
 * with one code variant per code group.
 *
 * :param doc: A Document holding the guide.
 * :param id: A section id.
 * :return: {ok, id, title, text} or {ok: false, reason, field}.
 */
export function sectionTextOf(doc, id) {
  const el = doc.getElementById(id);
  if (!el || !el.classList.contains("doc-section")) {
    return { ok: false, reason: `No section "${id}".`, field: "section_id" };
  }
  const body = el.querySelector(".section-body").cloneNode(true);
  body.querySelectorAll(".code-tabs, .code-label, .copy-btn, .prereq-box, .simplified").forEach((n) => n.remove());
  body.querySelectorAll(".code-group").forEach((g) => [...g.querySelectorAll("pre")].slice(1).forEach((p) => p.remove()));
  const text = body.textContent.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  return { ok: true, id: el.id, title: titleOf(el), text: text.slice(0, 6000) };
}
