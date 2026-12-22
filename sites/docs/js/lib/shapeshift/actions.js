// GENERATED copy of packages/shapeshift/src/actions.js by scripts/sync-lib.mjs. Do not edit:
// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).
// Site-action definitions for an agentify-website runtime (or any tool host).
//
// siteActions(ss) wraps a Shapeshift instance: the page's own agents read and reshape
// the page through these, with the same rules as the page's buttons. bridgeActions()
// gives the page-free reads another site's agents may call through the action bridge,
// which has no page: they fetch the page's HTML and parse it.
//
// Schemas use only the keywords the runtime accepts: type, properties, required,
// additionalProperties (false), items, enum, minimum, maximum, minLength, maxLength,
// minItems, maxItems, format, title, description, default.

import { markupWith, outlineOf, sectionTextOf } from "./read.js";
import { buildShapedLink } from "./shape-link.js";

/** "js for JavaScript, python for Python" from {id: {hint}}. */
const hints = (choices) => Object.entries(choices).map(([id, c]) => `${id} for ${c.hint}`).join(", ");

const pick = (describe, name, fallback) => (describe && describe[name]) || fallback;

/**
 * The shaped-link read: a link that opens the page already shaped for one reader.
 *
 * :param vocab: {sectionIds, termIds, languages, shells}
 * :param build: (shape) => {ok, url, applies} or a refusal.
 * :param describe: Optional {make_shaped_link: "description"} override.
 */
export function shapedLinkAction(vocab, build, describe) {
  const ids = (what, max) => ({
    type: "array",
    maxItems: max,
    items: { type: "string", enum: vocab.sectionIds },
    description: what,
  });
  const properties = {};
  if (Object.keys(vocab.languages).length) {
    properties.code_language = { type: "string", enum: Object.keys(vocab.languages), description: "The reader's programming language, if known." };
  }
  if (Object.keys(vocab.shells).length) {
    properties.shell = { type: "string", enum: Object.keys(vocab.shells), description: `${hints(vocab.shells)}, if known.` };
  }
  Object.assign(properties, {
    read_first: ids("Section ids the reader needs, in reading order (2 to 6 is best).", 6),
    skip: ids("Section ids the reader already knows or does not need now.", 8),
  });
  if (vocab.termIds.length) {
    properties.missing_terms = {
      type: "array",
      maxItems: 4,
      items: { type: "string", enum: vocab.termIds },
      description: "Glossary term ids the reader likely lacks, explained at the top of the first section.",
    };
  }
  properties.path_title = { type: "string", maxLength: 60, description: "A short title for the reading path, e.g. \"Live today, Python first\"." };
  properties.note = { type: "string", maxLength: 120, description: "A short reason shown to the reader on the moved sections." };
  return {
    name: "make_shaped_link",
    description: pick(describe, "make_shaped_link", "Make a link that opens this guide already shaped for one reader: code samples in their language, the sections they need moved first and set as their reading path, sections they can skip collapsed, and key terms explained first. Use it when a request describes a reader (what they know and want) and asks what to read or for a link to the guide. Use section ids from website_get_page_state. Opening the link calls no AI and every change has an Undo. Give the reader the url from the result."),
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties },
    execute: (a) => build(a || {}),
  };
}

/**
 * The section-text read.
 *
 * :param sectionIds: The page's section ids.
 * :param read: (sectionId) => {ok, id, title, text} or a refusal.
 * :param describe: Optional {get_section_text: "description"} override.
 */
export function sectionTextAction(sectionIds, read, describe) {
  return {
    name: "get_section_text",
    description: pick(describe, "get_section_text", "Read the maintainers' own text of one section of the guide. Call it before answering a question from the guide, and before writing a plain-words version of a section."),
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["section_id"],
      properties: {
        section_id: { type: "string", enum: sectionIds, description: "The section to read. A section id from website_get_page_state." },
      },
    },
    execute: (a) => read(a?.section_id),
  };
}

/**
 * Every site action for a page, in the order the model should see them.
 *
 * :param ss: A Shapeshift instance.
 * :param options: {describe: {action_name: "description"}} to reword any action.
 * :return: Definitions {name, description, effect, inputSchema, execute}.
 */
