# Current Feature: Tooling, CI, deploy and runtime config

Spec: `context/features/2.tooling-ci-deploy.md`

## Status

In Progress

## Goals

- README rewritten: what JOIN is, live demo link, stack (Angular + Supabase, no NestJS), scripts, links to `docs/arc42-lite.md` and `context/ai-interaction.md`
- TypeDoc removed: `out/`, `typedoc.json`, the `docs` script and the dependency; `out/` in `.gitignore`
- ESLint via `ng add angular-eslint` (flat `eslint.config.js`): recommended TS + template rules, template accessibility rules, `no-console` (except tests), size limits from "Size limits", a rule against `ChangeDetectionStrategy.Eager` without a disable comment; every finding fixed or disabled with a reason; `npm run lint`
- Prettier: `format`, `format:check`, `.prettierignore`; one sweep commit, its hash in `.git-blame-ignore-revs`; `.vscode/settings.json` and `extensions.json` committed
- Scripts `typecheck` (app and spec tsconfig, `--noEmit`) and `lint:dup` (jscpd report, not a gate)
- Runtime config: one build for every environment; `config.json` per deploy context (Supabase URL and publishable key, Sentry DSN, environment name, version) loaded with `HttpClient` by `provideAppInitializer`, validated against a typed schema, exposed as `APP_CONFIG` before the Supabase client is created; a failed load shows a static error page; `environment.ts` keeps only build-time flags; ADR; `.env.example`
- husky + lint-staged (Prettier and ESLint on staged files) + commitlint (conventional commits)
- `.github/workflows/ci.yml`, job `ci` on PR and push to `main`: `npm ci`, `format:check`, `lint`, `lint:styles`, `typecheck`, `test`, `build`; npm cache; concurrency cancels old PR runs; `permissions: contents: read`
- Deploy: static host chosen in the plan (EU data location and free PR previews decide), ADR; SPA fallback; `main` → production, each PR → preview URL; `build:filezilla` and `public/.htaccess` removed
- `ci` added as a required check to the ruleset `main: PR only` once green on the PR
- Version: commit SHA written into `config.json` at deploy time, shown in an "About" line on the help page (Sentry release in 13)
- Acceptance: `npm run format:check && npm run lint && npm run typecheck && npm run test && npm run build` green locally and in CI; a PR shows `ci` and a preview URL; a merge to `main` deploys production; README matches the code

## Notes

- Non-goals: module boundaries in the lint (5), tests (4, 7), CSP and headers (19), release automation (decision 7 in the plan README), Sentry itself (13)
- Dependencies: needs 1 (done). Feature 3 needs this one (CI, runtime config)
- Docs to update: `CLAUDE.md` (commands), `README.md`, `context/ai-interaction.md` (required checks), `context/architecture-rules.md` ("What the lint enforces"), `context/coding-standards.md` if a limit changes, ADRs for the host and the runtime config, `docs/arc42-lite.md` (deployment)
- Read first: angular-eslint README (flat config, template a11y rules), husky, commitlint, GitHub Actions and rulesets, `provideAppInitializer`, the chosen host's docs on SPA fallback and previews

## Analysis

### Problem

The author and any reviewer get code whose consistency, correctness and deployability are checked by machines on every PR, and one artifact that runs in every environment. Without this, every later feature (3 needs CI and runtime config) runs on manual checks and a manual FTP upload, and the README describes a backend that does not exist.

Non-goals: see Notes. Open questions: the static host (a vendor choice) and whether a hosted Supabase `dev` project already exists for previews (decision 8).

### Constraints

- ADR 0001 (Supabase as backend), ADR 0002 (client-only SPA, no SSR): the deploy is static files with SPA fallback
- Production Supabase project is never changed (CLAUDE.md); previews must point at `dev`, not `prod`
- The publishable key may sit in `config.json`; the service-role key never (CLAUDE.md)
- Ruleset `main: PR only` exists; `ci` becomes required only after it has run green on the PR (ai-interaction.md, "Required checks")
- Budgets in `angular.json` must not warn (CLAUDE.md); component style budget 8 kB
- Size limits and code quality rules from `coding-standards.md` become lint rules; a changed limit is written there
- Commits: conventional, no AI attribution (ai-interaction.md)
- `npm run test` must stay green (vitest 5.1.2, 1 spec today)
- Node 24 (`.nvmrc`, `engines ^24.15.0`), npm 11.14.1 (`packageManager`): CI uses the same

### Requirements

Functional: the Goals above.

Implicit:

- Security: no secret in the repo, logs or URLs; deploy tokens only as GitHub secrets set with `gh secret set` from a local env file; workflow `permissions: contents: read` (deploy job only what it needs); `config.json` holds only public values
- Accessibility: the template a11y lint rules turn BFSG checks into a gate; the static error page for a failed config load has a heading, plain text and a reload link
- Errors in plain words: the config-failure page says the app could not start and offers reload, no stack trace
- UI states: the app shows nothing half-initialised while the config loads (initializer blocks bootstrap)
- Tests: the config loader and its schema validation (valid, missing field, network error) get unit tests; the CI runs the existing suite
- Docs and instructions: see Notes; `.env.example` for what CI and the host need; CLAUDE.md commands list
- CI and required checks: `ci` job, then required on `main`; `ai-interaction.md` changes in the same commit
- Backward compatibility: the live FTP deploy keeps working until the new host serves production; the `config.json` must not be cached by the host (it is not content-hashed)

