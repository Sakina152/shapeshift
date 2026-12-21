// The My Study Agent page: the profile form, the study plan and the quick question.
// site-actions.js and site.js import App from here, so the chat and the page's own
// buttons share one Store and one rendering.
import { CHOICES, Partners, Store } from "./store.js";
import { confirmDialog } from "./dialog.js";

const SITE_BASE = new URL("../", import.meta.url).href;

/** Words for the "Forget me" dialog, used by the page button and by the agent's action. */
export const FORGET_DIALOG = {
  title: "Forget my profile and study plan?",
  sentence: "This deletes your learning profile, your name and every saved link from this browser. It cannot be undone.",
  confirm: "Delete everything",
  decline: "Keep my notebook",
};

class Page {
  constructor() {
    this.form = document.querySelector("#profile-form");
    this.planList = document.querySelector("#plan-list");
    this.planEmpty = document.querySelector("#plan-empty");
  }

  /** Wire the page's own controls. */
  start() {
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(this.form);
      const result = Store.saveProfile(Object.fromEntries(data.entries()));
      this.formStatus(result.ok ? "Saved. Your agent will use it from your next message." : result.reason);
    });
    document.querySelector("#forget-me").addEventListener("click", () => this.forgetMe());
    document.querySelector("#ask-partner").addEventListener("click", (event) => {
      const question = event.currentTarget.dataset.question;
      // site.js handles the event once the agent is ready; without it, say why.
      const ask = new CustomEvent("mystudy:ask", { detail: { question }, cancelable: true });
      if (document.dispatchEvent(ask)) {
        this.setStatus("Your agent is still loading. Try again in a moment.");
      }
    });
    this.planList.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-remove]");
      if (!button) return;
      const result = Store.removeFromPlan(button.dataset.remove);
      if (!result.ok) this.setStatus(result.reason);
    });
    document.querySelector("#plan-undo-button").addEventListener("click", () => {
      const result = Store.undoRemove();
      if (!result.ok) this.setStatus(result.reason);
    });
    Store.listeners.push(() => this.render());
    this.render();
  }

  /** Show the saved profile and plan. */
  render() {
    this.renderProfile();
    this.renderPlan();
    this.renderPartners();
  }

  renderProfile() {
    const profile = Store.profile();
    document.querySelector("#hello-name").textContent = profile?.display_name || "there";
    for (const field of Object.keys(CHOICES)) {
      for (const input of this.form.querySelectorAll(`input[name="${field}"]`)) {
        input.checked = Boolean(profile) && input.value === profile[field];
      }
    }
    this.form.elements.goal.value = profile?.goal || "";
    this.form.elements.display_name.value = profile?.display_name || "";
  }

  renderPlan() {
    const items = Store.plan();
    this.planList.replaceChildren(...items.map((item) => this.planItem(item)));
    this.planEmpty.hidden = items.length > 0;
    const undo = document.querySelector("#plan-undo");
    const last = Store.lastRemoved;
    undo.hidden = !last;
    document.querySelector("#plan-undo-text").textContent = last ? `Removed “${last.item.title}”.` : "";
  }

  /** One saved link. Every value is text: the agent wrote the title and the reason. */
  planItem(item) {
    const li = document.createElement("li");
    li.className = "plan-item";
    li.dataset.id = item.id;
    const link = document.createElement("a");
    link.className = "plan-title";
    link.href = item.url;
    link.rel = "noopener";
    link.textContent = item.title;
    const why = document.createElement("p");
    why.className = "plan-why";
    why.textContent = item.why || "";
    why.hidden = !item.why;
    const meta = document.createElement("p");
    meta.className = "plan-meta";
    const date = document.createElement("time");
    date.dateTime = item.date;
    date.textContent = item.date;
    meta.append(`Saved `, date, ` · from ${item.site || "a partner site"}`);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-small btn-quiet";
    remove.dataset.remove = item.id;
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove “${item.title}”`);
    li.append(link, why, meta, remove);
    return li;
  }

  renderPartners() {
    const line = document.querySelector("#partner-line");
    line.replaceChildren();
    if (!Partners.list.length) return;
    line.append("Partner sites your agent may ask: ");
    Partners.list.forEach((partner, i) => {
      if (i) line.append(", ");
      const a = document.createElement("a");
      a.href = partner.pageUrl;
      a.rel = "noopener";
      a.textContent = `${partner.name} ↗`;
      line.append(a);
    });
    line.append(".");
  }

  formStatus(text) {
    document.querySelector("#profile-status").textContent = text;
  }

  setStatus(text) {
    document.querySelector("#hero-status").textContent = text;
  }

  /** The page's own "Forget me" button: the same confirmation as the agent's action. */
  async forgetMe() {
    const preview = Store.clearPreview();
    if (!preview.has_profile && !preview.plan_items) {
      this.formStatus("There is nothing saved to delete.");
      return;
    }
    const confirmed = await confirmDialog({ ...FORGET_DIALOG, details: App.clearDetails() });
    if (!confirmed) {
      this.formStatus("Nothing was deleted.");
      return;
    }
    Store.clearAll();
    this.formStatus("Deleted. This browser no longer keeps your profile or study plan.");
  }
}

export class App {
  /** @type {Page} */
  static page = null;
  static store = Store;
  static partners = Partners;

  /** What "Forget me" deletes, for its dialog. */
  static clearDetails() {
    const profile = Store.profile();
    const preview = Store.clearPreview();
    return {
      "Learning profile": profile
        ? [CHOICES.code_language[profile.code_language], CHOICES.os[profile.os], CHOICES.experience[profile.experience]].join(" · ")
        : "None saved",
      "Your name": profile?.display_name || "None saved",
      "Study plan": `${preview.plan_items} saved link${preview.plan_items === 1 ? "" : "s"}`,
    };
  }
}

await Partners.load(SITE_BASE);
App.page = new Page();
App.page.start();
