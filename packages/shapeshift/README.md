# shapeshift.js

A small library that lets any documentation page reshape itself for one reader. Agents
(the site's own, a reader's agent through a shaped link, or the browser's agent through
WebMCP) move sections first, collapse what the reader can skip, switch code samples to
their language, explain missing terms, add a plain-words version and draw a reading
path. Every change is tagged on the page and has its own Undo.

- Plain ES modules, no dependencies, no build step. Works in any modern browser.
- One set of rules for the page's buttons and every agent: ids are checked against the
  page, a refusal is `{ok: false, reason, field}` and changes nothing, and model text is
  inserted with `textContent`, never as HTML.
- Made for the [agentify-website](../../vendor/agentify-website/) runtime's site
  actions, but the methods work without any agent.

Shapeshift Docs (`sites/docs/`) is its first user; `example/` is a second, invented docs
site (a CLI called pebblesort) that proves it works on plain markup.

## Files

| File | What it is |
| --- | --- |
| `src/shapeshift.js` | `createShapeshift()`: reads and reshapes the page; re-exports everything below |
| `src/actions.js` | `siteActions()`, `bridgeActions()`: action definitions for agents |
| `src/shape-link.js` | `buildShapedLink()`, `parseShape()`: links that open the page already shaped |
| `src/read.js` | Pure readers (`outlineOf`, `sectionTextOf`) for any `Document`, page or parsed copy |
| `src/webmcp.js` | `registerWebMcp()`: offers the reversible actions to the browser's agent |
| `shapeshift.css` | Optional default look for the adaptive states, themeable with `--ss-*` variables |
| `example/` | The pebblesort example site and its in-page test |

## Quick start

1. Markup: sections with an id and optional tags; code samples grouped; glossary words marked.

```html
<section class="doc-section" id="install" data-level="intro" data-goals="start" data-topics="install" data-minutes="2">
  <header class="section-head"><h2>Install</h2></header>
  <div class="section-body">
    <p>Start with a <span class="term" data-term="dry-run">dry run</span>.</p>
    <div class="code-group" data-code="install">
      <pre data-lang="bash" data-label="macOS / Linux"><code>…</code></pre>
      <pre data-lang="powershell" data-label="Windows"><code>…</code></pre>
    </div>
  </div>
</section>
```

2. `site-actions.js` (the module your `agent-manifest.json` names in `actions.module`):

```js
import { createShapeshift, siteActions } from "./lib/shapeshift/shapeshift.js";
export const ss = createShapeshift({
  terms: { "dry-run": { term: "Dry run", short: "A practice run that changes nothing." } },
  languages: { js: "JavaScript", python: "Python" }, shells: { bash: "macOS / Linux", powershell: "Windows" },
});
ss.applyShapeFromUrl();                                   // honour a shaped link on load
export const registerActions = (actions) => siteActions(ss).forEach((d) => actions.register(d));
```

3. In the network (`.hocon`), give the agents the tools they need, for example:

```hocon
"tools": ["website_get_page_state", "website_get_reader_signals", "website_get_section_text",
          "website_apply_shape", "website_undo_change", "website_reset_page", "website_make_shaped_link"]
```

Optional: link `shapeshift.css`, and add the shape bar and path elements (see `DEFAULT_UI`
in `src/shapeshift.js`: `data-shapeshift="bar"`, `"count"`, `"list"`, `"undo-all"`,
`"path"`, `"path-title"`, `"path-list"`, `"term-tip"`), and buttons with
`data-pref="code|shell" data-value="<id>"`.

## Markup contract

| Part | Default selector | Notes |
| --- | --- | --- |
| Section | `.doc-section` | Needs an `id`. Optional `data-level` (e.g. intro, core, advanced), `data-goals` and `data-topics` (space-separated words), `data-minutes`. Sections must share one parent. |
| Head / title | `.section-head`, `.section-head h2` | Tags and the collapsed note go after the head. |
| Body | `.section-body` | Boxes go at its top; it is hidden while collapsed. |
| Code group | `.code-group[data-code]` | Its `pre[data-lang][data-label]` children become tabs; the reader's language or shell wins. |
| Glossary word | `.term[data-term]` | `data-term` is a key of `terms`. |

Change any selector with `createShapeshift({markup: {section: "article.doc", ...}})` (the
three collapse rules in `shapeshift.css` assume the defaults).

## `createShapeshift(options)`

