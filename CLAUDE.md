# JOIN

A collaborative Kanban board (Angular 22 + Supabase), brought to production standard as a portfolio project whose author can explain every line in an interview.

## Context Files

Read the following to get the full context of the project:

- @context/project-overview.md
- @context/coding-standards.md
- @context/architecture-rules.md
- @context/ai-interaction.md
- @context/current-feature.md

The newcomer description of the architecture is `docs/arc42-lite.md`, the decisions are in `docs/adr/` (not auto-loaded: read them when a plan touches structure, data or security). Interview questions about the project, with answers that match the current code, are in `docs/interview-qa.md` (not auto-loaded; `/feature complete` keeps it up to date).

Planned work is in `context/features/plan/` (its README gives the order and the dependencies). What only a real launch needs is in `context/todo-before-live.md`. Nothing new is deferred: "Found work" in `context/ai-interaction.md`.

## Angular and library APIs

Angular, NgRx and Supabase change fast and your training data may be older than the installed versions. Before writing code that uses an API, check it ("Checking APIs" in `context/ai-interaction.md`): the Angular CLI MCP server from `.mcp.json` (`get_best_practices`, `search_documentation`, `find_examples`), the official docs, the installed `.d.ts`, Context7.

## Commands

- `npm start` — dev server on http://localhost:4200
- `npm run build` — production build (budgets must not warn)
- `npm run test` — Vitest unit and component tests (`ng test`), must be green before every commit
- `npm run test:ci` — the same once, with coverage; fails below the limits in `vitest-base.config.mjs` (what the `ci` check runs)
- `npm run lint:styles` — Stylelint for SCSS
- `npm run lint` — ESLint (angular-eslint, template accessibility, size limits)
- `npm run format` / `npm run format:check` — Prettier, write / check
- `npm run typecheck` — TypeScript of the app, the specs and the integration tests, no emit
- `npm run lint:dup` — duplicate-code report (jscpd), not a gate
- `npm run db:start` / `db:stop` — local Supabase stack in Docker (migrations and `supabase/seed.sql` applied)
- `npm run db:reset` — rebuild the local database from the migrations and the seed
- `npm run db:clean-demo` — delete the local demo users older than an hour (the test runs do it first: the database refuses more than 200 demo boards)
- `npm run db:types` — regenerate `src/app/core/supabase/database.types.ts` after a migration (CI fails on a diff)
- `npm run db:lint` — Supabase advisors and plpgsql lint over the local stack
- `npm run test:db` — pgTAP tests of what the API cannot show (default privileges, the cleanup job) against the local stack; must be green when `supabase/` changed
- `npm run test:integration` — RLS, grants, triggers, RPCs and Edge Functions against the local stack; must be green when `supabase/` changed
- `npm run test:e2e` — the user journeys in a browser (Playwright, desktop and mobile) against the local stack; must be green when a page, a route or a journey changed

## Supabase

- Schema changes only as migrations in `supabase/migrations/` via the Supabase CLI, never in the dashboard; a migration on `main` is never edited (prod has it applied); CI pushes them to `dev`, then `prod` (ADR 0006)
- A new table, sequence or function in `public` is closed for every client role: its migration grants what the app needs, and an RLS helper function needs `grant execute … to authenticated`
- A new column on a table with user data needs its own `grant insert/update (column)` in its migration: `INSERT`/`UPDATE` are granted per column (ADR 0005)
- Work against the local stack (`supabase start`) or the development project; never read from, write to or change the production project unless I explicitly ask for it
- The Supabase MCP server in `.mcp.json` (`supabase-local`) reaches only the local stack; hosted projects are read through the account-level connector, and only `dev` unless I explicitly ask
- The publishable key (in `config.json`: `config/local/config.json` locally, written by the deploy job in production) is public by design; the service-role key never appears in `src/` or `config.json`
