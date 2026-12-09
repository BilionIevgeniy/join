# Current Feature: Angular 22 and TypeScript 6

## Status

In Progress

## Goals

- `.nvmrc` with the Node LTS Angular 22 supports (≥ 22) and `engines` in `package.json`
- `ng update @angular/core@22 @angular/cli@22` on the branch, the result of each schematic in its own commit; the PR lists which migrations ran
- TypeScript 6.0: new errors and deprecations in `tsconfig*.json` fixed, no `ignoreDeprecations` unless a dependency forces it (with a comment)
- `@supabase/supabase-js`, `vitest`, `jsdom`, `typedoc`, `viewerjs` on versions that support Angular 22 / TS 6
- `ChangeDetectionStrategy.Eager` added by `ng update` stays (feature 5 removes it) and the PR says so
- `provideHttpClient()` removed (ADR 0001)
- `ng version` shows 22.x and TypeScript 6.0.x; `npm ci && npm run build && npm run test` green, no new warnings besides the known budget warnings
- Manual smoke check (listed in the PR): login, guest, board drag and drop, add/edit task with image, contacts CRUD

## Notes

- Non-goals: any refactor, OnPush clean-up, new APIs (Signal Forms, `resource()`), lint setup
- Tests: none new by the spec, with one exception: `src/app/core/utils/collection.utils.spec.ts`, because `npm run test` fails with "No test files found" today and the `@angular/build` unit-test builder has no option to pass with zero tests (its `schema.json`); feature 5 moves it with the utils, feature 7 adds the real suite. The manual check goes into the PR
- Vitest stays on ^4 (inside `@angular/build@22`'s range): the major is Dependabot PR #84, a task of its own after this merge (`@dependabot rebase`)
- Docs to update: `CLAUDE.md` (versions), `context/project-overview.md` (tech stack), `context/feature-history.md`
- Read first: angular.dev/update-guide, angular.dev/reference/versions, blog.ninja-squad.com/2026/06/03/what-is-new-angular-22.0, TypeScript 6.0 release notes
- Dependencies: none (first feature of the plan); feature 2 needs this one

## Analysis

### Problem

- The author gets an app on the current Angular major, so the later features (NgRx 22 in 5, Signal Forms in 15, Angular Aria in 11, `resource()`) can be built at all; doing nothing blocks the whole plan
- Non-goals as above: the upgrade changes versions and what the migrations write, nothing else
- Open questions: none that only the user can answer (see Findings for the decisions `/feature start` makes)

### Constraints

- Angular 22 peers: `typescript >=6.0 <6.1` (`@angular/compiler-cli@22.3.2`, npm), Node `^22.22.3 || ^24.15.0 || >=26.0.0` (`@angular/core@22` engines, npm)
- Angular majors only through `ng update`, never a raw version bump (README of the plan, decision 1; "Dependency updates" in `ai-interaction.md`)
- ADR 0001: no `HttpClient`, repositories wrap `supabase-js`
- ADR 0002: client-only SPA, so the SSR migration (incremental hydration) does not apply
- Budgets: initial 500 kB warn / 1 MB error, component style 8 kB warn (`angular.json`); `npm run build` must not add warnings
- No Supabase project is touched (no schema, no data)
- `strict`, `strictTemplates`, `strictInjectionParameters`, `noPropertyAccessFromIndexSignature` stay on (`coding-standards.md`)

### Requirements

- Functional: the Goals above
- Implicit:
  - Backward compatibility: the deployed app keeps working; the same features behave the same after the upgrade (the manual smoke check)
  - Tests: `npm run test` must pass, which it cannot today (Findings)
  - Docs: `CLAUDE.md`, `project-overview.md` name the new versions; `.nvmrc` is where the next person looks for Node
  - CI: none yet (feature 2); the `.nvmrc` is what the CI of feature 2 reads
- Quality scenarios:
  - A fresh clone → `nvm use && npm ci && npm run build` → succeeds with no new warning → checked by running it before the commit
  - A template with `?.` after the upgrade → shows the same text as before → checked by the manual smoke check of the three affected pages
  - `ng version` → Angular 22.x, TypeScript 6.0.x → checked by running it

### Findings

- `npm run test` fails today: there is no `*.spec.ts` in `src/`, and the Vitest builder exits with "No test files found". The acceptance criterion needs a decision in `/feature start` (a first smoke spec, or a builder option that allows zero tests)
- `tsconfig.json` uses `baseUrl: "."`, deprecated in TS 6.0: remove it and prefix the `paths` with `./` (TS 6.0 announcement)
- TS 6.0 default changes that do not bite here: `strict`, `target` (ES2022) and `module` (`preserve`) are set explicitly; `types: []` is already set in `tsconfig.app.json`, and `tsconfig.spec.json` names `vitest/globals`
- `typescript@latest` is 7.0.2: the update must pin `~6.0.3`, not take the latest
- No component sets `changeDetection` (37 components): the migration will add `ChangeDetectionStrategy.Eager` to every one (ninja-squad), which the spec says to keep
- `?.` in templates returns `undefined` instead of `null` in v22; the migration wraps such expressions in `$safeNavigationMigration()` for review: 10 uses in `add-task.html`, `signup.html`, `contacts.html`
- `provideHttpClient()` is only in `src/app/app.config.ts`; no `HttpClient`, `withFetch`, `canMatch` or `paramsInheritanceStrategy` in `src/`, so those v22 changes do not apply
- Dependencies today: `@supabase/supabase-js` 2.120.0, `jsdom` 31.0.1 and `viewerjs` 1.15.2 are the latest with no Angular/TS peer; `typedoc` 0.28.20 allows TS 6.0.x; `vitest` ^4.0.8 is inside `@angular/build@22`'s range (`^4.0.8 || ^5.0.0`), vitest 5.1.2 exists: whether to take the major is a `/feature start` decision
- Local Node is 24.22.2 (inside the range); `.nvmrc` does not exist yet
- The angular.dev update guide renders client-side and could not be read here; `/feature start` checks the 21 → 22 steps through the Angular CLI MCP server (`search_documentation`)

## Model

- Plan: opus (row 1: a framework upgrade)
- Implementation: opus (row 1: a framework upgrade)
- architecture-reviewer: opus (row 1)

## History

Completed features are logged, oldest first, in context/feature-history.md. Read it only when you need past decisions.