Quality scenarios:

- A PR with an unformatted file → `ci` fails at `format:check` → red check, merge blocked → GitHub ruleset
- A component with `ChangeDetectionStrategy.Eager` and no disable comment → `npm run lint` errors → lint fails locally and in CI → ESLint rule
- `config.json` missing or invalid → app shows the static error page instead of a blank screen → within the initializer, before the Supabase client exists → unit test of the loader + manual check
- The same build deployed to preview and production → each talks to its own Supabase project → `config.json` differs, `dist/` is identical → deploy workflow
- Two pushes to one PR in a row → the first CI run is cancelled → one run per PR head → workflow `concurrency`

### Findings

- **Initializer order**: `SupabaseService` creates the client in its constructor from `@env/environment` (`src/app/core/services/supabase.service.ts:13`), and `app.config.ts` already has a `provideAppInitializer` that injects `AuthService` → `SupabaseService`. A second, independent config initializer would not run first: the client would be built before the config is loaded. The config load and the session restore must be chained (or the client provided through a token factory that reads `APP_CONFIG` after the config is loaded). To be traced in the plan
- **37 components** use `ChangeDetectionStrategy.Eager` (added by `ng update` in feature 1; decision 4 removes them in feature 6). The new lint rule means 37 disable comments, each with a reason that names spec 6
- **Size limits are already exceeded**: `components/add-task/add-task.ts` 375 lines, `core/services/modal.service.ts` 269 lines (limit 250); max-lines-per-function and complexity not measured yet. These get a disable with a reason that names spec 5/6, or a split — decided in the plan
- **6 `console.*` calls** in `src/` outside specs; the logger comes in feature 13. Disable with a reason naming spec 13, or a minimal logger now — decided in the plan
- **Prettier** is already installed (3.10.2) with `.prettierrc`; 18 files are not formatted today → the sweep commit is real
- **`.vscode/` is in `.gitignore`**: committing `settings.json` and `extensions.json` needs `!.vscode/settings.json` and `!.vscode/extensions.json`
- **TypeDoc**: 148 files under `out/` are tracked; `typedoc` in devDependencies; `docs` script
- **Deploy today**: `build:filezilla` with `--base-href /angular-projects/join/` and `public/.htaccess` (tracked); the new host serves from `/`
- **No `HttpClient` yet**: `provideHttpClient(withFetch())` is added for the config load (its first use, as the spec says)
- **Only one environment file**, no `fileReplacements`: `environment.ts` today holds the dev project URL and publishable key; after the change it keeps only build-time flags
- **Local dev needs a `config.json` too**: either a committed `public/config.json` for the dev project or a generated, gitignored one — decided in the plan
- **tsconfig paths** still the course aliases (`@components/*`, `@env/*`, `@shared/*` → `components/shared`); unchanged here (feature 5), but `@env/*` loses most of its use
- **Repo is public**; ruleset `main: PR only` exists; `.github/dependabot.yml` exists, no workflow yet
- **Spec's own model line** says implementation Sonnet; the project table ("a change to a lint rule") says Opus — the table wins (below)

### Plan (agreed, architecture-reviewer: OK with changes, all 11 findings taken)

- Owner decisions: host Vercel (the existing project and `join.ievgenbilion.de`), deployed from GitHub Actions with the Git integration disconnected; no PR previews until feature 3 (only one Supabase project, the live one); FTP dropped; Supabase Auth Site URL and redirect URLs set by the owner to `https://join.ievgenbilion.de` (+ `http://localhost:4200/**`)
- Runtime config, option A: `main.ts` loads `config.json` with `fetch` before `bootstrapApplication` and provides `APP_CONFIG` as a value (app initializers run in parallel, so a separate initializer could not precede the Supabase client). Option B (one chained initializer with `HttpClient`) rejected for its ordering rule. ADR 0003
- Production builds contain no `config.json`; development builds map `config/local/config.json`; the deploy writes it last and fails if one exists; `parseAppConfig` rejects localhost outside `local`; 10 s timeout
- Vercel Build Output API: `no-cache` header route before the filesystem phase; SPA fallback only for paths without an extension (old chunks get a 404); secrets in the GitHub environment `production`; post-deploy check on the live domain. ADR 0004
- Prettier sweep before ESLint (line counts); `reportUnusedDisableDirectives`; every disable names the spec that removes it (6 `Eager`, 11 dropdowns/backdrops, 13 `console`, 14 task card, 15 `add-task.ts` size), with a Scope line in those specs
- commitlint also in `ci` over the PR's commits

### Found work (own commits)

- `standalone: true` in 35 files removed, banned by `no-restricted-syntax`
- Build budget warnings: the image viewer is deferred (`@defer`, −43 kB initial); the initial budget is 550 kB (Angular + Supabase client leave no room under 500 kB); the `add-task.scss` component budget warning (11.2 / 8 kB) stays until the form split of feature 15 (Scope line there)
- `docs/architecture.md` in the start and cleanup skills → `docs/arc42-lite.md`

## Model

- Plan: opus — row 1, "a change to a lint rule" (new ESLint config, runtime config in `core/`, a deploy pipeline)
- Implementation: opus — row 1, "a change to a lint rule"; the spec's own "Sonnet" line is overruled by the table in `context/ai-interaction.md`
- architecture-reviewer: opus — every row

## History

Completed features are logged, oldest first, in context/feature-history.md. Read it only when you need past decisions.
