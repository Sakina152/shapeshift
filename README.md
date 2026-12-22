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
| `sites/concepts/` | Site 2: Concepts Desk, a glossary partner network: 39 concepts, 10 comparisons, shared with every site |
| `sites/my-agent/` | Site 3: My Study Agent, a reader's personal agent that calls the docs (planned) |
| `packages/shapeshift/` | `shapeshift.js`: the reshaping logic as a reusable, dependency-free library any docs site can adopt (the docs site runs on it; `example/` is a second, invented docs site) |
| `scripts/` | Build, serve and check every site per environment (`npm run build`, `serve`, `check`) |
| `vendor/agentify-website/` | The official agentify skill, copied unchanged |
| `tools/shot.mjs` | Headless Chrome screenshots with device emulation, for testing |

## Run locally

Needs Node.js 22+.

```shell
npm run build    # render the local origins and build every site's network files
npm run serve    # docs on 127.0.0.1:8090, Concepts Desk on localhost:8091, My Study Agent on [::1]:8092
npm run check    # partner checks and the judges' conformance check on every site
```

Open http://127.0.0.1:8090/. The three sites use three different local origins on purpose,
so partner calls cross origins exactly as they do in production.

Screenshot test (phone size):

```shell
node tools/shot.mjs http://127.0.0.1:8090/ shot.png --width 390 --height 844 --mobile
```

## Status

- [x] Step 1: docs site, with 14 tagged sections, language-aware code samples, glossary tips and reading signals
- [x] Step 2: 12 page actions (3 read, 8 undoable writes, 1 irreversible) with per-change undo; browser tests in `tests/actions.browser.js`
- [x] Step 3: agent network (guide, reader profiler, page shaper), runtime, AI settings; conformance PASS locally
- [x] Step 5: Concepts Desk partner site; the guide calls it after the reader's consent
- [x] Shaped links: other sites' agents get a link that opens the guide already reshaped (no AI call on open)
- [x] WebMCP: the guide's reversible actions are offered to the browser's own agent when it supports WebMCP
- [x] Step 6: My Study Agent, the reader's own agent that calls the docs, with private context
- [x] Step 4: deployed on Cloudflare Pages; conformance PASS on all three live sites
- [x] `shapeshift.js` library; Content-Security-Policy with Trusted Types on every page; end-to-end tests with a stand-in model
- [ ] Polish with a real model, then submission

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
Also `tests/webmcp.browser.js` (docs), `tests/concepts.browser.js` (Concepts Desk, port 8091)
and `tests/my-agent.browser.js` (My Study Agent, port 8092).

End to end, with no key: `tools/mock-llm.mjs` is a stand-in AI provider that plays a fixed
script per agent, so the real runtime, networks, consent cards and page actions all run.

```shell
node tools/mock-llm.mjs --delay 3000      # in another terminal; --delay mimics a real model
node tools/shot.mjs http://127.0.0.1:8090/ out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-goal.browser.js
node tools/shot.mjs "http://[::1]:8092/" out.png --init-script tools/mock-llm-setup.js --eval-file tests/e2e-study-agent.browser.js
```
