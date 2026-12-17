# 0004. Vercel as the static host, deployed from GitHub Actions

- Status: accepted
- Date: 2026-12-10

## Context

JOIN is a client-only SPA ([0002](0002-client-only-spa.md)) and needs static hosting with an SPA fallback. It was uploaded by FTP; later a Vercel project with the Git integration served `join.ievgenbilion.de`, building every push itself, with the Supabase URL compiled in. That gave a second build next to CI, and preview deployments of every branch that wrote to the live database.

The spec names the criteria: EU data location and free pull request previews. The candidates were Netlify, Cloudflare Pages and Vercel.

## Options

1. **Vercel**, deployed by GitHub Actions with `vercel deploy --prebuilt` (the Git integration disconnected).
2. **Vercel with its Git integration** (Vercel builds every push).
3. **Cloudflare Pages / Workers static assets**, deployed with `wrangler`.
4. **Netlify**, deployed with `netlify deploy`.

## Decision

Option 1, the owner's choice: the project, the custom domain and the account already exist on Vercel. Deploying from GitHub Actions keeps "build once, deploy many" ([0003](0003-runtime-configuration.md)): the `deploy` job uploads exactly the build the `ci` job tested, as a Build Output API v3 directory that `scripts/prepare-vercel-output.mjs` writes (the static files, this deployment's `config.json`, the routes). Option 2 would build again on Vercel, outside the checks, and option 3 or 4 would mean moving an existing domain for no gain in data location.

**EU data location is not met, and this is accepted as a trade-off.** None of the three serves a static site only from the EU on a free plan. Vercel serves the files from its global edge network and keeps request logs (with IP addresses); Vercel is a US company. Its documentation names the transfer basis: certification under the EU-U.S. Data Privacy Framework and the EU Standard Contractual Clauses (with the UK Addendum) in its Data Processing Addendum (vercel.com/legal/dpa, vercel.com/docs/security/compliance). Whether the DPA covers the free Hobby plan was not verified; `context/todo-before-live.md` keeps that question, and the privacy policy names Vercel as host (feature 18). The personal data of the app itself (accounts, tasks, contacts) stays in the Supabase project in eu-west-1.

**Previews come in feature 3**, together with a separate Supabase `dev` project; until then there are none, so nothing outside `main` reaches a database.

## Consequences

- Only the `deploy` job deploys, only from `main`, after `ci` is green. Its secrets (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`) and variables (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SENTRY_DSN`) live in the GitHub environment `production`, limited to `main` (`.env.example`). The token has the narrowest scope and an expiry date
- The Vercel project is not connected to the Git repository, so Vercel never builds or deploys on its own
- Routes: `Cache-Control: no-cache` on `/config.json` (before the filesystem phase, or files served from disk skip it); then the files; then the SPA fallback for paths without a file extension. A missing file with an extension (an old chunk after a deploy) gets a 404, not `index.html` with status 200
- After the deploy the job checks the live domain: `config.json` carries the deployed commit, a deep link answers, a missing chunk is a 404, `config.json` is not cached
- The CLI runs as a pinned `vercel@<version>`; Dependabot does not see it, so it is bumped by hand when the deploy needs it
- Security headers (CSP and others) come in feature 19, in the same routes

## Addendum (2026-12-17): security headers

A first header route, before the one of `config.json`, sends on every answer the headers that cannot break the app: `X-Frame-Options: DENY` and a `Content-Security-Policy` with only `frame-ancestors 'none'` against clickjacking, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off camera, microphone, geolocation and payment, and `Cross-Origin-Opener-Policy: same-origin`. Vercel adds `Strict-Transport-Security` (two years) itself. The `deploy` job checks all of them on the live domain. The full CSP (scripts, `connect-src` per deploy context) extends the same header in feature 19.
