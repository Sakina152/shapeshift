// The example site's whole integration with shapeshift.js.
import { createShapeshift, siteActions, registerWebMcp, webMcpContext } from "../src/shapeshift.js";

export const TERMS = {
  "dry-run": { term: "Dry run", short: "A practice run that shows what would happen and changes nothing." },
  glob: { term: "Glob", short: "A file-name pattern: * matches any text, so *.pdf matches every PDF." },
  journal: { term: "Journal", short: "A list of every move pebblesort made, kept so a run can be undone." },
};

export const inbox = []; // where reader feedback goes in this example

export const ss = createShapeshift({
  terms: TERMS,
  languages: { toml: "TOML", yaml: "YAML" },
  shells: { bash: "macOS / Linux", powershell: "Windows" },
  storageKey: "pebblesort.prefs",
  feedback: {
    kinds: { confusing: "It's confusing", wrong: "It's wrong" },
    deliver: (receipt) => {
      inbox.push(receipt);
      return { delivery: "kept in this page's memory" };
    },
  },
});

/** What a site's site-actions.js would export as registerActions. */
export const definitions = () => siteActions(ss);
export const registerActions = (actions) => definitions().forEach((d) => actions.register(d));

// A shaped link (from any agent) reshapes the page as it opens.
const applied = ss.applyShapeFromUrl();
if (applied) document.title = `(${applied} changes) ${document.title}`;

// The browser's own agent, where the browser offers WebMCP.
const context = webMcpContext();
if (context) registerWebMcp(context, definitions());

export const SAMPLE = {
  code_language: "yaml",
  shell: "powershell",
  read_first: ["rules", "first-sort"],
  skip: ["install"],
  missing_terms: ["glob"],
  path_title: "Sort with your own rules",
  note: "you already have pebblesort",
};

document.querySelector("#try-link")?.addEventListener("click", () => {
  const link = ss.makeShapedLink(SAMPLE);
  if (link.ok) location.href = link.url;
});
