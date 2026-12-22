// What the guide is made of, for the shapeshift.js library (js/lib/shapeshift/): the
// page (js/docs.js) and the action bridge (bridge/bridge-actions.js) share this file.
// No side effects: the bridge runs in a hidden frame with no page.

export { TERMS } from "./terms.js";

/** The guide's section ids, in the maintainers' order (the bridge needs them up front). */
export const SECTION_IDS = [
  "overview", "how-it-works", "quickstart", "network", "manifest", "site-actions",
  "models-keys", "partners", "private-context", "safety", "runtime", "publishing",
  "testing", "extensions",
];

/** Code sample languages and shells: id -> label shown to the reader, hint for the model. */
export const LANGUAGES = {
  js: { label: "JavaScript", hint: "JavaScript/Node" },
  python: { label: "Python", hint: "Python" },
};
export const SHELLS = {
  bash: { label: "macOS / Linux", hint: "macOS/Linux" },
  powershell: { label: "Windows", hint: "Windows" },
};

export const FEEDBACK_KINDS = {
  confusing: "It's confusing",
  outdated: "It's outdated",
  missing_example: "It needs an example",
  error: "It has an error",
};

/** The guide's wording for the two page-state reads, which also list partner sites. */
export const PAGE_DESCRIBE = {
  get_page_state: "Read the guide's current shape: every section in visible order with its id, title, level (intro, core, advanced), goals, topics, minutes, whether it is collapsed or read, its code languages; the reader's code preferences; the active changes with their ids; the reading path; the glossary term ids; and partnerPages, the name and page link of each partner site. Call it first in every turn that reshapes the page.",
};
export const BRIDGE_DESCRIBE = {
  get_page_state: "Read the guide's outline: every section with its id, title, level (intro, core, advanced), goals, topics and minutes; the glossary term ids; the guide's page link; and partnerPages, the name and page link of each partner site. You are running for another site, so there is no reader page to reshape here: to shape the guide for a reader, use website_make_shaped_link.",
};
