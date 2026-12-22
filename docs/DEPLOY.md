# Deploying the three sites to Cloudflare Pages

This guide assumes you have never used Cloudflare. It takes about 30 minutes the first time.

## What you will end up with

| Site | Folder | Cloudflare Pages project | Address |
|---|---|---|---|
| Shapeshift Docs | `sites/docs` | `shapeshift-docs` | `https://shapeshift-docs.pages.dev/` |
| Concepts Desk | `sites/concepts` | `concepts-desk` | `https://concepts-desk.pages.dev/` |
| My Study Agent | `sites/my-agent` | `my-study-agent` | `https://my-study-agent-9oe.pages.dev/` |

These addresses come from `config/environments.json` (the `prod` block). Each site gets its
own origin, which the spec needs: the sites call each other across origins, with consent
cards.

**Cloudflare Pages** is a free static-site host. It can watch a GitHub repository and, on
every `git push`, run a build command and publish a folder. The free plan allows 500
builds a month and unlimited traffic for static files, far more than this project needs.

## How the prod files get their prod URLs

The sites call each other, so their files name each other's origins. Those differ
between your computer (`http://127.0.0.1:8090`, ...) and the web
(`https://shapeshift-docs.pages.dev`, ...). The repository therefore keeps templates
(`*.hocon.in`, `agent-manifest.json.in`) and **the generated files committed to git are
rendered for `local`**. Cloudflare must re-render them for prod before publishing.

So each Cloudflare project runs this build command on Cloudflare's build machine:

```text
node scripts/build-all.mjs prod --only <site>
```

It renders every template with the `prod` origins (`scripts/render-env.mjs prod`), then
runs the vendored `build_network.mjs` for that site, which writes the network file, the
discovery files and the bridge. Everything it needs is in the repository: the skill is
vendored in `vendor/agentify-website/`, and there are no npm packages, so nothing is
installed. The reference repository is **not** needed on Cloudflare.

All three projects connect to the **same** GitHub repository, each with its own output
folder, so one `git push` redeploys all three.

You can try the prod build on your own computer without touching your working files by
building a fresh clone:

```shell
git clone . ../shapeshift-prod-test
cd ../shapeshift-prod-test
node scripts/build-all.mjs prod
```

Do not run `build-all.mjs prod` in your working folder unless you run
`node scripts/build-all.mjs local` afterwards: it rewrites the generated files with prod
URLs, and your local servers would then call the live sites.

## Step 1: put the repository on GitHub

If `git remote -v` already shows an `origin` on GitHub (this repository already has one),
just run `git push` and go to step 2. Otherwise:

1. Sign in at <https://github.com> (create a free account if needed).
2. Select **+** (top right) > **New repository**. Name it `shapeshift`. Public or
   private both work with Cloudflare; judges will want a public one to read the code.
   Do **not** add a README, .gitignore or licence (the repository already has its files).
   Select **Create repository**.
3. In a terminal in this folder (`shapeshift/`), run the commands GitHub shows under
   "push an existing repository", which are:

```shell
git remote add origin https://github.com/<your-user>/shapeshift.git
git branch -M main
git push -u origin main
```

Git asks you to sign in the first time (a browser window opens on Windows).

Check first that no key is in the repository. This should print nothing:

```shell
git grep -nE "sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|gsk_[A-Za-z0-9]{20,}" -- . ":!vendor"
```

## Step 2: create a Cloudflare account

1. Go to <https://dash.cloudflare.com/sign-up>, sign up with email and password, and
   confirm the email. No card is needed for Pages. You do not need a domain.

## Step 3: create the three Pages projects

Do this three times, once per row of the table below.

1. In the Cloudflare dashboard, open **Workers & Pages** (left menu, under "Compute"),
   then **Create** (or **Create application**).
2. Choose the **Pages** tab, then **Import an existing Git repository** (older dashboards:
   **Connect to Git**). Cloudflare may push you towards "Workers"; make sure you are on
   the **Pages** tab.
3. The first time, select **Connect GitHub**, and allow the Cloudflare Pages app to read
   your `shapeshift` repository (choosing "Only select repositories" is fine).
4. Pick the `shapeshift` repository and select **Begin setup**.
5. Fill in the settings:

