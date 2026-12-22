// Registers My Study Agent's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module"; the names listed in
// "actions.agentTools" become model tools called website_<name>.
//
// Every action wraps a Store method, the same methods the page's own form and buttons
// use. Refusals come back as {ok: false, reason, field} and change nothing.
// Import the page module by the same URL the page uses, so there is one page state.
import { App } from "./js/app.js";
import { LIMITS } from "./js/store.js";

/** The private fields get_my_profile puts in the turn's private context (sly_data). */
const PRIVATE_FIELDS = ["display_name", "code_language", "shell", "experience"];

export class SiteActions {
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
    const Store = App.store;
    return [
      // ------------------------------------------------------------ reads
      {
        name: "get_my_profile",
        description: "Read the reader's learning profile, saved in this browser: code_language (js or python), os and the matching shell (bash or powershell), experience with AI agents (new, some, experienced) and their current goal. has_profile is false when nothing is saved yet. Also returns partnerPages, the name and page link of each partner site. It never returns the reader's name: that stays private, so do not ask for it. Call it first whenever you ask a partner for the reader.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        // The profile, name included, goes to the turn's private context. The model never
        // reads it there; the network's allow rule decides which field a partner gets.
        slyData: { reads: [], writes: PRIVATE_FIELDS },
        execute: () => SiteActions.myProfile(),
      },
      {
        name: "get_study_plan",
        description: "Read the reader's study plan: the saved links, each with its item_id, title, url, why and the date it was saved. Call it before removing a link, or when the reader asks what is in their plan.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => ({ ok: true, items: Store.plan().map(({ id, title, url, why, date, site }) => ({ item_id: id, title, url, why, date, site })) }),
      },
      // ------------------------------------------------------------ writes the reader can undo on the page
      {
        name: "add_to_study_plan",
        description: "Save a link to the reader's study plan on this page, with a short title and why it helps them. Only a link a partner site gave in this conversation, such as a shaped link from Shapeshift Docs: its url must be on a partner's site (partnerPages in website_get_my_profile). Only when the reader asks to save it. The reader can remove it on the page. Returns the new item_id.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["title", "url", "why"],
          properties: {
            title: { type: "string", minLength: 1, maxLength: LIMITS.title, description: "A short title for the link, e.g. \"Add a partner site, Python path\"." },
            url: { type: "string", minLength: 8, maxLength: LIMITS.url, description: "The exact url the partner's answer gave. Copy it, never build or change it." },
            why: { type: "string", maxLength: LIMITS.why, description: "In a few words, why this link helps the reader now." },
          },
        },
        execute: (a) => Store.addToPlan(a),
      },
      {
        name: "unsave_from_study_plan",
        description: "Remove one saved link from the reader's study plan, by its item_id from website_get_study_plan. Only when the reader asks. The page shows her an Undo.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["item_id"],
          properties: { item_id: { type: "string", minLength: 2, maxLength: 6, description: "An item id such as p2." } },
        },
        execute: (a) => Store.removeFromPlan(a.item_id),
      },
      // ------------------------------------------------------------ irreversible
      {
        name: "clear_my_profile",
        description: "Delete the reader's saved learning profile, their name and their whole study plan from this browser. It cannot be undone. Only when the reader asks to be forgotten or to delete everything. The browser shows them what will be deleted and asks them to confirm; do not ask in chat.",
        effect: "irreversible",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => Store.clearAll(),
      },
    ];
  }

  /**
   * The profile the model reads, and the private copy for sly_data.
   *
   * :return: {ok, has_profile, ...public fields, partnerPages, sly_data}
   */
  static myProfile() {
    const Store = App.store;
    const result = {
      ok: true,
      ...Store.publicProfile(),
      partnerPages: App.partners.list.map((p) => ({ name: p.name, url: p.pageUrl })),
    };
    if (!result.has_profile) {
      result.note = "No profile saved yet. Ask the reader for their code language, computer and experience, or to fill in My learning profile on this page.";
      return result;
    }
    const profile = Store.profile();
    const privateCopy = {
      code_language: profile.code_language,
      shell: result.shell,
      experience: profile.experience,
    };
    if (profile.display_name) privateCopy.display_name = profile.display_name;
    result.sly_data = privateCopy;
    return result;
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
export const definitions = SiteActions.definitions;
