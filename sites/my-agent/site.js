// Mounts the reader's own study agent in the page and connects the quick question to it.
// Based on the agentify-website skill's templates/site.js.
import { App, FORGET_DIALOG } from "./js/app.js";
import { confirmDialog } from "./js/dialog.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before the one irreversible action, it shows the same
 * dialog as the page's own "Forget me" button.
 */
export class AssistantMount {
  /** The first chat message once the reader has a key. */
  static GREETING = "Hi! I'm your study agent. Ask me anything about building open agentic websites: I'll check your learning profile, ask the Shapeshift Docs guide for you (you approve that on a card first), and bring back an answer plus a link that opens the guide shaped for you. Say \"save it\" and I'll add the link to your study plan.";

  /** The confirmation dialog's words for each irreversible action. */
  static DIALOGS = {
    clear_my_profile: FORGET_DIALOG,
  };

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Your agent needs your AI provider key. Add it in AI model settings below; it stays in this browser."
        : "Your agent is ready.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      AssistantMount.mirrorReplies();
      return booted.engine;
    } catch (error) {
      // The notebook must keep working without the agent.
      status.textContent = "Your agent could not load. Your profile and study plan still work.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Tell whether the chat needs the reader's key before it can answer, as the runtime's
   * "API key required" badge does.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /** Replace the runtime's general first chat message with GREETING. */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  // ---------------------------------------------------------------- quick question

  /**
   * Send the hero's question into the chat. Without a key, point to the settings.
   *
   * :param question: The question, in the reader's words.
   */
  static ask(question) {
    const engine = AssistantMount.engine;
    if (!engine) {
      App.page.setStatus("Your agent is still loading. Try again in a moment.");
      return;
    }
    if (AssistantMount.needsKey(engine)) {
      App.page.setStatus("First add your AI provider key in AI model settings (it stays in this browser), then ask again.");
      document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelector("#agent-app details")?.setAttribute("open", "");
      return;
    }
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) {
      App.page.setStatus("The chat is not ready yet. Try again in a moment.");
      return;
    }
    input.value = question;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    App.page.setStatus("Asking… your agent checks your profile first, then asks the guide once you agree on the card.");
    document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** Show the agent's latest reply under the quick question too. */
  static mirrorReplies() {
    const msgs = document.querySelector("#ns-msgs");
    if (!msgs) return;
    let timer = null;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const replies = msgs.querySelectorAll(".ns-msg.bot");
        const last = replies[replies.length - 1];
        const text = last?.textContent.trim();
        if (text && text !== AssistantMount.GREETING) {
          App.page.setStatus(text.length > 240 ? `${text.slice(0, 239)}…` : text);
        }
      }, 700);
    });
    observer.observe(msgs, { childList: true, subtree: true, characterData: true });
  }

  // ---------------------------------------------------------------- confirmation and consent

  /**
   * Ask the reader to confirm actions before they run. This page's actions listed in
   * DIALOGS get this page's dialog; anything else gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation.
   * :return: True when the reader confirms.
   */
  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    const ownDialog = (item) => item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action);
    if (items.length > 1 && items.some(ownDialog)) {
      throw new Error("Nothing ran. Deleting the profile needs its own confirmation, so ask the agent to do that on its own.");
    }
    let confirmed;
    if (items.length === 1 && ownDialog(items[0])) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await confirmDialog(content);
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * What the dialog says for one action. Plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation.
   * :return: Title, sentence, buttons, details, exact call and any refusal.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * The readable details of an irreversible action, checked with the page's own rules.
   *
   * :param action: The action name.
   * :return: Details by label, {refusal: reason}, or {}.
   */
  static reviewDetails(action) {
    if (action === "clear_my_profile") {
      // Always ask, even when nothing is saved: the details then say "None saved".
      return App.clearDetails();
    }
    return {};
  }

  /**
   * Ask the reader, with the runtime's consent card, whether to contact a partner site.
   *
   * :param info: What the card shows.
   * :return: "allow", "always" or "decline".
   */
  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    App.page.setStatus("Your agent wants to ask a partner site. Check the request on the card in the chat and allow or decline it.");
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser.
if (typeof window !== "undefined") {
  // Take over the quick question right away, so a click during boot gets a clear message.
  document.addEventListener("mystudy:ask", (event) => {
    event.preventDefault();
    AssistantMount.ask(event.detail.question);
  });
  await AssistantMount.start();
  // The runtime's chat box has only a placeholder; give it a name screen readers announce.
  document.querySelector("#ns-input")?.setAttribute("aria-label", "Message to the agents");
}
