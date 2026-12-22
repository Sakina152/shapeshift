// GENERATED copy of packages/shapeshift/src/webmcp.js by scripts/sync-lib.mjs. Do not edit:
// edit the package, then run `npm run build` (or node scripts/sync-lib.mjs).
// Offer a page's site actions to the browser's own agent through WebMCP, when the
// browser has it (document.modelContext; navigator.modelContext in older builds).
// Same definitions, same refusals, same Undo as the site's own agents. Irreversible
// actions are left out: they need the page's own confirmation dialog.

/**
 * The browser's WebMCP model context, or null when it has none.
 */
export function webMcpContext() {
  const context = globalThis.document?.modelContext ?? globalThis.navigator?.modelContext;
  return context && typeof context.registerTool === "function" ? context : null;
}

/**
 * Register the reversible actions as WebMCP tools.
 *
 * :param context: A WebMCP model context with registerTool(tool).
 * :param definitions: Site-action definitions, such as siteActions(ss).
 * :return: The names registered.
 */
export function registerWebMcp(context, definitions) {
  const names = [];
  for (const def of definitions) {
    if (def.effect === "irreversible") continue;
    context.registerTool({
      name: def.name,
      description: def.description,
      inputSchema: def.inputSchema,
      annotations: { readOnlyHint: def.effect === "read" },
      async execute(args) {
        let result;
        try {
          result = await def.execute(args ?? {});
        } catch (error) {
          result = { ok: false, reason: String(error?.message ?? error).slice(0, 200) };
        }
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      },
    });
    names.push(def.name);
  }
  return names;
}
