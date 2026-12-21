// Shaped links: a URL that opens the guide already reshaped for one reader.
//
// Another site's agent (such as a reader's personal study agent) asks for one with the
// make_shaped_link action; when the reader opens it, the page applies the changes itself,
// with no AI call, and every change keeps its Undo. Only ids from the guide are accepted.

import { SECTION_IDS } from "./guide-text.js";
import { TERMS } from "./terms.js";

const LANGS = ["js", "python"];
const SHELLS = ["bash", "powershell"];

const clean = (text, max) => String(text || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/**
 * Validate a shape request and build its link.
 *
 * :param base: The guide's page URL.
 * :param shape: {code_language, shell, read_first, skip, missing_terms, path_title, note}
 * :return: {ok, url, applies} or {ok: false, reason, field}.
 */
export function buildShapedLink(base, shape) {
  const checkIds = (ids, field) => {
    const bad = (ids || []).filter((id) => !SECTION_IDS.includes(id));
    return bad.length ? { ok: false, reason: `Unknown section ${bad.join(", ")}.`, field } : null;
  };
  const err = checkIds(shape.read_first, "read_first") || checkIds(shape.skip, "skip");
  if (err) return err;
  const badTerms = (shape.missing_terms || []).filter((t) => !TERMS[t]);
  if (badTerms.length) return { ok: false, reason: `Unknown term ${badTerms.join(", ")}.`, field: "missing_terms" };
  if (shape.code_language && !LANGS.includes(shape.code_language)) return { ok: false, reason: "Unknown language.", field: "code_language" };
  if (shape.shell && !SHELLS.includes(shape.shell)) return { ok: false, reason: "Unknown shell.", field: "shell" };
  const first = [...new Set(shape.read_first || [])];
  const skip = [...new Set(shape.skip || [])].filter((id) => !first.includes(id));
  if (!first.length && !shape.code_language && !shape.shell) {
    return { ok: false, reason: "Give at least read_first, code_language or shell.", field: "read_first" };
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
  if (shape.path_title) q.set("title", clean(shape.path_title, 60));
  if (shape.note) q.set("note", clean(shape.note, 120));

  const applies = [
    shape.code_language && `code samples in ${shape.code_language === "js" ? "JavaScript" : "Python"}`,
    shape.shell && `commands for ${shape.shell === "bash" ? "macOS / Linux" : "Windows"}`,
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
 * :return: The shape, or null when the URL has none.
 */
export function parseShape(search) {
  const q = new URLSearchParams(search);
  if (q.get("shape") !== "1") return null;
  const list = (key, allowed) => (q.get(key) || "").split(",").map((s) => s.trim()).filter((s) => allowed.includes(s));
  const lang = q.get("lang");
  const shell = q.get("shell");
  return {
    code_language: LANGS.includes(lang) ? lang : undefined,
    shell: SHELLS.includes(shell) ? shell : undefined,
    read_first: [...new Set(list("first", SECTION_IDS))].slice(0, 8),
    skip: [...new Set(list("skip", SECTION_IDS))].slice(0, 10),
    missing_terms: [...new Set(list("terms", Object.keys(TERMS)))].slice(0, 4),
    path_title: clean(q.get("title"), 60),
    note: clean(q.get("note"), 120),
  };
}
