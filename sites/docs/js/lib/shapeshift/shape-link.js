// GENERATED copy of packages/shapeshift/src/shape-link.js by scripts/sync-lib.mjs. Do not edit:
// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).
// Shaped links: a URL that opens a page already reshaped for one reader.
//
// Another site's agent (such as a reader's personal study agent) asks for one; when the
// reader opens it, the page applies the changes itself, with no AI call, and every change
// keeps its Undo. Only ids the page knows are accepted, on both ends.
//
// Format (query string; every part optional except shape=1):
//   ?shape=1&lang=<language>&shell=<shell>&first=<id,id>&skip=<id,id>&terms=<term,term>
//    &title=<path title, max 60>&note=<reason, max 120>

/**
 * The words a page knows, used to check a shape.
 *
 * @typedef {object} Vocabulary
 * @property {string[]} sectionIds
 * @property {string[]} termIds
 * @property {Object<string, {label: string}>} languages  Code languages, by id.
 * @property {Object<string, {label: string}>} shells     Command shells, by id.
 */

/** Strip control characters and cut to length. */
export const cleanText = (text, max) => String(text || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

const refuse = (reason, field) => ({ ok: false, reason, field });

/**
 * Validate a shape request and build its link.
 *
 * :param base: The page's URL.
 * :param shape: {code_language, shell, read_first, skip, missing_terms, path_title, note}
 * :param vocab: The page's Vocabulary.
 * :return: {ok, url, applies} or {ok: false, reason, field}.
 */
export function buildShapedLink(base, shape, vocab) {
  shape = shape || {};
  const unknown = (ids) => (Array.isArray(ids) ? ids : []).filter((id) => !vocab.sectionIds.includes(id));
  if (unknown(shape.read_first).length) return refuse(`Unknown section ${unknown(shape.read_first).join(", ")}.`, "read_first");
  if (unknown(shape.skip).length) return refuse(`Unknown section ${unknown(shape.skip).join(", ")}.`, "skip");
  const badTerms = (shape.missing_terms || []).filter((t) => !vocab.termIds.includes(t));
  if (badTerms.length) return refuse(`Unknown term ${badTerms.join(", ")}.`, "missing_terms");
  if (shape.code_language && !Object.hasOwn(vocab.languages, shape.code_language)) return refuse("Unknown language.", "code_language");
  if (shape.shell && !Object.hasOwn(vocab.shells, shape.shell)) return refuse("Unknown shell.", "shell");
  const first = [...new Set(shape.read_first || [])];
  const skip = [...new Set(shape.skip || [])].filter((id) => !first.includes(id));
  if (!first.length && !shape.code_language && !shape.shell) {
    return refuse("Give at least read_first, code_language or shell.", "read_first");
  }

  const url = new URL(base);
  url.search = "";
  url.hash = "";
  const q = url.searchParams;
  q.set("shape", "1");
  if (shape.code_language) q.set("lang", shape.code_language);
  if (shape.shell) q.set("shell", shape.shell);
  if (first.length) q.set("first", first.join(","));
  if (skip.length) q.set("skip", skip.join(","));
  if (shape.missing_terms?.length) q.set("terms", [...new Set(shape.missing_terms)].join(","));
  if (shape.path_title) q.set("title", cleanText(shape.path_title, 60));
  if (shape.note) q.set("note", cleanText(shape.note, 120));

  const applies = [
    shape.code_language && `code samples in ${vocab.languages[shape.code_language].label}`,
    shape.shell && `commands for ${vocab.shells[shape.shell].label}`,
    first.length && `${first.length} sections moved first and set as the reading path`,
    skip.length && `${skip.length} sections collapsed`,
    shape.missing_terms?.length && `${shape.missing_terms.length} key terms explained first`,
  ].filter(Boolean);
  return { ok: true, url: url.href, applies };
}

/**
 * Read a shape request from a page URL. Unknown ids are dropped, never trusted.
 *
 * :param search: location.search.
 * :param vocab: The page's Vocabulary.
 * :return: The shape, or null when the URL has none.
 */
export function parseShape(search, vocab) {
  const q = new URLSearchParams(search);
  if (q.get("shape") !== "1") return null;
  const list = (key, allowed) => (q.get(key) || "").split(",").map((s) => s.trim()).filter((s) => allowed.includes(s));
  const lang = q.get("lang");
  const shell = q.get("shell");
  return {
    code_language: lang && Object.hasOwn(vocab.languages, lang) ? lang : undefined,
    shell: shell && Object.hasOwn(vocab.shells, shell) ? shell : undefined,
    read_first: [...new Set(list("first", vocab.sectionIds))].slice(0, 8),
    skip: [...new Set(list("skip", vocab.sectionIds))].slice(0, 10),
    missing_terms: [...new Set(list("terms", vocab.termIds))].slice(0, 4),
    path_title: cleanText(q.get("title"), 60),
    note: cleanText(q.get("note"), 120),
  };
}