| Option | Default | Meaning |
| --- | --- | --- |
| `root` | `document` | Where to look. |
| `markup` | see above | Selector overrides. |
| `terms` | `{}` | `{id: {term, short}}` glossary. Only these definitions ever appear in a "Before you start" box. |
| `languages`, `shells` | `{}` | `{id: "Label"}` or `{id: {label, hint}}`; the first is the default. Leave one empty to drop it from every schema. |
| `storageKey` | `"shapeshift.prefs.v1"` | Where the reader's code choices are kept; `null` to keep nothing. |
| `ui` | `DEFAULT_UI` | Selectors for the shape bar, path targets, term tip and preference buttons. |
| `feedback` | none | `{kinds: {id: label}, deliver(receipt)}` enables `send_feedback`; `deliver` may return fields to add to the receipt. |
| `pageUrl` | `location.href` | What shaped links point to. |
| `linkReason`, `linkSkipReason` | generic | Words shown on changes made by a shaped link. |
| `extraState()` | none | Extra fields for `get_page_state`, such as partner links. |
| `onLayout()`, `onRead(id)`, `onVisible(id)` | none | Hooks for a table of contents or a progress bar. |
| `readAfterMs` | `6000` | How long a section is mostly in view before it counts as read. |

The instance's methods are the actions' targets: `getPageState`, `getOutline`,
`getSectionText`, `getReaderSignals`, `setGoal`, `applyShape`, `moveSectionsFirst`,
`setCollapsed`, `setCodeLanguage`, `addPrereqBox`, `showSimplified`, `setReadingPath`,
`showOne`, `undoChange`, `resetPage`, `sendFeedback`, `setPreference`, `makeShapedLink`,
`applyShapeFromUrl`, plus `changes`, `prefs` and `signals`.

## Actions (`siteActions(ss, {describe})`)

Names, effects and enums come from the page: section and term enums are its real ids.
`describe` rewords any action's description.

| Action | Effect | What it does |
| --- | --- | --- |
| `get_page_state` | read | Sections in visible order with tags and state, preferences, active changes, reading path, glossary ids |
| `get_reader_signals` | read | Goal typed, time on page, sections read or glanced over, copied code, tabs chosen, terms looked up. No personal data |
| `get_section_text` | read | The maintainers' plain text of one section (one code variant, no added boxes) |
| `make_shaped_link` | read | A URL that opens the page shaped for a reader; changes nothing now |
| `apply_shape` | write | Language, sections first, skips, terms box and path in one call. All checked first: a refusal changes nothing. Each part gets its own Undo |
| `move_sections_first` | write | Put sections on top in order, with a reason tag |
| `set_sections_collapsed` | write | Collapse (title, reason and Show button stay) or expand; never every section |
| `set_code_language` | write | Every code group with a choice switches (only when `languages` or `shells` is set) |
| `add_prereq_box` | write | "Before you start" box with glossary definitions (only when `terms` is set) |
| `show_simplified_section` | write | Plain-words paragraphs above a section, labelled as written by the reader's AI |
| `set_reading_path` | write | 2 to 8 sections with a short why each, and total reading time |
| `undo_change` | write | Undo one change by id |
| `reset_page` | write | Undo everything: the page as the maintainers wrote it |
| `send_feedback` | irreversible | The reader's feedback about a section, via your `deliver` (only when `feedback` is set) |

`bridgeActions({pageUrl, linkUrl, sectionIds, terms, languages, shells, trustedHtml,
partnerPages, callerOrigins, describe})` returns `get_page_state` (outline only),
`get_section_text` and `make_shaped_link` for other sites' agents, run in the action
bridge with no page: each read fetches `pageUrl` and parses it with `DOMParser`. Pass
the runtime's `trustedHtml` so parsing works under Trusted Types; the library does not
import runtime paths.

## Shaped links

```text
<page>?shape=1&lang=<language>&shell=<shell>&first=<id,id>&skip=<id,id>&terms=<term,term>&title=<text>&note=<text>
```

Every part but `shape=1` is optional. `applyShapeFromUrl()` applies it as one
`apply_shape` (with `first` also as the reading path when it names two or more
sections), with no AI call, then removes the query from the address bar. Unknown ids are
dropped; text is cleaned and cut to 60 (title) or 120 (note) characters.

## WebMCP

```js
import { registerWebMcp, webMcpContext } from "./lib/shapeshift/shapeshift.js";
const context = webMcpContext();             // document.modelContext or navigator.modelContext
if (context) registerWebMcp(context, siteActions(ss));
```

Irreversible actions are left out: they need the page's own confirmation dialog.

## Example and test

```shell
node vendor/agentify-website/scripts/serve_site.mjs packages/shapeshift --port 8096
# open http://127.0.0.1:8096/example/ and press "Open a sample shaped link", or:
npm run test:example
```

## In this repository

`sites/docs/` cannot reach this folder once deployed, so `scripts/sync-lib.mjs` copies
`src/*.js` to `sites/docs/js/lib/shapeshift/` (committed, each file headed "GENERATED").
`npm run build` runs it; `node scripts/build-all.mjs local --check` fails when the copy
is stale. Edit the files here, never the copy.

## License

Apache License 2.0, like the agentify-website skill and runtime this repository builds
on (`vendor/agentify-website/LICENSE`).
