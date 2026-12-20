# JOIN

A Kanban board for small teams: tasks move through To do → In progress → Awaiting feedback → Done, are assigned to contacts, carry subtasks, a priority, a category, a due date and image attachments, and a summary page shows what needs attention.

**Live demo:** <https://join.ievgenbilion.de> ("Guest Log in" needs no account: it opens a private demo board that is deleted after 7 days)

JOIN started as a Developer Akademie course project and is being brought to production standard: security in the database, tests on every level, CI/CD, accessibility (BFSG) and GDPR awareness. The plan is in [`context/features/plan/`](context/features/plan/README.md).

## Stack

| Layer     | Technology                                                                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend  | Angular 22 (standalone, zoneless, signals), TypeScript 6.0, SCSS                                                                                                        |
| Backend   | Supabase: Postgres with row-level security, Auth, Edge Functions; schema as migrations in `supabase/`. No own server ([ADR 0001](docs/adr/0001-supabase-as-backend.md)) |
| Rendering | Client-only single-page app ([ADR 0002](docs/adr/0002-client-only-spa.md))                                                                                              |
| Tests     | Vitest and Testing Library (`ng test`); integration tests of the database and browser tests (Playwright) against a local Supabase stack                                 |
| Tooling   | ESLint (angular-eslint), Prettier, Stylelint, husky + lint-staged + commitlint                                                                                          |
| CI/CD     | GitHub Actions: the checks `ci`, `integration` and `e2e` on every pull request; `main` deploys to Vercel ([ADR 0004](docs/adr/0004-static-host-vercel.md))              |

## Getting started

Requirements: Node 24 (`nvm use` reads `.nvmrc`), npm 11 and Docker (Docker Desktop or a compatible runtime) for the local Supabase stack.

```bash
npm ci
npm run db:start   # local Supabase in Docker: applies supabase/migrations and supabase/seed.sql
npm start
```

`npm start` serves the app on <http://localhost:4200>. The Supabase project and other runtime settings come from `config.json`, loaded before the app starts; locally the dev server serves `config/local/config.json` under that name ([ADR 0003](docs/adr/0003-runtime-configuration.md)). For the local stack it holds `"supabaseUrl": "http://127.0.0.1:54321"`, the `Publishable` key that `npx supabase status` prints, and `"environment": "local"`.

The seed signs in as `maria.hoffmann@example.com` or `jonas.weber@example.com`, password `Join-local-1!`; "Guest Log in" creates a demo user with its own board. Studio runs on <http://127.0.0.1:54323>, the local mail inbox on <http://127.0.0.1:54324>.

### Data and access

The browser talks to Postgres directly with the public publishable key, so every rule lives in the database ([ADR 0013](docs/adr/0013-workspaces-invitations-and-membership.md)):

- Without a session nothing is readable or writable
- Every task and contact belongs to a workspace, and only its members reach it. A new account gets a workspace of its own
- An owner invites people by email, withdraws invitations, removes members, and renames, hands over or deletes the workspace; nobody becomes a member without accepting. Every account always owns at least one workspace ([ADR 0015](docs/adr/0015-one-owner-and-task-numbers.md)). Inviting needs an address proven by opening a link from a mail ([ADR 0016](docs/adr/0016-mail-links-and-proven-addresses.md)). The two seed users have proven theirs, and Jonas is a member of Maria's workspace
- A demo user (anonymous sign-in) has a demo workspace of their own, deleted after 7 days
- A contact with an account can only be edited by that account and goes with the membership; `delete-user` deletes only the caller's own account. The account of an owner whose workspace has other members cannot be deleted, not in the dashboard either, until they hand it over

**The data from before workspaces** is in a workspace "Legacy" without members, which nobody can see. Once per hosted project, its owner is named in the SQL editor. `<user id>` is the id of the account under Authentication → Users; check its creation date and last sign-in first, as anyone can register a free address while the confirmation is off:

```sql
select private.add_member(w.id, u.id, 'owner')
from public.workspaces w, auth.users u
where w.name = 'Legacy' and w.demo_user_id is null and u.id = '<user id>'
  and not exists (select 1 from public.workspace_members m where m.workspace_id = w.id);
```

For 14 days after that migration, the old contacts, tasks and assignments are also kept as they were in the schema `backup_before_workspaces`, which only the SQL editor can read. A nightly job then deletes it.

### Environments

| Environment | Supabase                          | App                                             | Schema from                                     |
| ----------- | --------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| local       | Docker (`npm run db:start`)       | `npm start`                                     | `supabase/migrations` on every `db:reset`       |
| preview     | hosted project `join-dev`         | Vercel preview per pull request (job `preview`) | the `migrate (dev)` job, after merge to main    |
| production  | hosted project `join` (eu-west-1) | <https://join.ievgenbilion.de> (job `deploy`)   | the `migrate (production)` job, before `deploy` |

The GitHub environments hold the secrets, never the repository ([ADR 0006](docs/adr/0006-environments-previews-and-migrations.md)):

| GitHub environment | Secrets                                                                       | Variables                                                                        |
| ------------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `production`       | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SENTRY_DSN`, `SUPABASE_PROJECT_REF` |
| `dev`              | `SUPABASE_ACCESS_TOKEN`                                                       | `SUPABASE_PROJECT_REF`                                                           |
| `preview`          | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`                          | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (of `join-dev`), `SENTRY_DSN`         |

`SUPABASE_ACCESS_TOKEN` is a scoped token, one per project ([ADR 0007](docs/adr/0007-ci-tokens-scoped-to-one-project.md)): Account → Access Tokens → Generate new token, resource access limited to `join-dev` or `join`, an expiry date, and exactly these permissions (they cannot be changed later):

