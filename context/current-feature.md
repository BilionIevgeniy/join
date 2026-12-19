# Current Feature: 8. Workspaces, invitations and RLS

Spec: `context/features/8.workspaces-and-rls.md`

## Status

In Progress: PR 1 (task versions) is done, PR 2 (workspaces) is next

## Goals

- `workspaces`, `workspace_members` (owner | member) and `workspace_invitations` exist; `contacts`, `tasks` and `task_contacts` carry `workspace_id`; existing rows are in a legacy workspace, demo rows in one demo workspace per visitor
- Every sign-up gets a personal workspace with the user as owner; every demo visitor gets a seeded demo workspace that the nightly cleanup removes
- RLS works on membership through a `security definer` helper; members and invitations are managed by owners only; `owner_id`, `is_demo` and the restrictive policies are gone
- RPCs: `invite_member` (same answer with or without an account), `accept_invitation`, `decline_invitation`, `leave_workspace`, `remove_member`; the task RPCs take and check the workspace
- Permission matrix `permissionsFor(role)` in `workspaces/domain`, `canX` signals in the store, an `ownerGuard`; an integration test proves that the database denies what the matrix denies
- Lost updates: `tasks.version`, `expected_version` in the update RPC, a `conflict` error; the edit dialog keeps the input and offers "reload"
- Assignees are written as a difference, not deleted and reinserted
- A member has one contact per workspace, created on accept and deleted with its assignments on leave or removal; the tasks stay
- App: feature `workspaces` (store, invitation inbox, members page, leave, switcher only with more than one workspace); every store keyed by `currentWorkspaceId()`
- Cross-workspace isolation proven by integration tests in CI; E2E: invite → accept → shared board
- `security-auditor` full audit after the merge, findings fixed

## Notes

- Dependencies 3, 6 and 7 are done. Builds on this: 29 (next), 9, 10, 14, 16, 17, 20, 26, 27
- Non-goals: creating, renaming, deleting or transferring a workspace and task numbers (29; until then the only owner cannot leave), invitation emails (26), roles beyond owner and member, billing
- Docs to update: ADR 0012 for the task version (PR 1) and a new ADR 0013 for workspaces (0005 becomes superseded, 0010 is amended by the new key), `context/project-overview.md`, `context/architecture-rules.md`, `docs/arc42-lite.md`, `docs/interview-qa.md`, the README ("Data and access" says that registered users share everything), E2E journeys
- Read first: Supabase guides on RLS (policies, helpers, performance) and database functions. Read through Context7 for this analysis

## Analysis

### Problem

A team gets a board that only its members can see, and joins it by consent. Without it every registered user reads, changes and deletes the names, emails, phone numbers and tasks of everyone else, and sign-up is open (ADR 0005).

Open questions, for the owner:

1. **Who gets the legacy workspace in production?** The spec moves the existing rows to one legacy workspace but names no owner and no members. Recommended: the author's account as the only owner, everyone else gets just a new personal workspace. Making every account a member would keep today's exposure without consent
2. **Are invitations live before email confirmation (feature 9)?** See finding 1. Recommended: build them, but accept only with a really confirmed address, which keeps them off in production until 9

### Constraints

- A migration on `main` is never edited, and it reaches production before the new app does; an open tab can hold the old bundle for hours, so a breaking change needs two releases (ADR 0006)
- Default privileges are closed: each table, column and function states its grants; an RLS helper needs `grant execute … to authenticated` (ADR 0008)
- `INSERT`/`UPDATE` are granted per column; columns the database sets have no client grant (ADR 0005)
- `security definer` functions: `search_path = ''`, check the caller, not executable by `anon` (architecture rules)
- Direction `board → tasks → contacts → workspaces → auth`; only repositories use the Supabase client; a new feature needs its line in `sheriff.config.ts` (ADR 0009)
- No store calls another store's load or reset; it is keyed by its context (rule 3a, ADR 0010)
- A demo visitor never sees real data, and the demo limits stay: 50 tasks, 50 contacts, 3 MB of files, 200 boards (migration `audit_limits_and_defaults`)
- Account deletion erases name, email and phone (GDPR); the conversion of a demo account stays refused until 9
- Budgets: 550 kB initial, 8 kB per component style; 250 lines per file; coverage limits in `vitest-base.config.mjs`
- Production is not read or written without an explicit request, so the state of its data is unknown here

### Requirements

Functional: the 13 points of the spec's Scope.

Implicit:

