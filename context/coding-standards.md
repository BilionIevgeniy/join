# Coding Standards

Rules for every line of JOIN. Check Angular APIs against the installed version ("Checking APIs" in `context/ai-interaction.md`).

## TypeScript

- `strict` stays on (with `strictTemplates`, `strictInjectionParameters`, `noPropertyAccessFromIndexSignature`)
- No `any`; use `unknown` and narrow. Errors in `catch` are `unknown`
- The generated `database.types.ts` (`Row`/`Insert`/`Update`) is the data contract; domain models are camelCase types in `domain/*.model.ts`, mapped by pure, tested mappers next to the repository in `data-access/`; snake_case and `Json` never leave `data-access/` (ADR 0011)
- Dates without time are `date` columns and plain `YYYY-MM-DD` strings in the model, compared as text; "now" comes from the `CLOCK` token and today's date from `injectToday()` (`core/time`), never `new Date()` in domain code (a pure function takes `today` or `now` as a parameter); a template shows a date with the `longDate` pipe, not with Angular's `DatePipe` (12 kB in the initial bundle)
- Prefer `type` unions and `as const` objects over `enum` for new code
- Path aliases (`@core/*`, `@shared/*`, `@features/*`) instead of long relative paths; another feature only through `@features/<name>` (its `index.ts`) or `@features/<name>/ui` (its public components)

## Angular

- Angular 22: standalone by default (never write `standalone: true`), zoneless, OnPush is the default change detection. `ChangeDetectionStrategy.Eager` only with a comment saying why
- File naming of the Angular style guide (v20+): hyphenated names that match the main identifier (`board-page.ts`, `task.store.ts`, `task.repository.ts`), no `.component` suffix; one concept per file; no generic names like `utils.ts`, `helpers.ts`, `common.ts` (name a helper file by what it does: `group-by-letter.ts`, `compress-image.ts`); a component's `.ts`, `.html` and `.scss` share the base name and folder
- `inject()` instead of constructor injection
- `input()`, `input.required()`, `output()`, `model()`; `viewChild()`/`contentChild()`; `host: {}` in the decorator instead of `@HostListener`/`@HostBinding`
- Built-in control flow (`@if`, `@for` with a stable `track`, `@switch`, `@let`), `@defer` for heavy or rare UI
- Class and style bindings (`[class.x]`, `[style.x]`) instead of `ngClass`/`ngStyle`
- No method calls that do work in templates: derive with `computed()`
- `NgOptimizedImage` for images with known size

## Signals and state

- State is signals. Derive with `computed()`; a writable value that resets when its source changes is `linkedSignal()`
- `effect()` only for side effects outside the signal graph (DOM, storage, logging, a third-party widget), never to copy one signal into another
- Feature state lives in an NgRx SignalStore in the feature's `data-access/` (`withState`, `withComputed`, `withMethods`); a loaded list uses `withLinkedEntities` (`core/state/`) with the NgRx entity updaters, keyed by its context, and writes go through `withUserWrites` (ADR 0010). A member that only the store itself uses starts with `_`
- A repository is a plain class with the Supabase client in its constructor, and an `InjectionToken` (`TASK_REPOSITORY`) that creates it (ADR 0011)
- RxJS only where it fits better (event streams, debounce of input): bridge with `toSignal`/`toObservable`; every `subscribe` ends with `takeUntilDestroyed()`
- Optimistic updates only where the rollback is cheap and the result is known (moving a task, toggling a subtask); not where the server decides the data (ids, dates)

## Forms

- Signal Forms (`@angular/forms/signals`) from feature 15; until then the existing Reactive Forms stay, and a new form is not started in Reactive Forms
- Validation rules live in a schema next to the form or in `domain/` when shared; messages in plain words next to the field
- A custom input (priority buttons, contact picker, file picker) is a form control, not a component with its own hidden state

## Naming

- Components: PascalCase class without suffix (`BoardPage`, `TaskCard`), selector `app-kebab-case`
- Stores `XStore` (`tasks.store.ts`), repositories `XRepository`, guards `xGuard`, pure functions camelCase verbs
- Booleans start with `is`, `has`, `can`; event outputs are past-tense or verbs (`saved`, `closed`, `taskMoved`)

## Styling

- SCSS with BEM (`block__element--modifier`), one stylesheet per component; colors, spacing, radii and type only through the design tokens (CSS custom properties in `src/styles/tokens/`, three layers: primitive → semantic → component; feature 11)
- UI building blocks come from the kit in `shared/ui` (feature 11); a feature does not build its own button, dialog, menu or dropdown
- No inline styles; no `::ng-deep`; `ViewEncapsulation.None` only for a shell that renders foreign DOM, with a comment
- Component style budget: 8 kB (angular.json); a bigger stylesheet is split into child components
- Font sizes ≥ 16px for body text, ≥ 14px for small print

## UI/UX

