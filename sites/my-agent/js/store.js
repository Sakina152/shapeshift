// Riya's learning profile and study plan, kept only in this browser (localStorage).
//
// No page code here: the page (app.js) and the actions (site-actions.js) both call these
// methods, so the chat and the page's own buttons follow the same rules. Every method
// that refuses returns {ok: false, reason, field} and changes nothing.

/** The choices the profile form offers, with the words the page shows for each. */
export const CHOICES = {
  code_language: { js: "JavaScript", python: "Python" },
  os: { macos_linux: "macOS or Linux", windows: "Windows" },
  experience: { new: "New to AI agents", some: "Built a little with agents", experienced: "Experienced with agents" },
};

/** The shell the docs use for each OS. */
export const SHELL_FOR_OS = { macos_linux: "bash", windows: "powershell" };

export const LIMITS = {
  goal: 200,
  display_name: 40,
  title: 80,
  why: 140,
  url: 600,
  planItems: 20,
};

const KEYS = { profile: "my-study-agent:profile", plan: "my-study-agent:plan" };

/** Replace control characters and trim. */
const clean = (value, max) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const refuse = (reason, field) => ({ ok: false, reason, field });

/** The partner sites this agent may call, read from the network's link_labels. */
export class Partners {
  /** [{name, networkUrl, origin, pageUrl}] */
  static list = [];

  /**
   * Read the partners from the built network file next to the page.
   *
   * :param siteBase: The folder URL of this site.
   * :return: The list, empty when the file cannot be read.
   */
  static async load(siteBase) {
    try {
      const response = await fetch(new URL("my_study_agent.network.json", siteBase), { cache: "no-cache" });
      const network = await response.json();
      Partners.list = Object.entries(network.link_labels || {}).map(([networkUrl, name]) => {
        const url = new URL(networkUrl);
        return { name: String(name), networkUrl, origin: url.origin, pageUrl: `${url.origin}/` };
      });
    } catch (error) {
      console.error("Could not read the partner sites from the network file", error);
      Partners.list = [];
    }
    return Partners.list;
  }

  /** The partner whose origin a URL is on, or null. */
  static forUrl(raw) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return Partners.list.find((p) => p.origin === url.origin) || null;
  }
}

export class Store {
  /** Storage, replaceable in tests. */
  static storage = typeof localStorage === "undefined" ? null : localStorage;
  /** Called after every change, with the name of what changed. */
  static listeners = [];
  /** The link removed last, so the page can offer Undo: {item, index} or null. */
  static lastRemoved = null;

