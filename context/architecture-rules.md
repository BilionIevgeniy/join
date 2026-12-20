# Architecture Rules

The short rulebook: where code goes and which way dependencies point. The newcomer description is `docs/arc42-lite.md`; why the rules are the way they are is in `docs/adr/`. A rule changes only with an ADR.

## Layout

Why this layout: the Angular style guide asks to organise by feature, not by type (`components/`, `services/`), with one concept per file and tests next to the code; the roles inside a feature (`pages`/`ui`/`data-access`/`domain`) are the feature/ui/data-access/util split common in enterprise Angular codebases, here as folders with lint-enforced boundaries instead of Nx libraries (ADR 0009).

```text
src/app/
  app.ts, app.config.ts, app.routes.ts   bootstrap, root providers, the two layouts only
  public.routes.ts, signed-in.routes.ts   the pages of each layout, loaded on demand
  core/                                   app-wide infrastructure, no UI, no feature knowledge
    supabase/                             the Supabase client (InjectionToken) and the one for mail links (ADR 0016), generated database.types.ts; testing/ holds its fake, for specs only
    config/                               APP_CONFIG token, loader and schema of config.json (feature 2)
    error/                                global ErrorHandler, logger
    navigation/                           the route paths, the return URL of the login
    time/                                 CLOCK token, injectToday()
    state/                                withLinkedEntities: entities linked to a keyed resource
    i18n/ …                               (later features)
  shell/                                  main layout (signed-in), public layout (login, sign-up, legal, help — no data loads), header, sidebar
  shared/
    ui/                                   the UI kit (feature 11): presentational, CDK/Angular Aria based, each with a harness (button, dialog, confirm, menu, combobox, form field, toast, skeleton, empty/error state…)
    util/                                 pure helpers with no feature knowledge (collection, file, image, date), each with its test
  features/
    auth/        data-access/ (auth.store, auth.repository), domain/, guards/, ui/, pages/ (login, signup, confirm email, reset password…), index.ts
    workspaces/  data-access/ (workspaces, workspace-settings, members, invitations and pending-invitations stores, workspace.repository), domain/ (permissions), guards/, ui/ (switcher, member list…), pages/ (members, workspace settings), index.ts
    contacts/    data-access/ (contacts.store, contact.repository), domain/ (contact.model), ui/, pages/, index.ts
    tasks/       data-access/ (tasks.store, task.repository, mappers), domain/ (task.model), ui/ (task-form, task-detail, file-picker, comments, activity…), pages/ (incl. labels), index.ts
    notifications/ data-access/, ui/ (bell, list), index.ts  (feature 21)
    board/       domain/ (column model, filters), ui/ (board-columns, board-column), pages/ (board-page)
    summary/     ui/, pages/
    legal/       pages/ (privacy, legal notice, help, accessibility statement)
supabase/                                 config.toml, migrations/, functions/delete-user/, seed.sql, tests
e2e/                                      Playwright journeys
```

## Roles inside a feature

