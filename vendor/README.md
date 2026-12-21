# Vendored code

## `agentify-website/`

A copy of `skills/agentify-website/` from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) at commit
`59efd72`, licensed under the Apache License 2.0 (`agentify-website/LICENSE`, copied from
that repository's root, and `agentify-website/runtime/LICENSE.txt`).

It is here so the repository builds on its own, for example on Cloudflare Pages' build
machine, which has no checkout of the challenge's reference repository.

**Keep it unchanged.** The sites' `runtime/` folders are copies of
`agentify-website/runtime/`, and the build and the judges' checks expect the upstream
files. If something in it needs fixing, report it upstream instead of editing the copy.
To update it, replace the whole folder with a newer upstream copy, write the new commit
here, and copy `runtime/` into every site again.

What this repo uses from it:

| File | Used by |
| --- | --- |
| `scripts/build_network.mjs` | `scripts/build-all.mjs` |
| `scripts/serve_site.mjs` | `scripts/serve-all.mjs` |
| `scripts/check_partner.mjs` | `scripts/check-all.mjs` |
| `runtime/` | copied into each `sites/<site>/runtime/` |
| `templates/`, `references/`, `SKILL.md` | reference while building the sites |

## Not vendored: the conformance checker

`conformance/check_site.mjs` (the checker the judges run) is **not** copied here. It
imports `../skills/agentify-website/runtime/*.js`, so it only runs inside the full
agentic-web repository layout. `scripts/check-all.mjs` runs it from
`../reference-repo/conformance/` (a checkout of the same repository next to this one) and
says so clearly when that folder is missing. It is not needed to build or deploy.