| Permission in the dashboard | Level          | Why                                         |
| --------------------------- | -------------- | ------------------------------------------- |
| Project settings            | Read only      | `supabase link` finds the project           |
| Projects (account-wide)     | Read only      | `supabase link` finds the project           |
| Production branches         | Read only      | the CLI may resolve the project's branch    |
| Database                    | Read and write | `db push` through a temporary login role    |
| Connection pooling          | Read only      | the IPv4 address (GitHub runners lack IPv6) |
| Edge Functions              | Read and write | `functions deploy`                          |

Hosted auth settings are not pushed from `supabase/config.jsonc` (its URLs are local). Set them once in the dashboard of each project (Authentication → Sign In / Providers, Rate Limits, URL Configuration):

- Anonymous sign-ins: on; manual linking: off (feature 25 turns it on); the database refuses to convert a demo user until feature 9
- Password: at least 8 characters; secure password change: on (a password change needs a recent sign-in)
- Multi-factor authentication (TOTP): off until feature 9 builds it
- Rate limit for anonymous users: 30 per hour per IP (no CAPTCHA until feature 9)
- Site URL and redirect URLs: below, with the mails
- The mails, in this order, on `join-dev` first and then on `join` (below)

**The mails** ([ADR 0016](docs/adr/0016-mail-links-and-proven-addresses.md)). Before the app with the confirmation pages is merged:

1. URL Configuration: `join` has the Site URL `https://join.ievgenbilion.de` (no slash at the end) and the same address as its only redirect URL: no wildcard and no localhost, as the link carries a token; `join-dev` allows the previews with the name of the project in the pattern (`https://<project>-*-<team>.vercel.app`), so that fewer foreign projects fit; no real accounts on `dev`
2. Emails → Templates: the HTML and the subjects from [`supabase/templates/`](supabase/templates) and `config.jsonc` for "Confirm sign up", "Reset password", "Magic link" and "Change email address" (the last two have no link: JOIN offers neither)
3. Emails → SMTP Settings: `smtp.resend.com`, port 465, user `resend`, the password is an API key of Resend that may only send, one per project; sender `no-reply@join.ievgenbilion.de`, name `JOIN`
4. Rate Limits: 30 emails per hour (Resend's free plan sends 100 a day)
5. Sign In / Providers → Email: OTP length 10. Auth takes this code in the place of a link, and 6 digits can be guessed

After the job `deploy` is green (on `join-dev`: after `migrate (dev)`; its "Confirm email" is already on):

6. Sign In / Providers → Email: "Confirm email" and "Secure email change" on, one right after the other. Never the second without the first: the old mailbox alone could then move an account to any address. **"Confirm email" never off again**: without it, a second sign-up confirms an account whose mail nobody opened
7. Password requirements: lower and upper case letters, digits and symbols

An administrator who changes the address of an account also ends its sessions (Authentication → Users → Sign out).

Before the first migration of the production project (`join` was built in the dashboard before the schema moved into the repo), once and with the owner's go:

1. `npx supabase db diff --remote=<prod ref>` shows no difference to `20261210000000_baseline.sql`
2. `npx supabase migration repair --status applied 20261210000000 --remote=<prod ref>` marks the baseline as applied, so `db push` starts with the next migration
3. The existing data fits the new checks (names, task values, file data URLs; the queries are in the PR of feature 3)

A new project (like `join-dev`) needs none of this: `db push` runs every migration from the baseline on.

## Scripts

| Script                            | What it does                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `npm start`                       | Dev server on <http://localhost:4200>                                        |
| `npm run build`                   | Production build into `dist/join/browser` (budgets must not warn)            |
| `npm test`                        | Unit and component tests (Vitest)                                            |
| `npm run test:ci`                 | The same once, with coverage limits; the report is in `coverage/`            |
| `npm run lint`                    | ESLint over TypeScript and templates, including accessibility and size rules |
| `npm run lint:styles`             | Stylelint over SCSS                                                          |
| `npm run format` / `format:check` | Prettier: write / check formatting                                           |
| `npm run typecheck`               | TypeScript of the app and the specs, without emitting                        |
| `npm run lint:dup`                | Duplicate-code report (jscpd), not a gate                                    |
| `npm run db:start` / `db:stop`    | Start / stop the local Supabase stack (Docker)                               |
| `npm run db:reset`                | Rebuild the local database from the migrations and the seed                  |
| `npm run db:clean-demo`           | Delete the local demo users older than an hour; every test run does it first |
| `npm run db:types`                | Regenerate `src/app/core/supabase/database.types.ts` from the local schema   |
| `npm run db:lint`                 | Supabase advisors (security, performance) and plpgsql lint, local stack      |
| `npm run test:db`                 | pgTAP tests of default privileges and scheduled jobs, local stack            |
| `npm run test:integration`        | Database and Edge Function tests against the local stack                     |
| `npm run test:e2e`                | User journeys in a browser (Playwright, desktop and mobile), local stack     |

The browser tests need Chromium once: `npx playwright install chromium` (again after a Playwright update). They build and serve the app on port 4300 themselves. `npx playwright show-report` opens the last report, with a trace of each failed test. Every run leaves its test users in the local database; `npm run db:reset` clears them.

Every pull request runs three required checks: `ci` (`format:check`, `lint`, `lint:styles`, `typecheck`, `test:ci`, `build`), `integration` (migrations from scratch, types in sync, `db:lint`, `test:db`, `test:integration`) and `e2e` (the browser tests). Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).

## Documentation

- [Architecture](docs/arc42-lite.md): how JOIN is built and deployed
- [Architecture decisions](docs/adr/README.md)
- [Workflow](context/ai-interaction.md): how a feature goes from spec to merge
- [Coding standards](context/coding-standards.md) and [architecture rules](context/architecture-rules.md)
