// Mounts the Shapeshift agents inside the guide page and connects the goal bar to them.
// Based on the agentify-website skill's templates/site.js.
import { Docs } from "./js/docs.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the reader.
 */
export class AssistantMount {
  /** The first chat message once the reader has a key. */
  static GREETING = "Tell me what you know and what you want, and I'll reshape this guide for you: move what you need first, set code to your language, and build your reading path. Every change has an Undo. I can also explain a section in plain words, ask the Concepts Desk about a term, or send feedback to the maintainers.";

  /** The confirmation dialog's words for each irreversible action. */
  static DIALOGS = {
    send_feedback: {
      title: "Send this feedback to the maintainers?",
      sentence: "Your message about this section will be sent to the guide's maintainers. In this demo, it is kept in this browser's maintainers' inbox.",
      confirm: "Send feedback",
      decline: "Don't send",
    },
  };

  static FEEDBACK_KINDS = {
    confusing: "It's confusing",
    outdated: "It's outdated",
    missing_example: "It needs an example",
    error: "It has an error",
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
        ? "The agents need your AI provider key. Add it in AI model settings below; it stays in your browser."
        : "Agents connected. Tell the page your goal at the top, or chat here.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      AssistantMount.mirrorReplies();
      return booted.engine;
    } catch (error) {
      // The guide must keep working without the agents.
      status.textContent = "The agents could not load. You can still read the whole guide.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Tell whether the chat needs the reader's key before it can answer, as the runtime's
   * "API key required" badge does.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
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

  // ---------------------------------------------------------------- goal bar

  /**
   * Send the reader's goal from the bar at the top of the page into the chat, so the
   * agents reshape the page. Without a key, point the reader to the settings instead.
   *
   * :param goal: The reader's own words.
   */
  static sendGoal(goal) {
    const engine = AssistantMount.engine;
    if (!engine) {
      Docs.page.setStatus("The agents are still loading. Try again in a moment.");
      return;
    }
    if (AssistantMount.needsKey(engine)) {
      Docs.page.setStatus("First add your AI provider key in AI settings (it stays in your browser), then press Shape this page again.");
      document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelector("#agent-app details")?.setAttribute("open", "");
      return;
    }
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) {
      Docs.page.setStatus("The chat is not ready yet. Try again in a moment.");
      return;
    }
    // Remember the changes already made, so a late provider error can still report the new ones.
    AssistantMount.changesBeforeGoal = new Set(Docs.shaper.changes.map((c) => c.id));
    input.value = AssistantMount.goalMessage(goal);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    Docs.page.setStatus("Shaping the page for you… changes appear below as the agents work.");
  }

  /**
   * The goal box's message: the reader's goal, plus a compact copy of the page's section
   * list and their reading so far, so the guide can reshape in one model call instead of
   * reading the page first (free models take 10-20 s a call; a turn gets 90 s).
   * It holds only what the page already shows and the reading signals the agents may read.
   *
   * :param goal: The reader's words.
   * :return: The chat message.
   */
  static goalMessage(goal) {
    const sections = Docs.page.getOutline()
      .map((s) => `${s.id} (${s.level}, ${s.minutes}m${s.read ? ", read" : ""}${s.collapsed ? ", collapsed" : ""})`)
      .join(", ");
    const sig = Docs.page.getReaderSignals();
    const reading = [
      sig.sectionsRead.length && `read ${sig.sectionsRead.join(", ")}`,
      sig.copiedCode.length && `copied ${[...new Set(sig.copiedCode.map((c) => c.language ?? c))].join(", ")} code`,
      sig.codeTabsChosen.length && `chose ${[...new Set(sig.codeTabsChosen.map((c) => c.language ?? c))].join(", ")} tabs`,
      sig.termsLookedUp.length && `looked up ${sig.termsLookedUp.join(", ")}`,
    ].filter(Boolean).join("; ") || "nothing yet";
    // The chat box is a one-line input, which drops line breaks: keep the parts apart with spaces.
    const said = /[.!?]$/.test(goal.trim()) ? goal.trim() : `${goal.trim()}.`;
    return `About me and my goal: ${said} Please reshape the guide for me. `
      + `From the page: sections in order: ${sections}. My reading so far: ${reading}.`;
  }

  /**
   * The goal bar's status for a chat reply. When the provider failed after the page was
   * already reshaped (a rate limit on the closing summary, say), lead with what changed,
   * so the reader does not think nothing happened or retry for no reason.
   *
   * :param text: The latest reply.
   * :return: The status line.
   */
  static statusFor(text) {
    const before = AssistantMount.changesBeforeGoal;
    const made = before ? Docs.shaper.changes.filter((c) => !before.has(c.id)).length : 0;
    if (text.startsWith("⚠") && made) {
      const why = text.replace(/^⚠️?\s*/, "").split(/ It said:/)[0];
      return `Your page was reshaped: ${made} change${made === 1 ? "" : "s"}, each with an Undo. `
        + `The agents stopped before their summary, so no need to retry. (${why.slice(0, 160)})`;
    }
    return text.length > 320 ? `${text.slice(0, 319)}…` : text;
  }

  /**
   * Show the agents' latest chat reply under the goal bar too, so a reader at the top of
   * the page sees what changed without scrolling to the chat.
   */
  static mirrorReplies() {
    const msgs = document.querySelector("#ns-msgs");
    if (!msgs) return;
    let timer = null;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      // Wait until streaming settles before copying the text.
      timer = setTimeout(() => {
        const replies = msgs.querySelectorAll(".ns-msg.bot");
        const last = replies[replies.length - 1];
        const text = last?.textContent.trim();
        if (text && text !== AssistantMount.GREETING) {
          Docs.page.setStatus(AssistantMount.statusFor(text));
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
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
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
    Docs.page.setStatus("The agents want to ask a partner site. Check the request in the chat below and allow or decline it.");
    document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "end" });
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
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
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * The readable details of an irreversible action, checked with the page's own rules.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, {refusal: reason}, or {}.
   */
  static reviewDetails(action, args) {
    if (action === "send_feedback") {
      const section = Docs.page.section(args.section_id);
      if (!section) {
        return { refusal: `There is no section "${args.section_id}" to send feedback about.` };
      }
      const message = String(args.message || "").trim();
      if (message.length < 5) {
        return { refusal: "The feedback message is too short to send." };
      }
      return {
        "Section": section.querySelector(".section-head h2").textContent.trim(),
        "Problem": AssistantMount.FEEDBACK_KINDS[args.kind] || args.kind,
        "Your message": message,
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  // Take over the goal bar right away, so a click during boot gets a clear message.
  document.addEventListener("shapeshift:goal", (event) => {
    event.preventDefault();
    AssistantMount.sendGoal(event.detail.goal);
  });
  await AssistantMount.start();
  // The runtime's chat box has only a placeholder; give it a name screen readers announce.
  document.querySelector("#ns-input")?.setAttribute("aria-label", "Message to the agents");
}
