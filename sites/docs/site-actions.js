// Registers Shapeshift Docs' operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module"; the names listed in
// "actions.agentTools" become model tools called website_<name>.
//
// Every action wraps a method on Docs.page or Docs.shaper, the same methods the page's
// own buttons use. Refusals come back as {ok: false, reason, field} and change nothing.
// Import the page module by the same URL the page uses, so there is one page state.
import { Docs } from "./js/docs.js";
import { TERMS } from "./js/terms.js";
import { makeShapedLinkAction, sectionTextAction } from "./js/shared-actions.js";

const SECTION_IDS = Docs.page.sectionIds();
const TERM_IDS = Object.keys(TERMS);

const sectionId = (what) => ({
  type: "string",
  enum: SECTION_IDS,
  description: `${what} A section id from website_get_page_state.`,
});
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

class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const def of SiteActions.definitions()) actions.register(def);
  }

  /** The action definitions, in the order the model sees them. */
  static definitions() {
    return [
      // ------------------------------------------------------------ reads
      {
        name: "get_page_state",
        description: "Read the guide's current shape: every section in visible order with its id, title, level (intro, core, advanced), goals, topics, minutes, whether it is collapsed or read, its code languages; the reader's code preferences; the active changes with their ids; the reading path; the glossary term ids; and partnerPages, the name and page link of each partner site. Call it first in every turn that reshapes the page.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => Docs.shaper.getPageState(),
      },
      {
        name: "get_reader_signals",
        description: "Read how the reader has used the page so far: the goal they typed, seconds on the page, sections read and glanced over, seconds per section, code they copied (with its language), code tabs they chose, glossary terms they looked up, and their code preferences. Contains no personal data. Use it to infer what they know and want.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => Docs.page.getReaderSignals(),
      },
      sectionTextAction((id) => Docs.shaper.getSectionText(id)),
      makeShapedLinkAction((shape) => Docs.shaper.makeShapedLink(shape)),
      // ------------------------------------------------------------ undoable writes
      {
        name: "apply_shape",
        description: "Reshape the whole guide for a reader in ONE call: code language and shell, sections to read first, sections they can skip (collapsed with a Show button), glossary terms to explain in a box above the first section, and a reading path. Give only the parts that apply. Everything is checked first, so a refusal changes nothing. Each part becomes its own change with its own Undo. Returns the change ids.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["reason"],
          properties: {
            code_language: { type: "string", enum: ["js", "python"], description: "The reader's language, if known." },
            shell: { type: "string", enum: ["bash", "powershell"], description: "bash for macOS or Linux, powershell for Windows, if known." },
            read_first: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", enum: SECTION_IDS }, description: "Sections to put at the top, most needed first. Section ids from website_get_page_state." },
            skip: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", enum: SECTION_IDS }, description: "Sections the reader already knows or does not need now. Never one in read_first or path." },
            skip_reason: { type: "string", maxLength: 100, description: "Shown on each skipped section, written to the reader, e.g. \"you already know HTTP basics\"." },
            missing_terms: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", enum: TERM_IDS }, description: "Glossary term ids the reader likely lacks." },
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
        execute: (a) => Docs.shaper.applyShape(a),
      },
      {
        name: "move_sections_first",
        description: "Move sections to the top of the guide in the given order; all other sections keep their order below. Use it to put what the reader needs now first. The reader sees a tag with your reason and can undo it. Returns the change id.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["section_ids", "reason"],
          properties: { section_ids: sectionIdList("The sections to put first, in reading order.", 6), reason },
        },
        execute: (a) => Docs.shaper.moveSectionsFirst(a.section_ids, a.reason),
      },
      {
        name: "set_sections_collapsed",
        description: "Collapse sections the reader does not need now (their title stays, with your reason and a Show button), or expand collapsed ones. Never collapse every section, and never collapse a section on the reader's path. Returns the change id.",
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
        execute: (a) => Docs.shaper.setCollapsed(a.section_ids, a.collapsed, a.reason),
      },
      {
        name: "set_code_language",
        description: "Switch every code sample that has a choice to the reader's programming language and/or shell. Give at least one of language and shell. Returns the change id.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          properties: {
            language: { type: "string", enum: ["js", "python"], description: "js for JavaScript/Node, python for Python." },
            shell: { type: "string", enum: ["bash", "powershell"], description: "bash for macOS/Linux, powershell for Windows." },
          },
        },
        execute: (a) => Docs.shaper.setCodeLanguage(a.language, a.shell),
      },
      {
        name: "add_prereq_box",
        description: "Add a \"Before you start\" box at the top of a section, defining up to 4 glossary terms the reader likely lacks. The definitions come from the site's glossary, not from you. Returns the change id.",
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
        execute: (a) => Docs.shaper.addPrereqBox(a.section_id, a.term_ids),
      },
      {
        name: "show_simplified_section",
        description: "Show a plain-words version of a section above its original text, labelled as written by the reader's AI model. First call website_get_section_text for that section, and use only facts from it: no new claims, numbers or advice. Short sentences, no jargon, or define it. Returns the change id.",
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
        execute: (a) => Docs.shaper.showSimplified(a.section_id, a.paragraphs),
      },
      {
        name: "set_reading_path",
        description: "Show the reader a personal reading path: 2 to 8 sections in the order to read them, each with a short why. Replaces any earlier path. Returns the change id.",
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
        execute: (a) => Docs.shaper.setReadingPath(a.steps, a.title),
      },
      {
        name: "undo_change",
        description: "Undo one earlier change by its id (from activeChanges in website_get_page_state), e.g. when the reader says a change did not help.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["change_id"],
          properties: { change_id: { type: "string", minLength: 2, maxLength: 10, description: "A change id such as c3." } },
        },
        execute: (a) => Docs.shaper.undoChange(a.change_id),
      },
      {
        name: "reset_page",
        description: "Undo every change and show the guide as the maintainers wrote it. Use it when the reader asks for the original page or starts over with a very different goal.",
        effect: "write",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => Docs.shaper.resetPage(),
      },
      // ------------------------------------------------------------ irreversible
      {
        name: "send_feedback",
        description: "Send the reader's feedback about one section to the guide's maintainers. Only when the reader asks to send feedback; use their words. The browser shows the reader the section and message and asks them to confirm. Returns a receipt id.",
        effect: "irreversible",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["section_id", "kind", "message"],
          properties: {
            section_id: sectionId("The section the feedback is about."),
            kind: { type: "string", enum: ["confusing", "outdated", "missing_example", "error"], description: "What kind of problem the reader reports." },
            message: { type: "string", minLength: 5, maxLength: 500, description: "The reader's feedback, in their words." },
          },
        },
        execute: (a) => Docs.shaper.sendFeedback(a.section_id, a.kind, a.message),
      },
    ];
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
export const definitions = SiteActions.definitions;