  static read(key, fallback) {
    try {
      const raw = Store.storage?.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  static write(key, value) {
    if (value === null) Store.storage?.removeItem(key);
    else Store.storage?.setItem(key, JSON.stringify(value));
  }

  static changed(what) {
    for (const fn of Store.listeners) {
      try {
        fn(what);
      } catch (error) {
        console.error(error);
      }
    }
  }

  // ------------------------------------------------------------------ profile

  /** The saved profile, or null. Includes the private display name. */
  static profile() {
    const p = Store.read(KEYS.profile, null);
    return p && typeof p === "object" ? p : null;
  }

  /**
   * Check and save the profile.
   *
   * :param input: {code_language, os, experience, goal, display_name}
   * :return: {ok: true, profile} or a refusal.
   */
  static saveProfile(input) {
    for (const field of ["code_language", "os", "experience"]) {
      if (!Object.hasOwn(CHOICES[field], input[field])) {
        return refuse(`Choose one of: ${Object.values(CHOICES[field]).join(", ")}.`, field);
      }
    }
    const goal = clean(input.goal, LIMITS.goal);
    const name = clean(input.display_name, LIMITS.display_name);
    const profile = {
      code_language: input.code_language,
      os: input.os,
      experience: input.experience,
      goal,
      display_name: name,
      updated: new Date().toISOString().slice(0, 10),
    };
    Store.write(KEYS.profile, profile);
    Store.changed("profile");
    return { ok: true, profile };
  }

  /**
   * The profile as the agent may read it: everything except the display name.
   *
   * :return: The public fields, or {has_profile: false}.
   */
  static publicProfile() {
    const p = Store.profile();
    if (!p) return { has_profile: false };
    return {
      has_profile: true,
      code_language: p.code_language,
      os: p.os,
      shell: SHELL_FOR_OS[p.os],
      experience: p.experience,
      goal: p.goal || "",
      updated: p.updated,
    };
  }

  // ------------------------------------------------------------------ study plan

  /** The saved links, oldest first. */
  static plan() {
    const items = Store.read(KEYS.plan, []);
    return Array.isArray(items) ? items : [];
  }

  /**
   * Add a link to the study plan. Only links to a known partner's site are accepted.
   *
   * :param input: {title, url, why}
   * :return: {ok: true, item_id, items} or a refusal.
   */
  static addToPlan(input) {
    const title = clean(input.title, LIMITS.title + 1);
    if (!title) return refuse("Give the link a short title.", "title");
    if (title.length > LIMITS.title) return refuse(`Keep the title under ${LIMITS.title} characters.`, "title");
    const rawUrl = String(input.url ?? "").trim();
    if (rawUrl.length > LIMITS.url) return refuse("That link is too long.", "url");
    const partner = Partners.forUrl(rawUrl);
    if (!partner) {
      const known = Partners.list.map((p) => p.origin).join(", ") || "none";
      return refuse(`Only links to a partner site can be saved (${known}).`, "url");
    }
    const url = new URL(rawUrl).href;
    const why = clean(input.why, LIMITS.why + 1);
    if (why.length > LIMITS.why) return refuse(`Keep the reason under ${LIMITS.why} characters.`, "why");
    const items = Store.plan();
    if (items.some((item) => item.url === url)) return refuse("That link is already in the study plan.", "url");
    if (items.length >= LIMITS.planItems) return refuse(`The study plan holds ${LIMITS.planItems} links. Remove one first.`, "url");
    const next = items.reduce((max, item) => Math.max(max, Number(String(item.id).slice(1)) || 0), 0) + 1;
    const item = { id: `p${next}`, title, url, why, site: partner.name, date: new Date().toISOString().slice(0, 10) };
    Store.write(KEYS.plan, [...items, item]);
    Store.changed("plan");
    return { ok: true, item_id: item.id, items: Store.plan().length };
  }

  /**
   * Remove one link from the study plan.
   *
   * :param id: An item id such as p2.
   * :return: {ok: true, removed} or a refusal.
   */
  static removeFromPlan(id) {
    const items = Store.plan();
    const item = items.find((i) => i.id === id);
    if (!item) return refuse(`There is no saved link "${clean(id, 12)}". Read the plan first.`, "item_id");
    Store.write(KEYS.plan, items.filter((i) => i.id !== id));
    Store.lastRemoved = { item, index: items.indexOf(item) };
    Store.changed("plan");
    return { ok: true, removed: { item_id: item.id, title: item.title }, items: items.length - 1, note: "The reader can undo this on the page." };
  }

  /** Put back the link removed last, where it was. */
  static undoRemove() {
    const last = Store.lastRemoved;
    if (!last) return refuse("There is no removed link to put back.", "item_id");
    const items = Store.plan();
    if (items.some((i) => i.id === last.item.id || i.url === last.item.url)) {
      Store.lastRemoved = null;
      return refuse("That link is already back in the study plan.", "item_id");
    }
    items.splice(Math.min(last.index, items.length), 0, last.item);
    Store.write(KEYS.plan, items);
    Store.lastRemoved = null;
    Store.changed("plan");
    return { ok: true, restored: last.item.id };
  }

  /** What clearing would delete, for the confirmation dialog. */
  static clearPreview() {
    return { has_profile: Boolean(Store.profile()), plan_items: Store.plan().length };
  }

  /** Delete the profile and the study plan. */
  static clearAll() {
    const before = Store.clearPreview();
    if (!before.has_profile && !before.plan_items) {
      return { ok: true, deleted_profile: false, deleted_plan_items: 0, note: "Nothing was saved, so nothing was deleted." };
    }
    Store.write(KEYS.profile, null);
    Store.write(KEYS.plan, null);
    Store.lastRemoved = null;
    Store.changed("profile");
    Store.changed("plan");
    return { ok: true, deleted_profile: before.has_profile, deleted_plan_items: before.plan_items };
  }
}
