// A plain confirmation dialog, used by the page's "Forget me" button and by site.js
// before an irreversible action. All text goes in with textContent.

/**
 * Show a modal dialog and wait for the reader's answer.
 *
 * :param content: {title, sentence, confirm, decline, details: {label: value}, exact}
 * :return: A promise of true when the reader confirms.
 */
export function confirmDialog(content) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "review-dialog";
    dialog.setAttribute("aria-labelledby", "review-dialog-title");
    const heading = document.createElement("h2");
    heading.id = "review-dialog-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const entries = Object.entries(content.details || {});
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
    }
    if (content.exact) {
      const exact = document.createElement("details");
      const label = document.createElement("summary");
      label.textContent = "Technical details";
      const text = document.createElement("pre");
      text.textContent = content.exact;
      exact.append(label, text);
      dialog.append(exact);
    }
    const buttons = document.createElement("div");
    buttons.className = "review-buttons";
    const confirm = document.createElement("button");
    confirm.className = "btn btn-danger";
    confirm.textContent = content.confirm;
    confirm.addEventListener("click", () => dialog.close("confirm"));
    const decline = document.createElement("button");
    decline.className = "btn btn-quiet";
    decline.textContent = content.decline;
    decline.addEventListener("click", () => dialog.close("decline"));
    buttons.append(confirm, decline);
    dialog.append(buttons);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