| Setting | docs | concepts | my-agent |
|---|---|---|---|
| Project name | `shapeshift-docs` | `concepts-desk` | `my-study-agent` |
| Production branch | `main` | `main` | `main` |
| Framework preset | `None` | `None` | `None` |
| Build command | `node scripts/build-all.mjs prod --only docs` | `node scripts/build-all.mjs prod --only concepts` | `node scripts/build-all.mjs prod --only my-agent` |
| Build output directory | `sites/docs` | `sites/concepts` | `sites/my-agent` |
| Root directory (advanced) | leave empty | leave empty | leave empty |

6. Open **Environment variables (advanced)** and add:

| Variable | Value | Why |
|---|---|---|
| `NODE_VERSION` | `22` | The scripts need Node 22 or newer. Cloudflare's current build image (v3) already defaults to Node 22, but older images default to Node 18, so set it to be sure. |
| `SKIP_DEPENDENCY_INSTALL` | `1` | Optional. There are no npm packages, so the automatic `npm install` step has nothing to do; this skips it. |

7. Select **Save and Deploy**. The first build takes about a minute. The log should end
   with `OK: 1 site(s) built for prod.` and then "Success: Your site was deployed".

The project name becomes the address: `shapeshift-docs` gives
`https://shapeshift-docs.pages.dev`. Every later `git push` to `main` rebuilds all three.
Pushes to other branches make preview deployments at `<hash>.<project>.pages.dev`;
those previews still call the **production** partner addresses from
`config/environments.json`.

Deploy `my-agent` only once `sites/my-agent/` exists in the repository; until then its
build prints `SKIP` and Cloudflare reports that the output folder is missing.

### If a `*.pages.dev` name is taken

Cloudflare then adds a few random characters, such as `shapeshift-docs-4xk.pages.dev`,
and shows the real address on the project's page. The sites must name each other by the
real addresses, so:

1. Put the real addresses in `config/environments.json`, under `prod`, with `https://` and
   no trailing slash:

   ```json
   "prod": {
     "DOCS_ORIGIN": "https://shapeshift-docs-4xk.pages.dev",
     "CONCEPTS_ORIGIN": "https://concepts-desk.pages.dev",
     "MYAGENT_ORIGIN": "https://my-study-agent.pages.dev"
   }
   ```

2. Check the prod build in a fresh clone (above), then commit and push:

   ```shell
   git add config/environments.json
   git commit -m "Use the real Cloudflare Pages addresses" -- config/environments.json
   git push
   ```

   All three projects rebuild with the new addresses. Nothing else needs to change. Also
   update any address you wrote by hand, such as in the README or the submission form.

## Step 4: check the headers after a deploy

Other sites, and the judges' checker, read the agent files from other origins, so they
must come with `Access-Control-Allow-Origin: *`. Each site's `_headers` file asks
Cloudflare for that (see "Headers" below).

Git Bash, macOS or Linux:

```shell
curl -sI https://shapeshift-docs.pages.dev/agent-manifest.json | grep -i -E "access-control|content-type"
curl -sI https://shapeshift-docs.pages.dev/shapeshift_docs.network.json | grep -i access-control
curl -sI https://concepts-desk.pages.dev/concepts_desk.network.json | grep -i access-control
curl -sI https://shapeshift-docs.pages.dev/runtime/generated/graph.gen.mjs | grep -i content-type
curl -sI https://shapeshift-docs.pages.dev/runtime/sandbox-worker.js | grep -i content-security
```

PowerShell (`curl` there is another command, so use `curl.exe` or this):

```powershell
(Invoke-WebRequest -Method Head -UseBasicParsing https://shapeshift-docs.pages.dev/agent-manifest.json).Headers['Access-Control-Allow-Origin']
(Invoke-WebRequest -Method Head -UseBasicParsing https://shapeshift-docs.pages.dev/runtime/generated/graph.gen.mjs).Headers['Content-Type']
```

You want `*` for the first, and `text/javascript` (or `application/javascript`) for the
`.mjs` file. If the CORS header is missing, check that `_headers` is in the output folder
(`sites/<site>/_headers`) and that the build log shows no errors.

Also open each site in a browser, with the developer tools' Console open, and check that
the page and the assistant load without red errors.

## Step 5: run the judges' checker on the live sites

