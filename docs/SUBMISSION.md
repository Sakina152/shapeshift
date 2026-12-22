# Shapeshift Docs: Devpost submission draft

Paste each section into the matching Devpost field. Items marked TODO need a result we
have not got yet (a real-model run, the video link).

## Screenshots

Drafts in `docs/screenshots/` (1–6, in story order), made locally with the stand-in model
(`tools/mock-llm.mjs`); the chat header in 3 says "mock". Retake 3 and 4 on the live sites
with a real model before submitting.

## Tagline

Docs that read you back: a guide whose agents reshape the page for each reader, run in
the reader's browser on the reader's own key, and can be asked by the reader's own agent.

## Links

- Shapeshift Docs (main entry): https://shapeshift-docs.pages.dev/
- Concepts Desk (partner site): https://concepts-desk.pages.dev/
- My Study Agent (a reader's own agent): https://my-study-agent-9oe.pages.dev/
- Code: https://github.com/Sakina152/shapeshift
- Video: TODO

## Inspiration

Documentation is written once for an imaginary average reader. A newcomer drowns in
details, an expert scrolls past basics, a Windows user translates every bash command,
a Python developer translates every JavaScript sample. The open agentic web makes a
different answer possible: the page publishes its own agents, and those agents can
change the page itself for the person reading it, on that person's key, without the
site running a server or seeing their data.

We picked the hardest-to-fake subject for it: a guide to building open agentic websites,
written from the challenge's own spec.

## What it does

Three sites on three origins, each a conforming agentic website:

1. **Shapeshift Docs** (network `shapeshift_docs`, 3 agents). The reader types a goal,
   or taps a chip like "Deploy today". The guide agent asks the page shaper, which reads
   the page and the reader's reading signals (sections read, code copied, terms looked
   up) and reshapes the guide in one call: code samples switch to the reader's language
   and shell, the sections they need move up, the ones they know fold away with the
   reason shown, missing terms get a "before you start" box, and a reading path with
   minutes appears. Every change is listed in a bar with its own Undo. The guide also
   answers questions from the page's text, simplifies a section in plain words, and asks
   the Concepts Desk about terms after a consent card. Sending feedback to the
   maintainers is the one irreversible action, and the browser asks first.
2. **Concepts Desk** (network `concepts_desk`). A card catalogue of 39 open-agentic-web
   concepts and 10 "often mixed up" comparisons, each citing its spec section. Its
   librarian answers other sites' agents through three shared read actions.
3. **My Study Agent** (network `my_study_agent`). A personal agent a reader keeps for
   herself. She asks it a question; it reads her learning profile, asks Shapeshift Docs
   one short question after a consent card, and brings back an answer plus a **shaped
   link**: a URL that opens the guide already arranged for her, with no AI call when
   opened. She can save it to her study plan. Her name never leaves the page; only her
   code language travels to the docs, as private context (`sly_data`) under a named
   allow rule, never seen by the model.

## How we built it

- Static sites only (HTML, CSS, ES modules), hosted on Cloudflare Pages. No server, no
  framework, no third-party scripts.
- Agent networks written in Neuro SAN HOCON and published as resolved JSON with an
  `agent-manifest.json`; the official agentify-website browser runtime, unchanged.
- Site actions with JSON-Schema inputs and read / write / irreversible effects; refusals
  return `{ok:false, reason, field}` and change nothing. Model text reaches the page as
  text only.
- Partner calls by exact network URL, with consent cards; each site's bridge shares only
  public reads, so no other site can touch a reader's page.
- WebMCP: when the browser offers `document.modelContext`, the guide registers its
  reversible actions as tools for the browser's own agent.
- One set of templates renders local and production origins; one command builds,
  serves and checks all three sites, including the judges' conformance checker.

## Spec features shown

Multi-agent network with delegation; grounded site actions (read, undoable write,
irreversible with confirmation); partner networks both ways (docs → Concepts Desk,
My Study Agent → docs), each running in the caller's browser on the caller's key;
consent cards; `sly_data` deny-by-default with a named field allow rule; BYOK with the
site's default router; CORS on every public agent file; conformance PASS on all three.

## Challenges we ran into

- The runtime gives each message 90 seconds. Our first design chained about 13 model
  calls per reshape and timed out on free models. We added one validated `apply_shape`
  action that makes the whole reshape in one call (each part still undoable), cutting a
  reshape to about 5 model calls.
- A bridge frame has no page, so shared reads fetch and parse the public guide instead;
  that also guarantees a partner can never see a reader's reshaped page.
- TODO: anything from the real-model runs.

## Accomplishments we're proud of

- Every change an agent makes is visible, explained in the reader's terms, and undoable.
- Shaped links: an agent-made result that works for anyone, without an AI call.
- Three sites that pass the conformance checker and call each other across origins.

## What we learned

TODO after the real-model runs.

## What's next

A `shapeshift.js` library so any documentation site can declare its sections and get
the same shaping actions; signals across visits; more partner desks.

## Built with

html, css, javascript, neuro-san hocon, agentify-website runtime, webmcp,
cloudflare pages, node.js, headless chrome

## For the community

- `scripts/build-all.mjs`, `serve-all.mjs`, `check-all.mjs`: build, serve and check
  several agentic sites per environment, with partner origins rendered from one config.
- `tools/shot.mjs`: headless-Chrome screenshots with real phone emulation, plus in-page
  test runs, with no npm packages.
- The shaped-link format and the `apply_shape` pattern: one validated, all-or-nothing
  action that keeps per-part undo, which keeps multi-agent turns inside the time limit.