- **Security**: no invitation from a demo visitor (otherwise a stranger can write to any user's inbox); a limit on open invitations per workspace; `workspace_id` can be inserted but never updated by a client
- **Accessibility**: members page, inbox and switcher with native controls, labels, focus back to the trigger, results in the live region
- **GDPR**: an invitation stores the email of a person who may have no account: delete it after it is answered or expired. Members see each other's name and email from now on; the privacy policy has to say so
- **UI states**: inbox and members page with pending, empty and error with Retry; a loader while the workspace itself loads, not an empty board; removing a member and leaving ask for confirmation
- **Errors in plain words**: conflict, invitation expired or withdrawn, email already in this workspace, no longer a member
- **Tests**: pgTAP for grants and the cleanup, integration tests with a second workspace, store and component tests, E2E with two users on desktop and mobile
- **CI**: no new check; `integration` and `e2e` cover it
- **Compatibility**: the deployed bundle must survive the migration, see finding 4

Quality scenarios:

| Stimulus                                                   | Response                                          | Measure                                         | Checked by                 |
| ---------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------- | -------------------------- |
| User B asks for a row of workspace A by id                 | Nothing is read or changed                        | 0 rows for select, update, delete, every RPC    | integration                |
| A removed member, or a deleted account, uses a valid token | No access                                         | 0 rows on the next request                      | integration                |
| An owner invites an address without an account             | Same answer as with an account                    | identical status and body                       | integration                |
| Two users save the same task                               | The second gets `conflict` and keeps the input    | first save intact, form unchanged               | integration, store, E2E    |
| A user switches the workspace during a load or a save      | The old answer is dropped                         | no row of the old workspace on screen           | store tests                |
| A board with 1000 tasks is loaded                          | Membership is evaluated per statement, not by row | an init plan or hashed subplan in the `explain` | `explain` in the plan step |
| A demo visitor is cleaned up                               | The workspace goes too                            | 0 workspaces without a member                   | pgTAP                      |

### Findings

Security and data:

1. **A confirmed email proves nothing today.** `enable_confirmations` is `false`, so Auth marks every address as confirmed at sign-up. Whoever signs up with an invited address first gets into the workspace. Step 10 of the spec is only effective from feature 9 on
2. **A deleted user leaves a workspace behind.** Deleting `auth.users` (the demo cleanup, and `delete-user`, which is callable today) cascades to the membership, not to the workspace. Demo workspaces need a link to their visitor. For registered users: a sole owner with members is decided in 29, a workspace without any member has to go now
3. **Dropping `is_demo` breaks more than the policies.** `contacts_email_required`, both `_demo_has_owner` checks, the two quota triggers, `limit_demo_rows`, `seed_demo_data` and `handle_new_user` use it. The quota needs a new key: the demo workspace
4. **The old bundle cannot name a workspace.** It inserts contacts and calls `create_task_with_contacts` without one. Dropping the two columns is safe, as the app code never names them. Either the database falls back to the caller's personal workspace for one release, or the break is accepted and written down, as in feature 3
5. **Email unique per workspace can fail on existing data.** Since feature 3 a sign-up with the email of an existing contact creates a second row, so the legacy workspace may hold duplicates. The same clash comes with `accept_invitation`: the owner has often added the invitee as a contact already. Linking that contact instead of creating one keeps its assignments. Compare in lower case
6. **The email of a linked contact can be changed by its owner today** (audit L3). It has to come from `auth.users`, so the edit form must not offer it, although `toContactUpdate` always sends it

Database mechanics:

7. **The update RPC cannot raise `version` itself.** It is `security invoker`, so it would need a client grant on that column. A `before update` trigger can do it without one
8. **Moves and subtask toggles bypass the RPC.** They are direct updates, and the edit form sends the status and all subtasks back. If only the RPC counts, saving an open form silently undoes someone else's move. With a trigger that counts every update, the store has to take the new version from each move and toggle, or a user's own move makes their next edit a conflict
9. **Composite foreign keys have to replace the old ones on `task_contacts`.** They prove that task and contact share a workspace. Added next to the old keys, they make the embed `task_contacts(contact:contacts(*))` ambiguous (`PGRST201`), and the board stops loading, in the deployed app too
10. **The error of a deleted assignee may change** from `42501` to a foreign key error `23503`. `toDataError` and `deleted-assignee.test.ts` depend on the code. A duplicate email (`23505`) has no code in `DataError` yet
11. **`is_member(workspace_id)` runs once per row.** Supabase's guide prefers a function that returns the caller's workspace ids, used as `workspace_id in (select …)`, which runs once per statement. It also keeps the policy on `workspace_members` from calling itself. In `private` it needs `grant usage` on the schema, and `default_privileges.test.sql` lists every function users may call

App:

12. **Sign-in breaks with a second workspace.** `findOwnContact` uses `maybeSingle()` on `auth_user_id`; two contacts give an error, and the user cannot enter. The deployed bundle has this too. `currentUser`, the header and `applyOwnContact` assume one contact per user. `auth` is below `workspaces`, so it cannot ask which one is current. The target data model in `project-overview.md` has a `profiles` table that no spec builds: the plan has to decide whether 8 needs it
13. **RLS no longer separates what the screen shows.** Someone in two workspaces may read both, so `loadAll` in both repositories needs a filter by workspace
14. **`withUserWrites` is keyed by the user and lives in `auth`**, as are `PendingWrites` and `deletedIds`. After a switch within the same user, a late answer would land in the wrong workspace. The key has to become the workspace, so the helper has to move or take the key
15. **Names are above `workspaces` in the order.** The members page needs names from `contacts`, which `workspaces` may not import. An invitee is no member, so RLS also hides the workspace's name and the inviter from them. Both need their own read, for example an RPC
16. **`ownerGuard` meets an unloaded store.** On a deep link it runs before `MainLayout` exists, while `authGuard` relies on the app initializer. It has to wait for the memberships. Exported from `index.ts` and used in `app.routes.ts`, it also pulls the workspace store into the initial bundle: measure it
17. **A removed member sees an empty board, not an error**, because RLS returns no rows. The app has to notice the lost membership and change to another workspace
18. **There is no confirmation dialog yet**, and the kit comes with 11. Removing and leaving need one, built on the existing `ModalService`

Tests and size:

19. **Most database tests assume shared data.** `registered`, `limits`, `deleted-assignee`, `paged-load`, `demo` and `delete-user` use two unrelated users or admin inserts without a workspace; `contactOf` expects one contact per account; `seed.sql` and `auth_users.test.sql` need a workspace too. They need a helper that puts two users into one workspace, not weaker checks
20. **The feature is large for one PR**: several migrations, a new feature folder, three re-keyed stores, the conflict flow and two pages. `/feature start` should decide whether the version check and the assignee difference (7, 13 in the Scope) go first as their own PR; they do not depend on workspaces

## Agreed plan

Reviewed by `architecture-reviewer` on 2026-12-19 (OK with changes, all 15 findings taken), go from the owner on the same day. Two PRs:

**PR 1, `feature/task-versions`** (Scope 7 and 13), done, see context/feature-history.md: `tasks.version` raised by a trigger on every update; `update_task_with_contacts` with `expected_version` (`PT409`) and the assignees as a difference; the function without it stays for open tabs. App: `OwnVersions` remembers the versions of own moves and toggles, and a save steps over them from the version the form was opened with, so neither the order of answers nor a load in between matters; a save waits for the pending quick writes of its task; a typed outcome, so the form stays open on a conflict and "Reload" says that it discards the input.

**PR 2, `feature/workspaces-invitations-and-rls`** (the rest):

- Migrations: A additive (tables, helpers), B the whole cutover in one file that locks the tables first (a file runs in one transaction, checked with CLI 3.6.0), C the RPCs and the cron job. A dump of production before the merge, with the owner's permission
- Policies use `workspace_id in (select private.my_workspace_ids())` instead of `is_member()`: evaluated once per statement. `task_contacts.workspace_id` is set by a trigger from the task, without a client grant. Composite foreign keys replace the old ones; a contact with an account hangs on its membership, so leaving, removal and account deletion erase it the same way
- Open tabs with the old app keep working: `workspace_id` defaults to the caller's own workspace; dropped in 29
- Existing data: the old rows go to a workspace without members that the owner claims with one documented statement; a registered user's contact moves to their personal workspace and loses its assignments; same email merged into the oldest contact; demo users deleted; a fallback name for an account without a contact
- Invitations: sending, seeing and accepting need an address proven by email (`email_confirmed_at` and `confirmation_sent_at`), so they are off in production until 9. Spec 9 gets a way for old accounts and converted demo accounts to prove theirs, 25 for OAuth
- One name per person: a change to the own contact is copied to the other workspaces; no `profiles` table
- App: feature `workspaces`; stores keyed by user and workspace; `/members` for every member with the invitations at the top and a count in the sidebar; the shell may import `workspaces/ui` (Sheriff, rule 3, ADR 0009 amended); a background reload never removes the page
- Deviation from Scope 6: no `ownerGuard`, as 8 has no page for owners only. It comes with the first one in 29
- Accepted until 29: deleting the account of an owner with members leaves a workspace without an owner; members keep access and can leave

## Model

- Plan: opus (a new feature folder and store, a migration, RLS)
- Implementation: opus (the same row)
- architecture-reviewer: opus (the same row)

## History

Completed features are logged, oldest first, in context/feature-history.md. Read it only when you need past decisions.
