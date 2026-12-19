# 0006. Supabase environments, pull request previews and migrations from CI

- Status: accepted, amended by [0014](0014-owner-approval-for-main.md)
- Date: 2026-12-10

## Context

Feature 3 moves the schema into `supabase/migrations/` and adds a hosted `dev` project next to the production project `join`. The schema must reach both projects from the repository, never from the dashboard, and a pull request should get a preview that never touches production. [0004](0004-static-host-vercel.md) allows deploys only from `main` through the GitHub environment `production`; a preview job runs for every branch.

## Options

For migrations to `dev`:

1. **On merge to `main`**, `dev` first, then production, before the app deploy.
2. **On every pull request**: previews always match the branch's schema, but open pull requests push conflicting migrations into one shared database, and a closed one leaves its migration behind.

For the preview credentials:

1. **A GitHub environment `preview`** open to every branch, with its own Vercel token and the `dev` project's public values.
2. **No previews.**

## Decision

Migrations: option 1 (the owner's choice). The `migrate (dev)` and `migrate (production)` jobs run `supabase db push` and deploy the Edge Functions on `main` after all required checks are green; `deploy` waits for `migrate (production)`, so a new app never meets an old schema. Each project's ref and the access token live in its own GitHub environment (`dev`, `production`); with the token alone the CLI connects through a temporary login role (Supabase CLI 3), so no database password is stored anywhere.

Previews: option 1. The `preview` job deploys the build of `ci` with `vercel deploy --prebuilt` (no `--prod`) and a `config.json` with `environment: preview` and the `dev` project, and posts the URL on the pull request.

**Accepted risk:** a Vercel token is scoped to an account or team, not to previews. A workflow change on any branch could use the preview token to run `vercel deploy --prod`, which bypasses the `production` environment of 0004. This is accepted for a solo-author repository: forks and Dependabot get no secrets and no preview, and the token is used only in the one step that deploys. A team repository would require review of workflow changes (CODEOWNERS on `.github/`) or a separate Vercel project for previews.

## Consequences

- A preview of a pull request that changes the schema runs against the old schema of `dev` until the merge; for such a pull request the preview checks the build and the links, and the functional check happens on `dev` after the merge
- Hosted auth settings (anonymous sign-ins, rate limits, redirect URLs) are not pushed from `config.jsonc`, whose values are local (`site_url` is localhost): they are set once per project from the checklist in the README
- If `migrate (production)` succeeds and `deploy` fails, the old app runs against the new schema until `deploy` is re-run; feature 3's lockdown breaks the old app's fake guest, so that re-run is urgent
- `SUPABASE_ACCESS_TOKEN` is a personal access token of the account, so the token in the `dev` environment could push to production too: the split between the environments is nominal for that token. Accepted for a solo author; a team uses a separate Supabase organisation (or account) for `dev`
- The production project was built in the dashboard before feature 3. Before the first `migrate (production)` run, the baseline migration is marked as applied there (`supabase migration repair --status applied 20261210000000`), after `supabase db diff` confirmed that prod still matches it; a project created from the repo runs the baseline like any other migration
- Migrations must stay backward compatible with the deployed app, and an open tab can hold an old bundle for hours: a breaking change is split over two releases
