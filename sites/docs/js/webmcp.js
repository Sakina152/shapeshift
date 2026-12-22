// Offers the guide's site actions to the reader's browser agent through WebMCP, when the
// browser has it (document.modelContext; navigator.modelContext in older builds).
// This is an extra door to the same actions the site's own agents use: same definitions,
// same refusals, same Undo. The irreversible action (send_feedback) is not offered here,
// because it needs this page's own confirmation dialog.
// Browsers without WebMCP skip this module entirely; nothing else depends on it.
import { definitions } from "../site-actions.js";
import { registerWebMcp as registerTools, webMcpContext } from "./lib/shapeshift/webmcp.js";

/**
 * Register the reversible site actions as WebMCP tools.
 *
 * :param context: A WebMCP model context with registerTool(tool).
 * :returns: The names registered.
 */
export function registerWebMcp(context) {
  return registerTools(context, definitions());
}

const context = webMcpContext();
if (context) {
  try {
    const names = registerWebMcp(context);
    document.documentElement.dataset.webmcp = String(names.length);
    const status = document.getElementById("webmcp-status");
    if (status) status.textContent = `This browser offers WebMCP: ${names.length} of the guide's actions are available to its agent now.`;
  } catch (error) {
    console.warn("WebMCP registration skipped:", error);
  }
}
