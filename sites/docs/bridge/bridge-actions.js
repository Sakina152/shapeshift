// The reads Shapeshift Docs shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's agent
// calls this site's network, the bridge loads this module in a hidden frame on this
// site's origin, which has no page: so every read fetches the guide's HTML and parses it
// (the shapeshift.js library's bridgeActions does this).
//
// All three reads return only public guide content, so they are shared with every site.
// Nothing here can see a reader's page, signals or changes, and nothing changes anything.
import { trustedHtml } from "../runtime/trusted-types.js";
import { bridgeActions } from "../js/lib/shapeshift/actions.js";
import { BRIDGE_DESCRIBE, LANGUAGES, SECTION_IDS, SHELLS, TERMS } from "../js/guide-config.js";

/** The guide's page and its network file, next to this folder. */
const PAGE = new URL("../index.html", import.meta.url).href;
const SITE = new URL("../", import.meta.url).href;
const NETWORK = new URL("../shapeshift_docs.network.json", import.meta.url).href;

/** Partner names and page links, from this site's own network file. */
async function partnerPages() {
  try {
    const network = await (await fetch(NETWORK)).json();
    return Object.entries(network.link_labels || {}).map(([url, name]) => ({ name, url: url.slice(0, url.lastIndexOf("/") + 1) }));
  } catch {
    return [];
  }
}

/**
 * Register the shared reads, for every site on the web.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  const defs = bridgeActions({
    pageUrl: PAGE,
    linkUrl: SITE,
    sectionIds: SECTION_IDS,
    terms: TERMS,
    languages: LANGUAGES,
    shells: SHELLS,
    trustedHtml,
    partnerPages,
    callerOrigins: ["*"],
    describe: BRIDGE_DESCRIBE,
  });
  for (const def of defs) actions.register(def);
}
