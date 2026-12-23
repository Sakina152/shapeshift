# Shapeshift Docs

**Docs that read you back.** A guide whose agents reshape the page for each reader, run in
the reader's browser on the reader's own AI key, and can be asked by the reader's own agent.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/) on the
[MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
(Profile 0.3). Three static sites on three origins, each a conforming agentic website:

| Site | Live | What it shows |
| --- | --- | --- |
| **Shapeshift Docs** | https://shapeshift-docs.pages.dev/ | A guide to building agentic websites that reshapes itself for you |
| **Concepts Desk** | https://concepts-desk.pages.dev/ | A glossary site whose librarian the guide asks, after your consent |
| **My Study Agent** | https://my-study-agent-9oe.pages.dev/ | A reader's *own* agent that asks the guide for her and keeps her study plan |

Add a key under **⚙ AI model settings** on any site (Google AI Studio, Groq, OpenRouter,
Otari and others). It stays in your browser and goes only to the provider you choose.

## The story

Docs are written for an average reader who doesn't exist. Riya knows Python, uses
Windows, is new to agents, and wants her site live today.

1. **She tells the guide.** On Shapeshift Docs she types her goal. The guide's agents
   reshape the page: Python and PowerShell samples, the three sections she needs first,
   the basics she knows folded away with the reason, a "before you start" box for the
   terms she lacks, and a reading path with minutes. Every change is listed with its own
   Undo.
2. **It asks a partner, with her consent.** She asks how MCP differs from a site action.
   A card shows exactly what will be sent to the Concepts Desk; she allows it; the
   Desk's agents run in *her* browser, on *her* key, and the answer comes back credited.
3. **Her own agent does it for her.** Next day she asks *her* agent on My Study Agent.
   It reads her private profile, asks Shapeshift Docs one short question (again after a
   card), and brings back an answer plus a **shaped link**: a URL that opens the guide
   already arranged for her, with no AI call at all. Her name never leaves the page; only
   her code language travels, as private context the model never reads.

## How it fits together

```mermaid
flowchart LR
  subgraph Browser["Riya's browser: every agent runs here, on her key"]
    MSA["My Study Agent<br/>study_buddy"]
    DG["Shapeshift Docs<br/>docs_guide"]
    PS["page_shaper"]
    RP["reader_profiler"]
    CD["Concepts Desk<br/>concepts_librarian"]
  end
  Page["The docs page<br/>(site actions)"]
  LLM[("Her AI provider<br/>(BYOK)")]

  MSA -- "consent card,<br/>sly_data: code_language only" --> DG
  DG --> PS
  DG --> RP
  DG -- "consent card" --> CD
  DG -- "apply_shape, undo, ..." --> Page
  PS --> Page
  MSA -.-> LLM
  DG -.-> LLM
  CD -.-> LLM
```

Each site publishes `agent-manifest.json` and a resolved `<network>.network.json`, and
runs them with the official agentify-website browser runtime, unchanged. When one site
calls another, the caller's browser loads the partner's network by its exact URL and
runs it locally; the partner shares only public read actions through its bridge frame,
so no site can touch another site's page.

## Spec features, and where they are

| Spec feature | Where |
| --- | --- |
| Multi-agent network with delegation | `sites/docs/shapeshift_docs.hocon.in`: `docs_guide` → `page_shaper`, `reader_profiler`, partner |
| Grounded site actions: read, undoable write, irreversible with confirmation | `sites/docs/site-actions.js` (14 actions); `send_feedback` and `clear_my_profile` ask first |
| Partner networks, both directions, with consent cards | docs → Concepts Desk; My Study Agent → docs |
| Shared bridge reads | `sites/*/bridge/bridge-actions.js` (`callerOrigins`, public data only) |
| Private context (`sly_data`), deny by default, named allow rule | `sites/my-agent/my_study_agent.hocon.in`: forwards `code_language` only |
| BYOK and a default router | every manifest: hosted Otari default; any provider in settings |
| CORS on public agent files; HTTPS | `sites/*/_headers.in` |
| Content-Security-Policy with Trusted Types | `sites/*/_headers.in` (HTML pages only; the sandbox worker keeps its own) |
| WebMCP (spec §7, future work) | `sites/docs/js/webmcp.js`: reversible actions offered to the browser's agent |
| Conformance | all three live sites PASS `conformance/check_site.mjs` |

## For other builders

- **`packages/shapeshift/`: `shapeshift.js`**, the reshaping logic as a small,
  dependency-free library any docs site can adopt: site-action definitions, the
  all-or-nothing `apply_shape`, per-change undo, shaped links, bridge reads and WebMCP.
  The docs site runs on it; `example/` is a second, invented docs site using it.
- **`scripts/`**: build, serve and check several linked agentic sites per environment,
  with partner origins rendered from one file (`config/environments.json`).
- **`tools/mock-llm.mjs`**: a stand-in AI provider that plays a script per agent, so the
  real runtime, networks, consent cards and page actions run end to end with no key.
- **`tools/shot.mjs`**: headless-Chrome screenshots with phone emulation, in-page test
  runs, and `--csp` to test a site's Content-Security-Policy locally.

## Run locally

Needs Node.js 22+ and Chrome. No npm packages.

```shell
npm run build    # render local origins and build every site's network files
npm run serve    # docs 127.0.0.1:8090, Concepts Desk localhost:8091, My Study Agent [::1]:8092
npm run check    # partner checks and the judges' conformance check on every site
```

The three local origins differ on purpose, so partner calls cross origins as in production.
Deploying: [docs/DEPLOY.md](docs/DEPLOY.md). House rules: [CONVENTIONS.md](CONVENTIONS.md).

## Tests

With the sites served:

```shell
# Every site action, no AI involved
node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/actions.browser.js
node tools/shot.mjs http://localhost:8091/ out.png --eval-file tests/concepts.browser.js
node tools/shot.mjs "http://[::1]:8092/" out.png --eval-file tests/my-agent.browser.js
node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/webmcp.browser.js

# End to end through the real runtime, with the stand-in model
node tools/mock-llm.mjs --delay 3000      # in another terminal; --delay mimics a real model
node tools/shot.mjs http://127.0.0.1:8090/ out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-goal.browser.js
node tools/shot.mjs "http://[::1]:8092/" out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-study-agent.browser.js
```

Add `--csp "http://127.0.0.1:8090=sites/docs/_headers,http://localhost:8091=sites/concepts/_headers,http://[::1]:8092=sites/my-agent/_headers"`
to run any of them under each site's Content-Security-Policy.

## Layout

| Folder | What it is |
| --- | --- |
| `sites/docs/` | Shapeshift Docs: page, site actions, bridge, network (3 agents) |
| `sites/concepts/` | Concepts Desk: 39 concepts, 10 comparisons, librarian network |
| `sites/my-agent/` | My Study Agent: profile, study plan, `study_buddy` network |
| `packages/shapeshift/` | The `shapeshift.js` library and its example site |
| `scripts/`, `config/` | Multi-site build, serve and check; per-environment origins |
| `tools/`, `tests/` | Screenshot and test tools, stand-in model, browser tests |
| `vendor/agentify-website/` | The official agentify-website skill and runtime, unchanged |
| `docs/` | Deploy guide, submission draft, video script, screenshots |

## Credits and license

Guide content is adapted from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
(Apache License 2.0), rewritten and reorganised; the runtime in `vendor/` and in each site's
`runtime/` is theirs, unchanged. This is an independent, unofficial project, not affiliated
with or endorsed by its authors. Licensed under the Apache License 2.0 (see `LICENSE`).