export function siteActions(ss, options = {}) {
  const d = options.describe || {};
  const SECTION_IDS = ss.sectionIds();
  const TERM_IDS = Object.keys(ss.terms);
  const vocab = ss.vocabulary();
  const hasLang = Object.keys(ss.languages).length > 0;
  const hasShell = Object.keys(ss.shells).length > 0;
  const empty = { type: "object", properties: {}, additionalProperties: false };
  const sectionId = (what) => ({ type: "string", enum: SECTION_IDS, description: `${what} A section id from website_get_page_state.` });
  const sectionIdList = (what, max) => ({
    type: "array",
    minItems: 1,
    maxItems: max,
    items: { type: "string", enum: SECTION_IDS },
    description: `${what} Section ids from website_get_page_state.`,
  });
  const reason = {
    type: "string",
    maxLength: 100,
    description: "A short reason the reader will see, written to them, e.g. \"you already know Python\".",
  };
  const only = (cond, props) => (cond ? props : {});

  const defs = [
    // ------------------------------------------------------------ reads
    {
      name: "get_page_state",
      description: pick(d, "get_page_state", "Read the guide's current shape: every section in visible order with its id, title, level, goals, topics, minutes, whether it is collapsed or read, its code languages; the reader's code preferences; the active changes with their ids; the reading path; and the glossary term ids. Call it first in every turn that reshapes the page."),
      effect: "read",
      inputSchema: empty,
      execute: () => ss.getPageState(),
    },
    {
      name: "get_reader_signals",
      description: pick(d, "get_reader_signals", "Read how the reader has used the page so far: the goal they typed, seconds on the page, sections read and glanced over, seconds per section, code they copied (with its language), code tabs they chose, glossary terms they looked up, and their code preferences. Contains no personal data. Use it to infer what they know and want."),
      effect: "read",
      inputSchema: empty,
      execute: () => ss.getReaderSignals(),
    },
    sectionTextAction(SECTION_IDS, (id) => ss.getSectionText(id), d),
    shapedLinkAction(vocab, (shape) => ss.makeShapedLink(shape), d),
    // ------------------------------------------------------------ undoable writes
    {
      name: "apply_shape",
      description: pick(d, "apply_shape", "Reshape the whole guide for a reader in ONE call: code language and shell, sections to read first, sections they can skip (collapsed with a Show button), glossary terms to explain in a box above the first section, and a reading path. Give only the parts that apply. Everything is checked first, so a refusal changes nothing. Each part becomes its own change with its own Undo. Returns the change ids."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["reason"],
        properties: {
          ...only(hasLang, { code_language: { type: "string", enum: Object.keys(ss.languages), description: "The reader's language, if known." } }),
          ...only(hasShell, { shell: { type: "string", enum: Object.keys(ss.shells), description: `${hints(ss.shells)}, if known.` } }),
          read_first: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", enum: SECTION_IDS }, description: "Sections to put at the top, most needed first. Section ids from website_get_page_state." },
          skip: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", enum: SECTION_IDS }, description: "Sections the reader already knows or does not need now. Never one in read_first or path." },
          skip_reason: { type: "string", maxLength: 100, description: "Shown on each skipped section, written to the reader, e.g. \"you already know HTTP basics\"." },
          ...only(TERM_IDS.length, { missing_terms: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", enum: TERM_IDS }, description: "Glossary term ids the reader likely lacks." } }),
          path: {
            type: "array",
            minItems: 2,
            maxItems: 6,
            description: "The reading path, in order.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["section_id"],
              properties: {
                section_id: { type: "string", enum: SECTION_IDS },
                why: { type: "string", maxLength: 90, description: "Why this step, for this reader." },
              },
            },
          },
          path_title: { type: "string", maxLength: 60, description: "A short title for the path." },
          reason,
        },
      },
      execute: (a) => ss.applyShape(a || {}),
    },
    {
      name: "move_sections_first",
      description: pick(d, "move_sections_first", "Move sections to the top of the guide in the given order; all other sections keep their order below. Use it to put what the reader needs now first. The reader sees a tag with your reason and can undo it. Returns the change id."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section_ids", "reason"],
        properties: { section_ids: sectionIdList("The sections to put first, in reading order.", 6), reason },
      },
      execute: (a) => ss.moveSectionsFirst(a?.section_ids, a?.reason),
    },
    {
      name: "set_sections_collapsed",
      description: pick(d, "set_sections_collapsed", "Collapse sections the reader does not need now (their title stays, with your reason and a Show button), or expand collapsed ones. Never collapse every section, and never collapse a section on the reader's path. Returns the change id."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section_ids", "collapsed", "reason"],
        properties: {
          section_ids: sectionIdList("The sections to collapse or expand.", 10),
          collapsed: { type: "boolean", description: "true to collapse, false to expand." },
          reason,
        },
      },
      execute: (a) => ss.setCollapsed(a?.section_ids, a?.collapsed, a?.reason),
    },
    ...(hasLang || hasShell ? [{
      name: "set_code_language",
      description: pick(d, "set_code_language", `Switch every code sample that has a choice to the reader's ${[hasLang && "programming language", hasShell && "shell"].filter(Boolean).join(" and/or ")}.${hasLang && hasShell ? " Give at least one of language and shell." : ""} Returns the change id.`),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ...only(hasLang, { language: { type: "string", enum: Object.keys(ss.languages), description: `${hints(ss.languages)}.` } }),
          ...only(hasShell, { shell: { type: "string", enum: Object.keys(ss.shells), description: `${hints(ss.shells)}.` } }),
        },
      },
      execute: (a) => ss.setCodeLanguage(a?.language, a?.shell),
    }] : []),
    ...(TERM_IDS.length ? [{
      name: "add_prereq_box",
      description: pick(d, "add_prereq_box", "Add a \"Before you start\" box at the top of a section, defining up to 4 glossary terms the reader likely lacks. The definitions come from the site's glossary, not from you. Returns the change id."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section_id", "term_ids"],
        properties: {
          section_id: sectionId("The section that uses the terms."),
          term_ids: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { type: "string", enum: TERM_IDS },
            description: "Glossary term ids from website_get_page_state (glossaryTerms).",
          },
        },
      },
      execute: (a) => ss.addPrereqBox(a?.section_id, a?.term_ids),
    }] : []),
    {
      name: "show_simplified_section",
      description: pick(d, "show_simplified_section", "Show a plain-words version of a section above its original text, labelled as written by the reader's AI model. First call website_get_section_text for that section, and use only facts from it: no new claims, numbers or advice. Short sentences, no jargon, or define it. Returns the change id."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section_id", "paragraphs"],
        properties: {
          section_id: sectionId("The section to simplify."),
          paragraphs: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { type: "string", minLength: 1, maxLength: 400 },
            description: "One to four short paragraphs in plain words, in the reader's language.",
          },
        },
      },
      execute: (a) => ss.showSimplified(a?.section_id, a?.paragraphs),
    },
    {
      name: "set_reading_path",
      description: pick(d, "set_reading_path", "Show the reader a personal reading path: 2 to 8 sections in the order to read them, each with a short why. Replaces any earlier path. Returns the change id."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "steps"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 60, description: "A short title, e.g. \"Live today, Python first\"." },
          steps: {
            type: "array",
            minItems: 2,
            maxItems: 8,
            description: "The sections in reading order.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["section_id", "why"],
              properties: {
                section_id: sectionId("A section on the path."),
                why: { type: "string", maxLength: 90, description: "Why this section, for this reader, in a few words." },
              },
            },
          },
        },
      },
      execute: (a) => ss.setReadingPath(a?.steps, a?.title),
    },
    {
      name: "undo_change",
      description: pick(d, "undo_change", "Undo one earlier change by its id (from activeChanges in website_get_page_state), e.g. when the reader says a change did not help."),
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["change_id"],
        properties: { change_id: { type: "string", minLength: 2, maxLength: 10, description: "A change id such as c3." } },
      },
      execute: (a) => ss.undoChange(a?.change_id),
    },
    {
      name: "reset_page",
      description: pick(d, "reset_page", "Undo every change and show the guide as the maintainers wrote it. Use it when the reader asks for the original page or starts over with a very different goal."),
      effect: "write",
      inputSchema: empty,
      execute: () => ss.resetPage(),
    },
  ];

  // ------------------------------------------------------------ irreversible
  const fb = ss.options.feedback;
  if (fb && typeof fb.deliver === "function") {
    defs.push({
      name: "send_feedback",
      description: pick(d, "send_feedback", "Send the reader's feedback about one section to the guide's maintainers. Only when the reader asks to send feedback; use their words. The browser shows the reader the section and message and asks them to confirm. Returns a receipt id."),
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["section_id", "kind", "message"],
        properties: {
          section_id: sectionId("The section the feedback is about."),
          kind: { type: "string", enum: Object.keys(fb.kinds || { comment: "" }), description: "What kind of problem the reader reports." },
          message: { type: "string", minLength: 5, maxLength: 500, description: "The reader's feedback, in their words." },
        },
      },
      execute: (a) => ss.sendFeedback(a?.section_id, a?.kind, a?.message),
    });
  }
  return defs;
}