- Feedback at once: a button that starts a request shows its pending state and is disabled until the result, so it cannot be sent twice
- A refused form says why inside the form, above its button (`app-form-error`), until the user corrects the input or tries again; a toast is for an action without a form and never the only place of a form's error
- Every state a feature adds (pending, empty, error, success, refused) is looked at in the browser on desktop and on a phone before the review, not only tested
- A toast never runs ahead of the screen: "created" shows when the dialog has closed and the item is visible
- Destructive actions ask for confirmation; Undo where it is cheap
- No layout shift: skeletons mirror the size of the content
- Every list has an empty state and an error state with Retry
- Errors in plain words; the form with the user's input stays open so they can retry
- Exit animations finish before the navigation they lead to

## Accessibility

Target WCAG 2.1 AA (BFSG). Checked by the template lint rules (feature 2), axe in tests (feature 14) and the `ui-reviewer` agent.

- Native elements first: a click target is a `<button>` or `<a>`, never a `<div (click)>`
- Every form field has a label; every icon-only button an `aria-label`
- Dialogs: `role="dialog"`, `aria-modal`, a title, focus trapped inside, Esc closes, focus returns to the trigger (CDK a11y)
- Drag and drop always has a keyboard alternative (the "move to" menu)
- Toasts in a live region; color is never the only indicator; visible focus everywhere

## Error handling

- Repositories throw a `DataError` with a code from a closed list, made by `toDataError()` (`core/supabase`); stores catch, roll back, show the error and expose a load error; the page shows the success, once the dialog has closed
- The global `ErrorHandler` (feature 13) logs unexpected errors through the logger (and Sentry); no `console.*` outside the logger
- User-facing messages come from one place (a message map per feature, i18n keys from feature 22), never raw Supabase messages

## Size limits

Enforced by ESLint from feature 2 (`max-lines`, `max-lines-per-function`, `complexity`); tests and generated files are exempt.

| What                  | Limit                                                   |
| --------------------- | ------------------------------------------------------- |
| File (TS)             | 250 lines                                               |
| Function / method     | 40 lines                                                |
| Cyclomatic complexity | 10                                                      |
| Template              | about 150 lines; split into child components above that |

## Testing

- Unit and component tests with Vitest (Angular CLI `ng test`), colocated as `[name].spec.ts`
- Pure functions (`domain/`, `shared/util`): plain tests, no TestBed (`form-validators.spec.ts`)
- Repositories: the real Supabase client over a fake network, `fakeSupabase(...answers)` from `core/supabase/testing`; check the path, the filters and the body of the request, not headers or the whole URL (`contact.repository.spec.ts`)
- Stores: TestBed with a fake repository; test state transitions, optimistic update and rollback, error state (`tasks.store.spec.ts`)
- Components: Angular Testing Library (`render`, `screen`, `userEvent`), testing what the user sees and does; zoneless: `await fixture.whenStable()`, no `fakeAsync` (`task-form.spec.ts`)
  - `render` comes from `@testing-library/angular/zoneless`; inputs and outputs are `bindings`, a changing input is a signal
  - Elements by role and label; a control without a name gets one in the app. Not through `componentInstance`
  - After `await userEvent…` the page is rendered; after a signal the test sets itself, `await fixture.whenStable()`; for an answer that comes later, `findBy…` or `vi.waitFor`
  - From feature 11 on, a kit component is operated through its CDK `ComponentHarness`
- Guards and resolvers: `TestBed.runInInjectionContext` (`create-auth-guard.spec.ts`)
- The spec files share one environment: whoever stubs a global, spies on a prototype or uses fake timers undoes it in `afterEach` (`vi.unstubAllGlobals()`, `vi.restoreAllMocks()`, `vi.useRealTimers()`). Fake timers together with rendering need `{ shouldAdvanceTime: true }`
- Database, what the API cannot show (`npm run test:db`, pgTAP in `supabase/tests/database/`): default privileges, cron jobs, states only an old row can have
- Database (`npm run test:integration`): every RLS policy, RPC and Storage policy that guards user data has a test against the local Supabase with a second user/workspace
- End-to-end (`npm run test:e2e`, Playwright, `e2e/*.spec.ts`, helpers in `e2e/support/`): the journeys of every page and route a feature changes, on desktop and mobile, against the local Supabase
  - Each test signs up its own user and looks for its own rows by a unique text; it never counts rows (the board is shared). The demo only where the demo is the subject (30 sessions per hour)
  - Locators by role and label; a control without an accessible name gets one in the app, not a `data-testid` in the test
  - Before the first `fill` in a form, `waitForForm`: Angular writes the initial values a moment after the form appears
  - No fixed sleeps and no retries: a write goes through `waitForWrite` and is proven by a reload. Before a test says that a row is gone, it waits for another row of the same list
- Coverage limits for `data-access/`, `domain/`, `guards/` and `shared/util/` in `vitest-base.config.mjs`, checked by `npm run test:ci`; a file without a test counts as 0 %. Never delete or skip a test, or lower a limit, to get green

## Code quality

- No commented-out code, no unused imports or variables, no `console.*` outside the logger
- Every `TODO` names the spec in `context/features/plan/` that holds the work
- Prettier formats everything (`npm run format:check` in CI from feature 2); Stylelint for SCSS
- markdownlint runs only in the IDE; `context/.markdownlint.jsonc` relaxes MD013, MD029 and MD034 for specs
