# Shapeshift Docs

Docs that read you back. An open agentic website whose page reshapes itself for each
reader, run by agents in the reader's own browser on the reader's own AI key, and
callable from the reader's own agent.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/),
following the [MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md).

## Layout

| Folder | What it is |
| --- | --- |
| `sites/docs/` | Site 1: the adaptive guide (front agent, reader profiler, page shaper) |
| `sites/concepts/` | Site 2: Concepts Desk, a glossary partner network (planned) |
| `sites/my-agent/` | Site 3: My Study Agent, a reader's personal agent that calls the docs (planned) |
| `packages/shapeshift/` | `shapeshift.js`, the reusable adaptive-page library (planned) |
| `tools/shot.mjs` | Headless Chrome screenshots with device emulation, for testing |

## Run locally

Needs Node.js 22+. The reference server also sends CORS headers on the agent files.

```shell
node ../reference-repo/skills/agentify-website/scripts/serve_site.mjs sites/docs --port 8090
```

Open http://127.0.0.1:8090/.

Screenshot test (phone size):

```shell
node tools/shot.mjs http://127.0.0.1:8090/ shot.png --width 390 --height 844 --mobile
```

## Status

- [x] Step 1: docs site, with 14 tagged sections, language-aware code samples, glossary tips and reading signals
- [x] Step 2: 12 page actions (3 read, 8 undoable writes, 1 irreversible) with per-change undo; browser tests in `tests/actions.browser.js`
- [ ] Step 3: agent network, runtime, AI settings
- [ ] Step 4: deploy and conformance PASS
- [ ] Steps 5–10: Concepts Desk, My Study Agent, signals, library + WebMCP, polish, submission

## Credits

Guide content is adapted from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
(Apache License 2.0), rewritten and reorganised. This is an independent, unofficial project,
not affiliated with or endorsed by its authors.

## Tests

With the site served on port 8090:

```shell
node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/actions.browser.js
```

It runs every site action in headless Chrome, with no AI involved, and reports passed and failed checks.
