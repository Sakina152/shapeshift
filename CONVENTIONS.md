# Conventions (shared by everyone working on this repo)

## Sites

| Site | Folder | Network name | Front agent | Local origin (dev) | Port |
|---|---|---|---|---|---|
| Shapeshift Docs | `sites/docs/` | `shapeshift_docs` | `docs_guide` | `http://127.0.0.1:8090` | 8090 |
| Concepts Desk | `sites/concepts/` | `concepts_desk` | `concepts_librarian` | `http://localhost:8091` | 8091 |
| My Study Agent | `sites/my-agent/` | `my_study_agent` | `study_buddy` | `http://[::1]:8092` | 8092 |

The three local origins use three different host names (127.0.0.1, localhost, [::1]) so that
the browser treats them as separate sites: separate cookies and storage, and real
cross-origin consent cards. A network URL is `<site base>/<network name>`, such as
`http://localhost:8091/concepts_desk`.

Production origins (Cloudflare Pages, filled in at deploy time) are in
`config/environments.json`.

## Partner URLs differ per environment: templates

A site that calls a partner keeps its network source as `<network>.hocon.in`, with
placeholders for partner origins:

- `{{DOCS_ORIGIN}}`, `{{CONCEPTS_ORIGIN}}`, `{{MYAGENT_ORIGIN}}`: origin with scheme and
  port, without a trailing slash.

`node scripts/render-env.mjs <local|prod>` renders every `sites/*/*.hocon.in` into the
`.hocon` next to it, renders `sites/*/agent-manifest.json.in` into `agent-manifest.json` if
present, then you run the skill's `build_network.mjs` on the `.hocon`. Never edit a
rendered `.hocon` by hand when a `.hocon.in` exists. A site that calls no partner can keep a
plain `.hocon`.

## Runtime and skill

- The browser runtime is copied **unchanged** from
  `../reference-repo/skills/agentify-website/runtime/` into each site's `runtime/` folder.
- Build and check: `node ../reference-repo/skills/agentify-website/scripts/build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json [--check]`
- Serve: `node ../reference-repo/skills/agentify-website/scripts/serve_site.mjs <site> --port <port> --open-as <host>`
- Check a partner: `node ../reference-repo/skills/agentify-website/scripts/check_partner.mjs <network URL> --origin <caller origin>`
- The default router in every manifest is hosted Otari (`https://api.otari.ai/api/v1`,
  model `alibaba/qwen3.8-flash`), since judges have Otari keys. Visitors can pick Google AI
  Studio, Groq or OpenRouter in the runtime's settings panel.

## Rules

- **Never put an API key in any file.** Keys live only in the browser's settings panel or
  in `CONFORMANCE_*_API_KEY` environment variables.
- Model-written text goes into the page with `textContent`, never `innerHTML`.
- Site actions return `{ok: false, reason, field}` on refusal and change nothing.
- Schemas use only the keywords the runtime accepts (see `tests/actions.browser.js`).
- Plain-language, visitor-facing wording. No jargon walls.
- LF line endings (`.gitattributes`). Node 22+. No npm dependencies unless agreed.
- **Commit small and often**: one commit per working piece (a page, an action set, a
  network, a script, a fix), with a clear message saying what and why.
- **Several sessions share this repo, so commit only your own paths**, with a pathspec, so
  you never sweep up someone else's staged files:
  `git add <your paths> && git commit -m "<message>" -- <your paths>`.
  Never use `git add -A`, `git add .`, `git commit -a`, `git stash`, `git reset --hard`,
  `git checkout -- .`, rebases or amends. If `index.lock` exists, wait a few seconds and
  retry. Never push.
- Each helper owns only the folders it was given. Touching anything else needs the
  coordinator's OK.
