// The actions the Concepts Desk shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's agent
// asks the librarian, the bridge loads it in a hidden frame on this site's origin.
//
// It shares the page's own three reads, with the same names and input, so the network's
// instructions fit both. They return only the public glossary that the page itself
// shows, so every site may use them: callerOrigins is "*". There are no writes.
import { SiteActions } from "../site-actions.js";

class BridgeActions {
  /** Every site on the web: these reads return only public glossary cards. */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads with the bridge's registry.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of SiteActions.definitions()) {
      actions.register({
        ...definition,
        effect: "read",
        availability: "bridge",
        callerOrigins: BridgeActions.EVERY_SITE,
      });
    }
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
