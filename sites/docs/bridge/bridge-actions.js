// The reads Shapeshift Docs shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's agent
// calls this site's network, the bridge loads this module in a hidden frame on this
// site's origin, which has no page: so every read fetches the guide's HTML and parses it.
//
// All three reads return only public guide content, so they are shared with every site.
// Nothing here can see a reader's page, signals or changes, and nothing changes anything.
import { trustedHtml } from "../runtime/trusted-types.js";
import { outlineOf, sectionTextOf } from "../js/guide-text.js";
import { buildShapedLink } from "../js/shape-link.js";
import { makeShapedLinkAction, sectionTextAction } from "../js/shared-actions.js";
import { TERMS } from "../js/terms.js";

class BridgeActions {
  /** Every site on the web: these reads return only what the public guide shows. */
  static EVERY_SITE = ["*"];

  /** The guide's page and its network file, next to this folder. */
  static PAGE = new URL("../index.html", import.meta.url).href;
  static SITE = new URL("../", import.meta.url).href;
  static NETWORK = new URL("../shapeshift_docs.network.json", import.meta.url).href;

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    const share = (def) => actions.register({ ...def, availability: "bridge", callerOrigins: BridgeActions.EVERY_SITE });
    share(BridgeActions.pageStateAction());
    share(sectionTextAction(BridgeActions.sectionText));
    share(makeShapedLinkAction((shape) => buildShapedLink(BridgeActions.SITE, shape)));
  }

  /** The guide's outline, for agents on other sites. Same name as the page's own read. */
  static pageStateAction() {
    return {
      name: "get_page_state",
      description: "Read the guide's outline: every section with its id, title, level (intro, core, advanced), goals, topics and minutes; the glossary term ids; the guide's page link; and partnerPages, the name and page link of each partner site. You are running for another site, so there is no reader page to reshape here: to shape the guide for a reader, use website_make_shaped_link.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.pageState,
    };
  }

  static async pageState() {
    const page = await BridgeActions.readPage(BridgeActions.PAGE);
    return {
      guidePage: BridgeActions.SITE,
      sections: outlineOf(page),
      glossaryTerms: Object.keys(TERMS),
      partnerPages: await BridgeActions.partnerPages(),
      note: "Read-only copy of the public guide. No reader page here: use website_make_shaped_link to give the reader a shaped link.",
    };
  }

  static async sectionText(sectionId) {
    const page = await BridgeActions.readPage(BridgeActions.PAGE);
    return sectionTextOf(page, sectionId);
  }

  /** Partner names and page links, from this site's own network file. */
  static async partnerPages() {
    try {
      const network = await (await fetch(BridgeActions.NETWORK)).json();
      return Object.entries(network.link_labels || {}).map(([url, name]) => ({ name, url: url.slice(0, url.lastIndexOf("/") + 1) }));
    } catch {
      return [];
    }
  }

  /**
   * Fetch one of the site's pages and parse it, as the skill's template does.
   *
   * :param url: The page's address.
   * :return: A promise of the parsed document.
   * :raises Error: When there is no DOMParser, or the page cannot be read.
   */
  static async readPage(url) {
    if (typeof DOMParser === "undefined") {
      throw new Error("Reading the guide needs a browser.");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The guide's page answered ${response.status}.`);
    }
    const page = new DOMParser().parseFromString(trustedHtml(await response.text()), "text/html");
    const base = page.createElement("base");
    base.href = url;
    page.head.prepend(base);
    return page;
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
