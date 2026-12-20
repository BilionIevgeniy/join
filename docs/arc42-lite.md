# JOIN in one page (arc42-lite)

A short architecture description in the [arc42](https://arc42.org/) shape, with the sections that help a newcomer: 1 goals, 3 context, 5 building blocks, 6 runtime, 7 deployment, 8 concepts, 9 decisions. It is the single newcomer document; each feature that changes the structure updates it in the same PR.

## 1. Introduction and goals

JOIN is a Kanban board for small teams (see `context/project-overview.md`). What the architecture has to deliver, in order:

1. **A user sees only the data of their workspaces** — enforced by Postgres RLS, proven by integration tests, never by the Angular code alone
2. **A newcomer or an AI assistant knows where code goes** — feature folders with fixed roles, boundaries checked by the lint (`context/architecture-rules.md`)
3. **Accessible and usable on desktop and phone** — WCAG 2.1 AA (BFSG), drag and drop with a keyboard alternative
4. **Every change is checked before it reaches users** — lint, unit, integration and E2E tests in CI, previews per PR

## 3. Context and scope

```mermaid
flowchart LR
  user([Team member / demo visitor<br/>in a browser])
  spa[JOIN<br/>Angular SPA, static hosting]
  user --> spa
  spa --> auth[Supabase Auth]
  spa --> db[(Supabase Postgres<br/>RLS, RPCs)]
  spa --> storage[Supabase Storage<br/>private bucket]
  spa --> fn[Edge Functions<br/>delete account]
  spa -.-> rt[Supabase Realtime]
  spa -.-> sentry[Sentry EU]
```

Solid lines exist today (Storage from feature 10), dashed lines are planned (Realtime: feature 20, Sentry: feature 13). The browser talks to Supabase directly with the public publishable key; there is no own backend server ([ADR 0001](adr/0001-supabase-as-backend.md)).

## 5. Building block view

The layout (the rules are in `context/architecture-rules.md`, the reasons in [ADR 0009](adr/0009-feature-folders-and-sheriff.md)). A store holds the state of a feature, a repository is the only code that calls Supabase ([ADR 0010](adr/0010-signalstore-keyed-by-user.md), [ADR 0011](adr/0011-data-contract-repositories-and-dates.md)):

```text
app.routes.ts ─ lazy routes ─▶ features/*/pages   (containers)
                                   │ inject
                                   ▼
                             features/*/data-access/*.store.ts   (NgRx SignalStore, resource())
                                   │ call
                                   ▼
                             features/*/data-access/*.repository.ts ─▶ core/supabase ─▶ Supabase
pages ─ inputs/outputs ─▶ features/*/ui, shared/ui   (presentational)
```

Around the features: `core/` (Supabase client, configuration, route paths, the clock, the store feature that links entities to a resource), `shared/ui` and `shared/util` (no feature knowledge) and `shell/` with two layouts. `PublicLayout` serves the login, sign-up, help and the legal pages and loads no data; `MainLayout` serves the signed-in pages with the sidebar, the header and the app-wide dialog. Features depend on each other in one direction (`board → tasks → contacts → workspaces → auth`) and only through their `index.ts` or `ui/index.ts`; Sheriff checks this in `npm run lint`.

| Feature         | Owns                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------ |
| `auth`          | session, sign-in/up, demo (anonymous) sign-in, password reset, account deletion, guards    |
| `workspaces`    | workspaces, members, invitations, the current workspace                                    |
| `contacts`      | the contacts of a workspace                                                                |
| `tasks`         | tasks, subtasks, assignees, labels, files, comments and activity; the task form and detail |
| `board`         | the Kanban view, drag and drop, search                                                     |
| `summary`       | the dashboard                                                                              |
| `notifications` | in-app notifications, the header bell (feature 21)                                         |
| `legal`         | legal notice, privacy policy, help, accessibility statement                                |

## 6. Runtime view

Today: on startup `main.ts` loads and validates `config.json` (a failure shows a static error page), then starts Angular with `APP_CONFIG`; `provideAppInitializer` restores the session (a session whose contact is gone is dropped on the device); "Guest log in" signs in anonymously, and a trigger on `auth.users` creates a demo workspace with the Guest contact and a small board, as it creates a workspace and a contact for every sign-up; `AuthStore` then has a `currentUserId`, and the login page opens the summary. `MainLayout` injects the stores: `WorkspacesStore` loads the memberships by that id and opens the last used workspace, then `ContactsStore` and `TasksStore` load by user and workspace. No key means no request and an empty store, another key cancels the running load (the public pages use `PublicLayout` and load nothing). Coming back from a public page loads both again.

A change goes page → store → repository. Creating or editing a task calls one RPC (task and assignees in one transaction) and reads that task back; the store shows an error itself, and the page shows the success once its dialog has closed. Moving a task or toggling a subtask updates the screen first and rolls back on error; a load that finishes meanwhile does not undo it. Saving the edit form names the version of the task the user has seen; when someone else has changed it since, the database refuses the save and the form stays open with the input ([ADR 0012](adr/0012-task-version-against-lost-updates.md)). An answer that arrives after another user has signed in is dropped.

**Sign-up, confirmation and reset**: without a session after the sign-up, the app shows "Check your inbox". The link of the mail opens `confirm-email` with a one-time token in the fragment; the form there asks for the password, calls `verifyOtp` on a second client that lives in memory, sets that password (somebody else may have registered the address first), then calls `confirm_own_email()`, which notes in `private.proven_addresses` that the owner of the mailbox opened the link. "Forgot password" works the same way and also signs the account out on every device. Neither signs anyone in to the app; both end at the login ([ADR 0016](adr/0016-mail-links-and-proven-addresses.md)).

**Session in every tab**: `AuthStore` follows `onAuthStateChange`. When the session ends or becomes another account's, in any tab or on the server, `currentUserId` is `null`, the stores keyed by it are empty, and `watchSession` in the main layout opens the login, which leads back to the page that was open. `authGuard` does the same for a deep link (`returnUrl`, checked to be a path of the app).

**Invitation**: the owner enters an address on the members page; `invite_member` checks the owner and writes the invitation, with the same answer whether an account exists or not. The invitee sees it under Members (`my_invitations` matches the address they have proven by email), and `accept_invitation` creates the membership and their contact in one transaction; the app opens the new workspace. Removing a member or leaving deletes the membership, and the contact with it; the next request of that person finds nothing, and their app returns to another workspace when it loads the memberships again ([ADR 0013](adr/0013-workspaces-invitations-and-membership.md)).

**Ownership**: the settings page of a workspace is for its owner; `ownerGuard` waits for the memberships before it answers. Handing over and deleting go through `transfer_ownership` and `delete_workspace`, which give the caller a new, empty workspace when they owned no other one, as an account without a workspace could not sign in. The app opens that one at once; the members of a deleted workspace are moved on and told when they come back to the tab ([ADR 0015](adr/0015-one-owner-and-task-numbers.md)).

The flows of later features (uploads to Storage, realtime) are added here by the feature that builds them.

## 7. Deployment view

- **Pull request**: the GitHub Actions job `ci` runs commitlint, `format:check`, `lint`, `lint:styles`, `typecheck`, `test:ci` (unit tests with coverage limits) and `build`; `integration` starts a local Supabase stack in Docker, applies every migration, checks the generated types and the Supabase advisors and runs the pgTAP and integration tests; `e2e` runs the user journeys in a browser (Playwright, desktop and mobile) against its own local stack; all three are required checks on `main`. `preview` deploys the build of `ci` as a Vercel preview with the `dev` Supabase project and posts the URL on the pull request ([ADR 0006](adr/0006-environments-previews-and-migrations.md))
- **Merge to `main`**: `ci`, `integration` and `e2e` run again; `migrate (dev)` then `migrate (production)` push new migrations and deploy the Edge Functions (`supabase db push`); then the job `deploy` (GitHub environment `production`) turns that same build into a Vercel Build Output directory with the production `config.json` (`scripts/prepare-vercel-output.mjs`), deploys it with `vercel deploy --prebuilt --prod` and checks `https://join.ievgenbilion.de` serves the new version ([ADR 0004](adr/0004-static-host-vercel.md))
- **Hosting**: Vercel serves the static files; app routes fall back to `index.html`, a missing file is a 404, `config.json` is never cached. The data lives in the Supabase project `join` (eu-west-1); previews use the project `join-dev`
- **Locally**: `npm run db:start` (Supabase in Docker) and `npm start`; the dev server serves `config/local/config.json` as `config.json`

## 8. Cross-cutting concepts

- **State**: signals; feature stores (NgRx SignalStore) keyed by the user and the workspace; `computed` for everything derived
- **Configuration**: one build for every environment; `config.json` per deploy context, loaded before bootstrap into `APP_CONFIG` ([ADR 0003](adr/0003-runtime-configuration.md))
- **Data contract**: generated DB types, mapped to camelCase domain models next to the repositories
- **Concurrency**: the edit form saves only over the `version` it was opened with ([ADR 0012](adr/0012-task-version-against-lost-updates.md)); later subtasks as rows, fractional ordering, activity by triggers (features 10, 14, 17)
- **Task numbers**: a trigger takes `#42` from a counter on the workspace; addresses keep the uuid ([ADR 0015](adr/0015-one-owner-and-task-numbers.md))
- **UI kit**: design tokens and CDK/Aria-based components with harnesses (feature 11)
- **Errors**: repositories map Supabase errors to typed errors; stores expose error state; a global `ErrorHandler` reports the unexpected (feature 13)
- **Security**: RLS on every table, Storage policies, Edge Functions verify the caller; the client holds only the publishable key
- **Accessibility**: native elements, CDK a11y, lint rules for templates, axe in tests
- **Testing**: see "Testing" in `context/coding-standards.md`

## 9. Architecture decisions

See [adr/README.md](adr/README.md).
