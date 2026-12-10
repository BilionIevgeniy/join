# Current Feature: Supabase as code and security lockdown

## Status

In Progress

## Goals

Spec: `context/features/3.supabase-as-code-and-lockdown.md` (one commit per scope step)

- **Pull**: Supabase CLI as a dev dependency, `supabase init`, link, `db pull` → first migration; `supabase/functions/delete-user` from the deployed function; the PR states what the pulled policies allow (the three suspected holes confirmed or not)
- **Local stack**: `supabase start`, `seed.sql` with test users and data, scripts `db:start`, `db:stop`, `db:reset`, `db:types`, `.env.example`, local `config.json` pointing at the local stack
- **Typed client**: `database.types.ts` in `src/app/core/supabase/`, `createClient<Database>` from `APP_CONFIG`, the client provided through an `InjectionToken` (replaces `SupabaseService.db`); CI regenerates the types and fails on a diff
- **Contact by trigger**: `security definer` trigger on `auth.users` insert creates the `contacts` row from validated `signUp` metadata; `upsertFromAuth` removed
- **Demo via anonymous sign-in**: "Guest log in" calls `signInAnonymously()`; `GUEST_USER` and the `isGuest` `sessionStorage` flag removed; CAPTCHA/rate limits set as the docs recommend, documented
- **Lockdown migration**: RLS on every table, nothing for `anon`, policies for `authenticated` (anonymous users included), data still shared among signed-in users until feature 8 (said in PR and README), RPCs `security invoker`, `subtasks`/`files` `not null default '[]'`
- **`delete-user`**: verifies the JWT, deletes only the caller's own account; "delete contact" no longer deletes auth users, only a contact without an account can be deleted by others; self-deletion UI moves to feature 9
- **Migrations to the cloud**: `dev` and `prod` projects; CI applies migrations with `supabase db push` (dev: on PR or merge, decided in the plan; prod: on merge to `main`), secrets from GitHub only
- **Database lint**: Supabase linter/advisors (security + performance) in CI over the local stack
- **Integration tests**: `npm run test:integration` against the local stack (anon reads nothing; anonymous and registered users can do what the policies allow; `delete-user` refuses another user's id; the trigger creates the contact); CI job `integration`, made a required check
- **`.mcp.json`**: Supabase MCP server for the local stack (read-only for `dev`)
- **PR previews**: `preview` job deploys each PR to Vercel (`--prebuilt`, no `--prod`) with a `config.json` for `dev` (`environment: preview`), URL posted on the PR, preview domain in the `dev` Auth redirect URLs

Acceptance criteria:

- `supabase db reset` rebuilds the full schema; a new hosted project can be created from the repo
- No table is readable or writable with only the publishable key and no session (proven by a test)
- The demo button creates an anonymous session; sign-up creates the contact through the trigger
- `integration` is a required check
- A pull request shows a preview URL that talks to `dev`, never to production

## Notes

- **Depends on** feature 2 (CI, runtime config, ADR 0003) — merged
- **Non-goals**: workspaces (8), Storage (10), password reset and email confirmation (9), account deletion UI (9), moving code into feature folders (5) beyond what the steps need
- **Read first**: Supabase local development and CLI reference, RLS, anonymous auth, managing user data (trigger on `auth.users`), Edge Function auth, managing environments
- **Docs to update**: `CLAUDE.md` (commands, Supabase rules), `README.md` (local setup with Docker), `context/project-overview.md` (data model), `context/architecture-rules.md` (data and security), `docs/arc42-lite.md`, `context/ai-interaction.md` (required checks)
- After the merge: a full `security-auditor` audit (writes `docs/audit-results/SECURITY_REVIEW.md`)

## Analysis

### Problem

Every visitor of the live app gets a reviewable, reproducible and tested database whose data is closed to anyone without a session. If nothing is done, the live app very likely stays readable and writable by anyone holding the public publishable key, an account can be taken over or deleted by any other user, and no later feature (8, 10, 17, 20) has a schema in the repo to build migrations on.

Non-goals: see Notes. Data stays shared among all signed-in users (anonymous ones included) until feature 8.

Open questions:

1. Pulling the schema (`supabase link` + `db pull`) and copying the deployed `delete-user` reads the production project `join`: CLAUDE.md forbids that without an explicit go
2. Is the existing `join` project the future `prod`, with a new `dev` project created next to it (my assumption), or the other way round?
3. Anonymous users see registered users' names and emails until feature 8 (GDPR: personal data shown to strangers). Accept for this one feature, or restrict anonymous users to their own rows now?
4. Migrations to `dev` on every PR (previews always match the PR's schema, but two open PRs fight over one database) or on merge to `main` (simpler, previews of a schema PR run on the old schema) — the spec leaves it to the plan

### Constraints

- Security lives in the database; guards and hidden buttons are UX only (architecture rule 6, ADR 0001)
- Every table has RLS; `anon` gets nothing on user data; `security definer` functions have `set search_path = ''`, check the caller and are not executable by `anon`; atomic writes are `security invoker` RPCs ("Data and security" in `architecture-rules.md`)
- Only account deletion needs the service role; the service-role key never in `src/` or `config.json` (CLAUDE.md, decision 13 of the plan README)
- Schema changes only as migrations via the CLI, never in the dashboard; a pushed migration is never edited (CLAUDE.md, "Where does this go" 8)
- Never read from, write to or change the production project without an explicit go (CLAUDE.md "Supabase")
- One build for every environment, `config.json` per deploy context; `parseAppConfig` accepts `http` only on `localhost` in `local` (ADR 0003) — the preview needs a new `environment: 'preview'` value
- Vercel production deploy only from `main` through the `production` GitHub environment (ADR 0004, `ci.yml`) — the preview job must not get production secrets or the `--prod` flag
- Migrations must be backward compatible with the deployed app ("Production standard")
- Only the `ci` check is required today; a new check becomes required once it ran green on its PR, and the docs listing checks change in the same commit (`ai-interaction.md`)
- Size limits and lint (250 lines/file, 40/function, complexity 10, no `console.*`, every disable with a reason) — `eslint.config.js`
- Code stays in the course layout until feature 5; new code follows the target rules as far as the old layout allows (`core/supabase/` is the target path)
- GDPR: personal data of contacts (name, email, phone); BFSG: the changed login button stays accessible

### Requirements

Functional: the twelve steps under Goals.

Implicit:

- **Security**: RLS per command; `anon` revoked on tables, sequences and functions; trigger function `security definer` with `search_path = ''` and input validation of metadata (length, no HTML); `delete-user` reads the caller from the JWT, ignores any id in the body; secrets (`SUPABASE_ACCESS_TOKEN`, DB passwords, project refs) only in GitHub secrets/environments
- **Accessibility**: the "Guest log in" button shows a pending state and is disabled while the anonymous sign-in runs; error in plain words
- **GDPR**: anonymous demo users are real `auth.users` rows → their data and the shared data they can see (open question 3); deleting a contact without an account still removes personal data; seed data uses invented people only
- **UI states**: sign-up and demo sign-in failures shown in plain words (rate limit or CAPTCHA refusal, "email already registered"); a contact with an account shows no delete action for others, or a clear refusal
- **Errors**: Supabase errors from the trigger ("Database error saving new user") mapped to a plain message
- **Tests**: integration tests for every policy, the trigger, the RPCs and `delete-user`; unit tests for the changed `AuthService`/`ContactService` logic where it is new; the existing 5 specs stay green
- **Docs**: the list under Notes, plus `.env.example` and the README for every new variable, secret and job
- **CI and required checks**: new `integration` job (local stack via Docker in Actions), type-drift check, database lint, `preview` job; `integration` becomes required after its green run
- **Backward compatibility**: the lockdown migration breaks the deployed app's fake guest (no session) and its sign-up upsert — the migration and the new app must reach production in the same deploy (migrations before the app on `main`), and the backfill of `null` `subtasks`/`files` runs before the `not null`

Quality scenarios:

- A request with only the publishable key and no session selects/inserts/updates/deletes on every table → 0 rows / permission error → for all tables → integration test
- User B calls `delete-user` with user A's id in the body → only B's own account could be deleted, A stays → integration test
- User B signs up with the email of an existing contact → B gets a new contact row, the existing row keeps its `auth_user_id` → integration test
- A visitor presses "Guest log in" → an anonymous session exists and the board loads with the demo data → integration test now, E2E from feature 4
- A migration changes the schema without regenerated types → CI fails on `git diff --exit-code` → `integration` job
- A new table without RLS or a `security definer` function without `search_path` → database lint fails CI → `integration` job
- A PR is opened → a preview URL appears on the PR, its `config.json` names the `dev` project → `preview` job

### Findings

- **Nothing of Supabase is in the repo**: no `supabase/`, no CLI installed (`npm view supabase version` → 3.6.0 at load time; verify the major in the plan), Docker 29.9 is installed. The only record of the schema is a memory note from 2026-09: `contacts.email` is `not null unique`, `tasks.subtasks`/`files` nullable jsonb, two RPCs with positional column lists, `delete-user` deletes any `auth_user_id` with the service role
- **Anonymous users break the trigger and `currentUser`**: an anonymous `auth.users` row has no email, but `contacts.email` is `not null unique`, and the app's `currentUser` is a `Contact`. The trigger must either skip anonymous users (and the app then needs a current user that is not a contact) or create a "Guest" contact with a null email; `isGuest` (`auth.service.ts:42`) must come from `user.is_anonymous` instead of `id === 'guest'`
- **`contacts.email unique` blocks sign-up**: once the upsert is gone, a trigger insert for an email that an existing contact already has fails, and Supabase aborts the whole sign-up. Taking over the row is exactly the hole to close; dropping the unique constraint (or linking only when the row has no account, which still lets anyone claim a contact by email) is a decision for the plan
- **Seven places change in the app**: `supabase.service.ts` (→ `core/supabase/` token), `auth.service.ts` (guest, sign-up metadata, `loadSession`, `signOut`), `contact.service.ts` (`upsertFromAuth`, `deleteAuthUserIfLinked`, `UpsertContactDto`), `contact.model.ts`, `pages/contacts/contacts.ts` (`shouldSignOut` path disappears), `pages/auth/login/login.ts` (async demo sign-in with pending state), `task.service.ts` (typed RPC calls once types are generated: `rpcParams: Record<string, unknown>` and `data.id` on an untyped result will no longer type-check)
- **Typed client changes the models**: with `createClient<Database>` the `Contact`/`Task` interfaces must match the generated rows (e.g. `phone`, `description`, `due_date` nullable); the full camelCase mapping is feature 6 — here only what is needed to type-check
- **`APP_ENVIRONMENTS`** is `['local', 'production']` (`app-config.ts:4`), its comment already announces `preview`; `scripts/prepare-vercel-output.mjs` hard-codes `environment: 'production'` (line 59) and must take it as input for the preview
- **The `production` GitHub environment holds the Vercel token**; a `preview` job needs its own environment (or repo-level secrets) with the Vercel credentials and the `dev` URL/key, never the production ones
- **`signOut` clears `GREETING_INTRO_SESSION_KEY`** imported from a component into a service (`auth.service.ts:10`) — stays as is (feature 5 moves it), but signing out an anonymous user also leaves an orphan `auth.users` row: the cleanup of anonymous users ("data is cleaned up later", project overview) has no step in this spec — decide in the plan (a scheduled cleanup is likely its own spec or feature 9)
- **`.mcp.json`** has only `angular-cli`; this session already has a hosted Supabase connector (claude.ai), which reaches hosted projects — the repo's MCP entry should target the local stack only
- **Deploy order**: the `deploy` job ships the app right after `ci`; the prod migration must run before it in the same workflow (or the new app hits the old schema), and the old app breaks the moment the lockdown is live — one release, no long gap
- **`config/local/config.json` and `.env*`** are not readable by this session (permission settings): the switch of the local config to the local stack has to be done or checked by the user

### Plan (agreed)

Owner's answers: read-only access to prod `join` for the baseline (1); `join` = prod, a new `join-dev` for previews (2); demo users restricted now (3); migrations to `dev` on merge to `main` (4). CAPTCHA: not now (no vendor account), in `todo-before-live.md`.

Prod as read on 2026-12-10 (read-only, via the Supabase connector): RLS off on all three tables, `anon` with every privilege including `TRUNCATE`, both RPCs executable by `anon`, `delete-user` with `verify_jwt: false` deleting any id from the body — all three suspected holes confirmed. 10 contacts, 8 tasks (5 with `null` jsonb), 1 account, and 1 contact pointing at a deleted account (`auth_user_id` had no foreign key).

Migrations: `baseline` (prod as is) → `ownership_and_integrity` (`owner_id`/`is_demo`, nullable email with a check, email unique dropped, FK `auth_user_id … on delete set null` after clearing dangling ids, name checks, jsonb backfill and `not null`, FK indexes) → `contact_from_auth_user` (`private` schema, trigger on `auth.users`, demo board per visitor) → `lockdown` (grants per column, RLS, restrictive demo policy, RPCs `security invoker` with empty `search_path`) → `demo_cleanup` (`pg_cron`, 7 days). ADR 0005 (demo isolation), ADR 0006 (environments, previews, migrations; accepted risk of the preview token).

`architecture-reviewer` (OK with changes, 17 findings, all taken in one round): owner only on demo rows so an account deletion keeps shared tasks (1); `delete-user` answers 403 to another id instead of deleting the caller, release gap described for stale tabs (2); the trigger sets `owner_id`/`is_demo` itself, no JWT there (3); columns in their own migration before the trigger (4); JWT claim inlined in the policies, no function in `private` (5); grants per column with an allow-list (6); `session === null` after sign-up handled (7); nobody deletes a contact with an account, a missing contact drops the local session (8); ADR 0005 states the limits and spec 8/9 got the follow-up work (9); ADR 0006 states the preview token risk (10); name checks in the table and `maxLength(50)` in the form (11); `isGuest` computed from the auth user (12); Edit/Delete hidden where RLS refuses (13); D4 consequences in ADR 0006 (14); hosted auth settings as a README checklist, `config push` would push the local URLs (15); seed users through the trigger (16); CLI and `gh` flags verified at 3.6.0 / 2.103 (17).

## Model

- Plan: opus — row 1 of "Choosing the model" (a migration, RLS policies, auth, a different data flow)
- Implementation: opus — row 1 (same)
- architecture-reviewer: opus — row 1 (same)

## History

Completed features are logged, oldest first, in context/feature-history.md. Read it only when you need past decisions.