| Role           | What it holds                                                                                                                                                                      | May use                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pages/`       | Routed container components: read route params, inject the store, pass data to `ui/`, handle outputs                                                                               | the feature's store, `ui/`, `domain/`, lower features' `index.ts` and `ui/index.ts`, `shared/`, `core/` |
| `ui/`          | Presentational components: `input()`/`output()`/`model()` only, no store, no repository, no router navigation                                                                      | `domain/`, lower features' `index.ts` (types and pure rules only) and `ui/index.ts`, `shared/`          |
| `data-access/` | `*.store.ts` (NgRx SignalStore: state, computed, methods, `resource()` loads, optimistic updates) and `*.repository.ts` (the only code that calls Supabase), row types and mappers | `domain/`, lower features' `index.ts`, `core/`, `shared/util`, the toast service of `shared/ui`         |
| `domain/`      | The feature's models (`*.model.ts`) and pure functions of its rules (validation, sorting, status rules), each function with a test                                                 | lower features' `index.ts` (types and pure rules only), `shared/util`                                   |
| `guards/`      | Functional route guards and resolvers                                                                                                                                              | the feature's store, `core/navigation`                                                                  |
| `index.ts`     | The feature's public API for other features, the shell and the app config; `ui/index.ts` is the same for components. The feature itself never imports its own `index.ts`           | the feature's `data-access/`, `domain/`, `guards/`, never `ui/` or `pages/`                             |

## Rules

1. Only `*.repository.ts` files and `core/supabase` touch the Supabase client. Stores call repositories; components never do.
2. A feature imports another feature only through its public entries, never a deep path: `index.ts` (services, guards, types, pure rules) and, where another feature renders its components, `ui/index.ts`. Pages are in no entry: only the route files in `src/app/` import them, lazily and by their path (ADR 0009).
3. Dependencies between features point one way: `board → tasks → contacts → workspaces → auth`, `summary → tasks, auth`, `notifications → tasks`, `legal` depends on nothing. No cycles. `shell` may import features' `index.ts` and `workspaces/ui` (the switcher in the header, ADR 0013); no feature imports `shell`.
   3a. Stores never call each other's reset or load methods: a store's `resource()` is keyed by the context it depends on (`currentUserId()`, or `contextKey()` of `WorkspacesStore`: user and workspace), so a sign-out or a workspace switch empties it by itself.
4. `shared/` and `core/` never import from `features/` or `shell/`.
5. Every feature's pages are lazy-loaded (`loadComponent`/`loadChildren`); a store with per-page state is provided at route level, a store with app-wide state (`auth`, the current workspace) or with data that all signed-in pages share (contacts, tasks) in root.
6. Security lives in the database (RLS, Storage policies, Edge Functions). Guards and hidden buttons are UX only.
7. The generated `database.types.ts` is the data contract; the repository maps rows to the feature's camelCase models with pure, tested mappers; components never see row types.
8. A folder past about 12 files is split by topic.

## Where does this go

1. Talks to Supabase → the feature's `*.repository.ts`
2. Holds or changes state, or orchestrates a flow (optimistic update, reload, error) → the feature's `*.store.ts`
3. A pure rule of one feature → its `domain/`, with a test
4. A pure helper with no feature knowledge → `shared/util/`
5. UI used by one feature → its `ui/`; UI with no feature knowledge used by two or more → `shared/ui/`
6. Needed by two features → the lower feature's `index.ts` (rule 3); never copy it
7. App-wide infrastructure (client, error handling, logging, i18n setup) → `core/`
8. A schema change, policy, RPC, trigger → a new file in `supabase/migrations/` (never edit a pushed migration)
9. A new folder in `features/` or a new rule → an ADR in `docs/adr/` in the same PR

## Data and security

- Every table has RLS enabled; policies per command; access is by workspace membership, `workspace_id in (select private.my_workspace_ids())` (ADR 0013); `anon` gets nothing on user data (no grant at all in `public`). Default privileges are closed for `anon` and `authenticated`: every new table, sequence and function states its grants in its migration (tested in `supabase/tests/database/`)
- A table of a workspace has `workspace_id not null` and, where it refers to another one, the workspace in the foreign key, so that rows of two workspaces cannot be joined. Every list in the app filters by the current workspace: a user may read all of theirs
- Every account owns at least one workspace and every workspace has one owner (ADR 0015). A function that changes either takes its locks in the order caller, workspace, membership or invitation, and asks for the role again once it has them (`private.require_owner`)
- A demo board is a workspace with `demo_user_id`; memberships and invitations are written only by functions that check the caller, and only an address proven by email counts for an invitation (`private.proven_email`, a row in `private.proven_addresses` written by `confirm_own_email`, ADR 0016)
- `INSERT`/`UPDATE` are granted per column; columns the database sets (`auth_user_id`, `version`, `number`, the `workspace_id` of an assignment) have no client grant, `workspace_id` of a contact or task can be inserted and never updated, and every new column gets its grant in its migration
- Every column a client can write has a `check` constraint (allowed values, the raw length or size and not only the trimmed one, jsonb shape and total size): the forms mirror the limits, the database decides; a demo board has a row quota
- Rows tied to an account are created by triggers on `auth.users` (the workspace with its member and contact on sign-up, the demo board), never by the client; trigger functions live in the unexposed schema `private`
- Server-side operations: only account deletion needs the service role (Edge Function `delete-user`, called with `supabase.functions.invoke`); everything else, including the data export (`export_my_data()` RPC), runs under RLS
- Writes that must be atomic (a task with its assignees) go through one RPC, `security invoker` unless the ADR says otherwise
- A migration with more than one statement has its own `begin` and `commit`: the Supabase CLI opens no transaction
- `security definer` functions have `set search_path = ''`, check the caller and are not executable by `anon`
- Concurrent edits: `tasks.version` with `expected_version` in the update RPCs (a mapped `conflict` error); subtasks are rows, not a jsonb array; ordering by fractional `position` keys through `move_task`
- History is written only by `security definer` triggers (`task_activity`); clients have no insert policy on it
- Files live in a private Storage bucket under `<workspace_id>/<task_id>/<file>`; the table keeps metadata only; the app shows them through signed URLs (feature 10)

## What the lint enforces

Each rule the lint enforces gets a line here with the rule name. The config is `eslint.config.js`; `npm run lint` runs it, and so do lint-staged on commit and the `ci` check.

- Recommended sets: `@eslint/js` recommended, `typescript-eslint` recommended and stylistic, `angular-eslint` `tsRecommended` (`.ts`) and `templateRecommended` + `templateAccessibility` (`.html`, inline templates through `processInlineTemplates`)
- Selectors: `@angular-eslint/component-selector` (`app-`, kebab-case), `@angular-eslint/directive-selector` (`app`, camelCase)
- OnPush default: `@angular-eslint/prefer-on-push-component-change-detection` (`Eager` only with a disable comment that says why)
- No `standalone: true`: `no-restricted-syntax` (the Angular 22 default)
- `inject()` instead of constructor injection: `@angular-eslint/prefer-inject`
- No `any`: `@typescript-eslint/no-explicit-any`
- No `console.*`: `no-console` (spec files exempt)
- Size limits ("Size limits" in `coding-standards.md`): `max-lines` 250, `max-lines-per-function` 40 (both without blank lines and comments), `complexity` 10; spec files exempt
- Every disable has a reason: `@eslint-community/eslint-comments/require-description` (`// eslint-disable-next-line <rule> -- <why, and the spec that removes it>`); a disable that suppresses nothing fails (`reportUnusedDisableDirectives: 'error'`)
- No forgotten `await` in the browser tests (`e2e/`, `playwright.config.ts`): `@typescript-eslint/no-floating-promises`, with type information from `tsconfig.e2e.json`
- Node scripts (`scripts/**/*.mjs`, the deploy path) and the tool configs in the repo root: `@eslint/js` recommended with Node globals (`globals`); `console` is allowed there (CLI output)
- Boundaries between folders (rules 1–4 and the role table): `@sheriff-arch/sheriff/dependency-rule`, `encapsulation` and `deep-import`, configured in `sheriff.config.ts` with one tag per feature and per role. A new feature needs its `feature:` line there, and a feature with public components its `componentsOf(…)` in the features that render them, or the lint fails. What Sheriff cannot see stays for the review: a `ui/` component that injects a service of another feature, and a page that a route file imports without `loadComponent`
- Only repositories use the Supabase client (rule 1): `no-restricted-imports`, and `no-restricted-syntax` for `import()`, for `@supabase/*` and `supabase-client` in `src/app`; `core/supabase`, `*.repository.ts` and specs are exempt
- Test helpers (`core/supabase/testing/`) only in specs: `no-restricted-imports`, in repositories and `core/supabase` as well
- No rule that fights Prettier: `eslint-config-prettier`, last in the config
