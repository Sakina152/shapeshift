// Action definitions that both the page (site-actions.js) and the action bridge
// (bridge/bridge-actions.js) use. This module must not touch the page: the bridge runs
// in a hidden frame that has none.

import { SECTION_IDS } from "./guide-text.js";
import { TERMS } from "./terms.js";

const TERM_IDS = Object.keys(TERMS);

/**
 * The shaped-link read: a link that opens the guide already shaped for one reader.
 *
 * :param build: (shape) => {ok, url, applies} or a refusal.
 */
export function makeShapedLinkAction(build) {
  const ids = (what, max) => ({
    type: "array",
    maxItems: max,
    items: { type: "string", enum: SECTION_IDS },
    description: what,
  });
  return {
    name: "make_shaped_link",
    description: "Make a link that opens this guide already shaped for one reader: code samples in their language, the sections they need moved first and set as their reading path, sections they can skip collapsed, and key terms explained first. Use it when a request describes a reader (what they know and want) and asks what to read or for a link to the guide. Use section ids from website_get_page_state. Opening the link calls no AI and every change has an Undo. Give the reader the url from the result.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        code_language: { type: "string", enum: ["js", "python"], description: "The reader's programming language, if known." },
        shell: { type: "string", enum: ["bash", "powershell"], description: "bash for macOS/Linux, powershell for Windows, if known." },
        read_first: ids("Section ids the reader needs, in reading order (2 to 6 is best).", 6),
        skip: ids("Section ids the reader already knows or does not need now.", 8),
        missing_terms: {
          type: "array",
          maxItems: 4,
          items: { type: "string", enum: TERM_IDS },
          description: "Glossary term ids the reader likely lacks, explained at the top of the first section.",
        },
        path_title: { type: "string", maxLength: 60, description: "A short title for the reading path, e.g. \"Live today, Python first\"." },
        note: { type: "string", maxLength: 120, description: "A short reason shown to the reader on the moved sections." },
      },
    },
    execute: (a) => build(a),
  };
}

/**
 * The section-text read, with the same name and input as the page's own.
 *
 * :param read: (sectionId) => {ok, id, title, text} or a refusal.
 */
export function sectionTextAction(read) {
  return {
    name: "get_section_text",
    description: "Read the maintainers' own text of one section of the guide. Call it before answering a question from the guide, and before writing a plain-words version of a section.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["section_id"],
      properties: {
        section_id: { type: "string", enum: SECTION_IDS, description: "The section to read. A section id from website_get_page_state." },
      },
    },
    execute: (a) => read(a.section_id),
  };
}
