// Plain-language definitions of the guide's key terms.
// Used for hover tips, and later by the page shaper's "Before you start" boxes.
// Keep each definition to one or two short sentences a newcomer can follow.

export const TERMS = {
  "agentic-website": {
    term: "Open agentic website",
    short: "A normal website that also publishes its own AI agents as a public file, so people and other agents can use its services.",
  },
  "agent-network": {
    term: "Agent network",
    short: "A named group of AI agents described in a JSON file: what each agent does, its instructions, and which tools it may call.",
  },
  "front-agent": {
    term: "Front agent",
    short: "The network's entry point. Requests go to it first, and it decides which other agents or tools to use.",
  },
  manifest: {
    term: "Manifest (agent-manifest.json)",
    short: "A site's public index of its agent networks: their names, front agents and where each network file is.",
  },
  hocon: {
    term: "HOCON",
    short: "A human-friendly superset of JSON used to write agent networks. Sites publish a plain JSON copy for browsers.",
  },
  runtime: {
    term: "Runtime",
    short: "The JavaScript that loads an agent network in the browser, checks it, and runs the agents with the visitor's chosen model.",
  },
  "site-action": {
    term: "Site action",
    short: "One of the page's own functions, registered so agents can call it as a tool, with a schema and an effect: read, write or irreversible.",
  },
  byok: {
    term: "BYOK (bring your own key)",
    short: "The visitor enters their own AI provider key. It stays in their browser and goes only to that provider.",
  },
  "llm-router": {
    term: "LLM router",
    short: "The service that model requests are sent to, such as OpenRouter, Otari or Google AI Studio.",
  },
  "consent-card": {
    term: "Consent card",
    short: "A prompt that names another site and what will be asked, and waits for the visitor's yes before anything is sent.",
  },
  cors: {
    term: "CORS",
    short: "A browser rule: a page may read files from another site only if that site allows it with an Access-Control-Allow-Origin header.",
  },
  origin: {
    term: "Origin",
    short: "The scheme plus host plus port of a URL, like https://example.com. Browsers keep different origins apart for security.",
  },
  "sly-data": {
    term: "Private context (sly_data)",
    short: "Data carried beside a conversation, not in it, such as a session id. It never crosses to another site unless a field is named.",
  },
  mcp: {
    term: "MCP",
    short: "Model Context Protocol: a standard way for AI agents to discover and call tools and data on a server.",
  },
  webmcp: {
    term: "WebMCP",
    short: "A browser feature that lets a web page offer its tools directly to the browser's own AI assistant.",
  },
  peer: {
    term: "Partner (peer) site",
    short: "Another agentic website whose agents your site loads, with the visitor's consent, and runs in the visitor's browser.",
  },
  grounded: {
    term: "Grounded",
    short: "Answering from real data or real tool results instead of the model's memory or guesses.",
  },
};
