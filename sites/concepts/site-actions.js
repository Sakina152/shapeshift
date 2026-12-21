// Registers the Concepts Desk's site actions with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Each name in
// "actions.agentTools" becomes a model tool called website_<name>.
//
// All three actions are reads over the public glossary: they change nothing on the page.
// They wrap the same Glossary rules as the page's search box. bridge/bridge-actions.js
// shares the same three definitions with other agent sites, so this module imports no
// page code: the bridge frame has no page.
import { Glossary } from "./js/glossary.js";

/**
 * The three glossary reads, as action definitions.
 */
export class SiteActions {
  /** Every definition, in the order the manifest lists them. */
  static definitions() {
    return [SiteActions.findConcepts(), SiteActions.getConcept(), SiteActions.explainDifference()];
  }

  static findConcepts() {
    return {
      name: "find_concepts",
      description: "Search the Concepts Desk glossary of open agentic web ideas (agent networks, manifests, BYOK, consent, MCP, CORS and similar). Returns up to 6 matches, best first, each with id, term and a plain explanation; an empty list means the glossary does not cover it. Changes nothing. Call it first for any question, then website_get_concept or website_explain_difference with the ids it returns.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            minLength: 1,
            maxLength: Glossary.MAX_QUERY,
            description: "A few key words from the question, such as \"MCP site action\" or \"who pays for the model\".",
          },
          category: {
            type: "string",
            enum: Glossary.categoryIds(),
            description: "Optional shelf to search: basics (web and AI basics), agents, publishing, inference (routers and keys), safety, protocols. Leave it out to search everything.",
          },
        },
      },
      execute: (args) => Glossary.find(args.query, args.category),
    };
  }

  static getConcept() {
    return {
      name: "get_concept",
      description: "Read one glossary card in full: term, plain explanation, everyday analogy, concrete example, related ids with their terms, and the spec section it comes from. Changes nothing. Use an id from website_find_concepts.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: {
            type: "string",
            enum: Glossary.ids(),
            description: "The concept id, from website_find_concepts or a related list.",
          },
        },
      },
      execute: (args) => Glossary.get(args.id),
    };
  }

  static explainDifference() {
    return {
      name: "explain_difference",
      description: "Compare two glossary concepts that people mix up, such as mcp and site-action. Returns both full cards and the curated comparison if one exists; if comparison is null, none is curated and you compare the two plain explanations yourself. Changes nothing. Use ids from website_find_concepts.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["a", "b"],
        properties: {
          a: {
            type: "string",
            enum: Glossary.ids(),
            description: "The first concept id.",
          },
          b: {
            type: "string",
            enum: Glossary.ids(),
            description: "The second concept id, different from the first.",
          },
        },
      },
      execute: (args) => Glossary.difference(args.a, args.b),
    };
  }

  /**
   * Register every action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of SiteActions.definitions()) {
      actions.register(definition);
    }
  }
}

export const definitions = SiteActions.definitions;
// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
