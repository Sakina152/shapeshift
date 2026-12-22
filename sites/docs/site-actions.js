// Registers Shapeshift Docs' operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module"; the names listed in
// "actions.agentTools" become model tools called website_<name>.
//
// The definitions come from the shapeshift.js library (js/lib/shapeshift/actions.js),
// which wraps the same methods the page's own buttons use. Section and term enums are
// the page's actual ids. Refusals come back as {ok: false, reason, field} and change
// nothing. Import the page module by the same URL the page uses, so there is one page
// state.
import { Docs } from "./js/docs.js";
import { siteActions } from "./js/lib/shapeshift/actions.js";
import { PAGE_DESCRIBE } from "./js/guide-config.js";

/** The action definitions, in the order the model sees them. */
export function definitions() {
  return siteActions(Docs.shaper, { describe: PAGE_DESCRIBE });
}

/**
 * Register every site action with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  for (const def of definitions()) actions.register(def);
}