The checker is `conformance/check_site.mjs` in the challenge's reference repository,
expected next to this one as `../reference-repo` (it is not vendored, because it imports
the runtime from the reference repository's own layout). It needs Chrome installed.

All sites at once, with a summary:

```shell
node scripts/check-all.mjs --prod
```

One site directly:

```shell
node ../reference-repo/conformance/check_site.mjs https://shapeshift-docs.pages.dev/
```

Without a key the checker skips its one real model request and can still PASS. With an
Otari key it also confirms that a real model accepts the page's requests. Set the key
only in the terminal, never in a file:

```shell
CONFORMANCE_OTARI_API_KEY=<your key> node scripts/check-all.mjs --prod
```

```powershell
$env:CONFORMANCE_OTARI_API_KEY = "<your key>"; node scripts/check-all.mjs --prod; Remove-Item Env:CONFORMANCE_OTARI_API_KEY
```

The last line of each check says `Result: PASS` or `Result: FAIL (...)` with the failed
criteria.

## Things Cloudflare Pages does that you should know about

- **It drops `.html` from addresses.** `/bridge/action-bridge.html` answers with a
  redirect to `/bridge/action-bridge`, and `/index.html` to `/`. Redirects on the same
  origin are fine for the runtime and for `check_partner.mjs`, which follow them. Run the
  partner checks after the first deploy (`node scripts/check-all.mjs --prod`) to confirm.
- **`_headers` is not published** as a file; Cloudflare reads it and applies it.
- **Files starting with `.`**: the `.well-known/` folder is published like any other.
  Check `https://<site>/.well-known/<protocol>.json` after the first deploy.
- **Caching**: a new deploy is live within seconds. If the browser shows an old file,
  reload while holding Shift.
- Everything in the output folder is public, including the `.hocon`, `.hocon.in` and
  `.json.in` sources. That is expected: everything in the network is public anyway. Never
  put a key there.

## Headers (`sites/<site>/_headers`)

Each site's `_headers` file, following "Static hosting" in
`vendor/agentify-website/references/bundle_and_hosting.md`:

- `Access-Control-Allow-Origin: *` on exactly the public agent files:
  `agent-manifest.json`, `<network>.network.json`, `links.json`, `agent-mcp.json` and the
  `.well-known/` discovery files. Nothing else gets it.
- The coded-tool worker `runtime/sandbox-worker.js` gets its own strict policy:
  `default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`.
- `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`
  on everything.
- `Content-Type: text/javascript` for `runtime/generated/*`, which holds the runtime's
  `.mjs` modules (browsers run module scripts only with a JavaScript type).
- **No** `X-Frame-Options` and no `frame-ancestors`: partner sites load
  `bridge/action-bridge.html` in a hidden frame.

`node scripts/build-all.mjs prod` refuses to build a site whose `_headers` misses one of
these rules. A new site needs a copy of `_headers` with its own network file name.

## The page's Content-Security-Policy

Each site sends a Content-Security-Policy on its HTML pages (`/`, `/index.html` and the
bridge frame `/bridge/*`), set in `sites/<site>/_headers.in`. `_headers` is rendered from
it per environment, like the agent files, so the partner origins are right in both. It is
not on `/*`, because Cloudflare joins two policies that match one path and the sandbox
worker must keep only its own.

It differs from the strict draft below in one way: `connect-src` allows any `https:`
address instead of a provider list. Readers bring their own provider (BYOK), and the
judges' checker may route its model request to any of 13 providers; a list would fail
those. The policy still blocks inline and third-party scripts, plain-http requests other
than the listed partners, plugins, `<base>` changes and form posts elsewhere, and it
requires Trusted Types (the runtime's single `agentify-website` policy).

Test it locally (the local server does not send `_headers`): `tools/shot.mjs` adds each
site's policy with `--csp`, for example

```shell
node tools/shot.mjs http://127.0.0.1:8090/ out.png --eval-file tests/actions.browser.js \
  --csp "http://127.0.0.1:8090=sites/docs/_headers,http://localhost:8091=sites/concepts/_headers,http://[::1]:8092=sites/my-agent/_headers"
```

Violations then show in `consoleErrors`. The local render also allows the stand-in model
at `http://127.0.0.1:8099` (`LOCAL_TEST_ORIGINS` in `config/environments.json`, empty in prod).

The original strict draft, for reference:

```text
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;
  font-src 'self';
  connect-src 'self'
    https://api.otari.ai https://eu.api.otari.ai
    https://generativelanguage.googleapis.com
    https://api.groq.com
    https://openrouter.ai
    https://api.openai.com
    https://concepts-desk.pages.dev;
  frame-src https://concepts-desk.pages.dev;
  worker-src 'self';
  child-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  require-trusted-types-for 'script';
  trusted-types agentify-website
```

What each part is for, checked against the vendored runtime (`vendor/agentify-website/runtime/`):

- **`connect-src`: the model providers.** The browser calls the model router directly
  (`runtime/llm.js`, `runtime/model.js`). The provider list in the runtime names Otari
  (`https://api.otari.ai/api/v1`, EU: `https://eu.api.otari.ai/api/v1`), Google AI Studio
  (`https://generativelanguage.googleapis.com/v1beta/openai`), Groq
  (`https://api.groq.com/openai/v1`), OpenRouter (`https://openrouter.ai/api/v1`) and
  OpenAI (`https://api.openai.com/v1`). Add `https://api.anthropic.com` if you want
  Anthropic to work too. A visitor who types another provider URL under "Advanced
  settings" is blocked by this policy; that is the trade-off of a strict policy.
  After a visitor picks a provider, the runtime also asks `<router origin>/agent-manifest.json`;
  the providers' origins are already allowed, so nothing extra is needed.
- **`connect-src`: the sign-in flows.** "Connect with OpenRouter"
  (`runtime/openrouter-connect.js`) and "Connect with Otari" (`runtime/otari-connect.js`)
  send the whole page to `https://openrouter.ai/auth` or
  `https://api.otari.ai/api/v1/oauth/apps/authorize` (a normal navigation, which CSP does
  not block) and come back to this page. The page then exchanges the code with `fetch` to
  `https://openrouter.ai/api/v1/auth/keys` or `https://api.otari.ai/api/v1/oauth/apps/token`
  (EU: `https://eu.api.otari.ai/...`). Those origins are already in `connect-src` above.
  Keep `form-action 'self'`; the flows use no form.
- **`connect-src` and `frame-src`: the partner origins.** The runtime fetches the
  partner's `agent-manifest.json`, network file and `links.json` (`runtime/remote.js`), and
  loads the partner's `bridge/action-bridge.html` in a hidden iframe
  (`runtime/action-transport.js`). Docs calls Concepts Desk, so docs lists
  `https://concepts-desk.pages.dev`; My Study Agent would list
  `https://shapeshift-docs.pages.dev` (and whatever docs calls, since a partner's partner
  runs in the same page). Use the real addresses from `config/environments.json`.
- **`worker-src 'self'`: the sandbox worker.** Coded tools run in a module worker loaded
  from `/runtime/sandbox-worker.js` (`runtime/sandbox.js`); the worker imports the tool
  code from a `blob:` URL under its own CSP header, which `_headers` already sends.
  `child-src 'self'` covers older browsers that use it for workers.
- **`script-src 'self'`.** All runtime code is same-origin modules, including dynamic
  `import()` of `runtime/generated/agent-runner.bundle.js` and the site's actions module.
  No `unsafe-eval` is needed. **Inline `<script>` blocks are blocked**: Concepts Desk's
  `index.html` has one (the early theme script), so move it to a file or add its
  `'sha256-...'` hash (Chrome's console prints the hash it expected) before enabling CSP
  there.
- **`style-src 'unsafe-inline'`.** The runtime builds parts of the chat with `style="..."`
  attributes (`runtime/ui.js`) and sets CSS variables in JavaScript. Without
  `'unsafe-inline'` those buttons and headings lose their styling.
- **`img-src data: blob:`.** A safety margin: the runtime makes `blob:` URLs (the
  execution log's "Export JSON" download in `runtime/ui.js`), and site styles may use
  `data:` images. Remove both if the console shows no image is blocked without them.
- **Trusted Types.** The runtime creates one policy named `agentify-website`
  (`runtime/trusted-types.js`). Site code that writes HTML must use `trustedHtml` from that
  module, or the page breaks with Trusted Types on. Check the site's own scripts for
  `innerHTML` before adding the last two lines; if unsure, add them later.
- **Do not add `frame-ancestors`** to the bridge, and do not add `X-Frame-Options`.

For the bridge page itself (`/bridge/*`), the same policy works; it needs no partner
origins in `frame-src` because it frames nothing.