/**
 * The reads a site shares with other sites' agents through its action bridge, which has
 * no page: each read fetches the page's HTML and parses it. Only public page content is
 * returned; nothing here sees a reader's page, signals or changes, and nothing changes.
 *
 * :param options:
 *   pageUrl: The page's HTML address (fetched on each read).
 *   linkUrl: The address shaped links point to (default pageUrl).
 *   sectionIds: The page's section ids (needed now, for the schemas).
 *   terms, languages, shells, markup: As for createShapeshift.
 *   trustedHtml: (html) => value DOMParser accepts under Trusted Types (default: as is).
 *   partnerPages: async () => [{name, url}], optional, added to the page state.
 *   callerOrigins: Who may call (default ["*"], every site).
 *   describe: {action_name: "description"} overrides.
 * :return: Definitions with availability "bridge".
 */
export function bridgeActions(options) {
  const markup = markupWith(options.markup);
  const toHtml = options.trustedHtml || ((html) => html);
  const choices = (map = {}) => Object.fromEntries(Object.entries(map).map(([id, v]) => [id, typeof v === "string" ? { label: v, hint: v } : { label: v.label, hint: v.hint || v.label }]));
  const vocab = {
    sectionIds: [...options.sectionIds],
    termIds: Object.keys(options.terms || {}),
    languages: choices(options.languages),
    shells: choices(options.shells),
  };
  const linkUrl = options.linkUrl || options.pageUrl;
  const share = (def) => ({ ...def, availability: "bridge", callerOrigins: options.callerOrigins || ["*"] });

  async function readPage() {
    if (typeof DOMParser === "undefined") throw new Error("Reading the page needs a browser.");
    const response = await fetch(options.pageUrl);
    if (!response.ok) throw new Error(`The page answered ${response.status}.`);
    const page = new DOMParser().parseFromString(toHtml(await response.text()), "text/html");
    const base = page.createElement("base");
    base.href = options.pageUrl;
    page.head.prepend(base);
    return page;
  }

  async function pageState() {
    const page = await readPage();
    return {
      guidePage: linkUrl,
      sections: outlineOf(page, markup),
      glossaryTerms: vocab.termIds,
      ...(options.partnerPages ? { partnerPages: await options.partnerPages() } : {}),
      note: "Read-only copy of the public guide. No reader page here: use website_make_shaped_link to give the reader a shaped link.",
    };
  }

  async function sectionText(id) {
    if (!vocab.sectionIds.includes(id)) return { ok: false, reason: `No section "${String(id).slice(0, 60)}".`, field: "section_id" };
    return sectionTextOf(await readPage(), id, markup);
  }

  return [
    share({
      name: "get_page_state",
      description: pick(options.describe, "get_page_state", "Read the guide's outline: every section with its id, title, level, goals, topics and minutes; the glossary term ids; and the guide's page link. You are running for another site, so there is no reader page to reshape here: to shape the guide for a reader, use website_make_shaped_link."),
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: pageState,
    }),
    share(sectionTextAction(vocab.sectionIds, sectionText, options.describe)),
    share(shapedLinkAction(vocab, (shape) => buildShapedLink(linkUrl, shape, vocab), options.describe)),
  ];
}
