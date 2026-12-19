# JOIN — Interview Q&A

Questions an interviewer is likely to ask about JOIN, with short answers that match the current code. `/feature complete` adds 3–5 entries per feature ("Interview Q&A" in `.claude/skills/feature/actions/complete.md`); a feature that changes how something works updates the entry that describes it, so no answer describes code that is gone.

Entries are grouped by how the app works, not by feature.

## Entry format

```markdown
### How is the runtime configuration loaded before the app starts?

**Answer:** Two to four plain sentences, the way you would say it out loud: what happens, and why this way and not the obvious alternative.

**Code:** `src/main.ts`, `src/app/core/config/load-app-config.ts`

**Follow-ups:**

- _Why not an app initializer?_ One or two sentences.
- _What happens if config.json is missing?_ One or two sentences.
```

A snippet of up to 10 lines may follow **Code:** when the answer depends on it.

## 1. Startup and configuration

## 2. Routing, layouts and guards

### Why do the public pages have their own layout?

**Answer:** The legal pages used to sit in the main layout, which loads all tasks and contacts when it starts, so a visitor without an account triggered requests for data they may not see. Now two layouts split the routes: the public one for login, sign-up, help and the legal pages loads nothing, and the main one holds only guarded pages. One route has one layout, so signed-in users see the legal pages in the public layout too. The price is that coming back creates the main layout again and reloads the board.

**Code:** `src/app/app.routes.ts`, `src/app/shell/public-layout/public-layout.ts`, `src/app/shell/main-layout/main-layout.ts`, `e2e/public-pages.spec.ts`

**Follow-ups:**

- _How does the back button know whether there is a page to go back to?_ It asks `navigation.canGoBack` of the Navigation API and otherwise opens the start page. The router's `previousNavigation` is also set after a browser Back, when nothing is left behind you.
- _What broke when the layout started to be destroyed?_ The dialog service lives in the root injector and outlives the layout, so an open dialog kept the page locked behind browser Forward. The layout now dismisses it in `onDestroy`.

## 3. Authentication

### How does "Try the demo" work without an account?

**Answer:** The button calls `signInAnonymously()`, so the visitor gets a real Supabase session with the JWT claim `is_anonymous`. A trigger on `auth.users` gives that user a workspace of their own with a "Guest" contact and a small board. It is a workspace like any other, so the same policies keep it apart from everybody else; `demo_user_id` only marks it for the limits and the cleanup. Before this, the guest was a fake user in memory, which forced the tables to accept requests without any session.

**Code:** `src/app/features/auth/data-access/auth.repository.ts`, `supabase/migrations/20261220000100_workspace_data.sql`, `supabase/tests/demo.test.ts`

**Follow-ups:**

- _Can a visitor fill your database?_ No: a demo board holds at most 50 tasks, 50 contacts and 3 MB of files, at most 200 boards exist at a time, the Auth rate limit allows 30 demo sessions per hour per IP, and a nightly `pg_cron` job deletes demo users after 7 days, their rows with them.
- _Can a demo user turn into a real account?_ Not yet: `updateUser({ email })` would convert it, so a trigger refuses the flip of `is_anonymous` until feature 9 builds the conversion properly.

### Why are the workspace and the contact created by a trigger and not by the app after sign-up?

**Answer:** The old app upserted the contact on `email` from the browser, so anyone could sign up with an existing contact's email and take that row over. Now `signUp` only passes the names as metadata, and a `security definer` trigger on `auth.users` creates the workspace, the membership and the contact with the account in one transaction, so no account is ever without them. The client cannot write `auth_user_id` at all, because `INSERT` and `UPDATE` are granted per column.

**Code:** `supabase/migrations/20261220000100_workspace_data.sql` (`handle_new_user`, `add_member`)

**Follow-ups:**

- _What if the names are invalid?_ The insert fails, so the whole sign-up fails; the form checks the same limits first, so a user only meets this through the API.
- _Why `security definer`?_ GoTrue inserts the user without a request JWT, so the function runs with its owner's rights, with `search_path = ''`, in the unexposed schema `private`, not executable by any client role.

## 4. Data flow: Supabase, repositories, stores

### What happens to the loaded data when a user signs out or switches the workspace?

**Answer:** The stores of a workspace load through a `resource()` whose parameter is a key made of the user and the workspace, and their entities are linked to that resource. When the key changes, the running load is cancelled and the lists are empty at the next read, without anybody calling `reset()`. Before, the auth service cleared the other services, which made auth depend on every feature with data. A write that is still running remembers its key, and its answer is dropped when that is no longer the current one. RLS cannot help there, because the rows were fetched with the first user's token.

**Code:** `src/app/core/state/with-linked-entities.ts`, `src/app/features/auth/data-access/with-session.ts`, `src/app/features/auth/data-access/with-user-writes.ts`

**Follow-ups:**

- _Why not an `effect()` that clears the data?_ An effect runs later, so there is a moment with the new user and the old data. A `linkedSignal` is already reset at the first read.
- _Why the user in the key, and not only the workspace?_ Two people who use the same browser can be in the same workspace. The second one must not get a half-finished change of the first.
- _And in a second tab?_ That tab does not notice yet and keeps showing the old data, until feature 9 listens to the auth events. Its requests already use the new session, so the database still decides what it gets.
- _Why does the auth repository read the `contacts` table itself?_ It needs only the user's own row. Going through the contacts feature would be a cycle, since contacts depends on auth.

### How does the board load more than the 1000 rows the server returns?

**Answer:** PostgREST answers at most `max_rows` rows and cuts the rest without an error, so the board used to show only the first 1000 tasks. The repositories load in keyset pages: each page asks for rows with an id after the last one it got, ordered by id, and the load ends on an empty page. Keyset instead of offset, because a row deleted during the load would shift an offset and hide another row; an empty page instead of a short one, because a project with a lower `max_rows` returns short pages that are not the last.

**Code:** `src/app/shared/util/fetch-all-pages.ts`, `src/app/features/tasks/data-access/task.repository.ts`, `supabase/tests/paged-load.test.ts`

**Follow-ups:**

- _What does that cost?_ One extra small request per list on every load, which buys not having to trust the server's limit.
- _Then the cards come in id order?_ Yes, random for UUIDs, so each column sorts oldest first on the client until feature 14 adds a position.

### Why a repository between the store and Supabase?

**Answer:** The repository is the only code that knows Supabase. It turns rows like `first_name` into models like `firstName` and turns every error into one type with a code from a closed list, such as `gone` or `demo-quota`. The store and the components never see a column name or a raw error, so a schema change ends in the mapper. The generated database types are the contract, so after a migration the compiler shows which mapper no longer fits.

**Code:** `src/app/features/tasks/data-access/task.repository.ts`, `src/app/features/tasks/data-access/task.mapper.ts`, `src/app/core/supabase/to-data-error.ts`, ADR 0011

**Follow-ups:**

- _Why a plain class and an injection token, not `@Injectable`?_ The integration tests create the repository with their own client, without Angular's injector, and a store test replaces the token with a fake.
- _How do you keep the rule?_ ESLint forbids importing the Supabase client anywhere but in repositories and `core/supabase`.

### How does the loaded list get into the store without an effect?

**Answer:** NgRx's `withEntities` holds plain state, so an `effect()` would have to copy every load into it and clear it for the next user. I wrote a small store feature that has the same shape but is built from `linkedSignal`. A load replaces the list, a new user empties it, and in between the normal NgRx updaters change it for a move or an edit. It depends only on the user id and the loaded value, because any other signal would throw the local changes away.

**Code:** `src/app/core/state/with-linked-entities.ts`, `src/app/features/contacts/data-access/contacts.store.ts`, ADR 0010

**Follow-ups:**

- _What happens when a load fails?_ `resource.value()` throws in the error state, so the feature asks `hasValue()` first. A failed first load leaves an empty list, and a failed reload keeps the old one.
- _Did it have a trap?_ Yes: a `linkedSignal` is lazy, so a list nobody had read yet was lost when its reload failed. The review found it; `reload()` now reads the list first, and a test covers it.

## 5. Components and communication

## 6. Forms and validation

## 7. Reactivity: signals, RxJS, change detection

### What does OnPush change when the app is already zoneless?

**Answer:** Zoneless decides when Angular checks the page: after a signal read in a template changes, an input changes or a template event fires. OnPush decides which components are checked: only those marked by one of these, not the whole tree. It works because everything the templates show comes from signals or inputs, or from a reactive form that changes inside template events. I moved the components over one commit at a time, with the browser tests after each.

**Code:** `src/app/shell/main-layout/main-layout.ts`, `src/app/features/board/ui/board-column/board-column.ts`

**Follow-ups:**

- _What would break under OnPush?_ A plain field that the template reads and a timer changes: nothing marks the component, so the page shows the old value.
- _How do components opened by the modal service update?_ It passes values with `setInput`, which marks an OnPush component.

## 8. Board: drag and drop, ordering, realtime

### How does an optimistic move roll back when it fails?

**Answer:** The card moves at once and the write runs in the background. A failure does not put the old value back on its own, because a later move of the same task may still be pending or may already have saved. A small registry counts the writes per task and field; when the last one has answered, the field shows the newest value the server is known to hold, or the value before the first write if none saved. Newest means the highest version of the task, which the database raises with every change. A write that changed no row means someone else deleted the task, so it leaves the board with a message instead of a false success.

**Code:** `src/app/features/tasks/data-access/pending-writes.ts`, `src/app/features/tasks/data-access/with-quick-writes.ts`

**Follow-ups:**

- _Why not read the task again after a failure?_ The usual failure is a lost connection, and then that read fails too.
- _What if a full load finishes after the move?_ Its row may be older than the move. The version tells: a row with an older version keeps the own move on top, a newer one already contains it and whatever others changed since. A clock in the browser was the first solution, and it could show an old column with a new version.
- _What stays open?_ A task created or deleted while a load runs can be missing or come back until the next load.

### Two people edit the same task. What happens to the first save?

**Answer:** It stays. Every task has a version that a database trigger raises with each change, and the edit form saves only over the version it was opened with. If someone has changed the task since, the database refuses the save with HTTP 409, and the form stays open with the input and offers to load the current version. This is optimistic locking. A real lock would need a timeout and a way to break it when someone closes the laptop, and last write wins loses data without anyone noticing.

**Code:** `supabase/migrations/20261219000000_task_versions.sql`, `src/app/features/tasks/data-access/tasks.store.ts` (`update`), `e2e/edit-conflict.spec.ts`, ADR 0012

**Follow-ups:**

- _Can two saves at the same moment both pass?_ No. The function locks the row before it compares the version, so the second one waits and then sees the new version.
- _Why no merge or "save mine anyway"?_ The form sends every field, so that button would undo a change the user has not seen. Merging field by field is possible, but conflicts are rare in a small team.
- _Is a move checked too?_ No, the last move wins. It raises the version, so an open form notices it.

### Why is ticking a subtask and then saving the form not a conflict with yourself?

**Answer:** The tick raises the version in the database, so a plain comparison would refuse the save. The app remembers the versions its own quick writes answered with. A save first waits for the ones still on their way, and then steps from the opened version over own versions only. At the first version somebody else made it stops, so the database refuses the save, which is right.

**Code:** `src/app/features/tasks/data-access/own-versions.ts`, `src/app/features/tasks/data-access/own-versions.spec.ts`

**Follow-ups:**

- _Why not just take the version of the last answer?_ If Ben changed the task between two of my ticks, the last answer contains his change, and I would overwrite it without having seen it.
- _And the same user in a second tab?_ Counts as someone else: that tab has its own memory, and its form shows old data too.

### Why does a trigger raise the version and not the save function?

**Answer:** The save function is not the only writer: moves and subtask ticks update the table directly, and an open form has to notice them. The function also runs with the rights of the caller, so it could only write the column if every client could, and then a client could forge the version. The trigger needs no grant.

**Code:** `supabase/migrations/20261219000000_task_versions.sql`, `supabase/tests/task-versions.test.ts`

**Follow-ups:**

- _What do tabs with the old app do after the release?_ They call the function without a version, which stays until feature 29 and saves unchecked, as before.
- _Why are the assignees written as a difference?_ Deleting and inserting all of them would look like new assignments on every save to the activity log and the notifications that come later.

## 9. Loading, error and empty states

### Where do you show an error, in a toast or in the form?

**Answer:** In the form, when a form was refused: the message stands above the button until the user changes the input or tries again. A toast is for an action without a form. I learned that from a wrong password: the toast was there, but for three seconds in a corner, and whoever looked at the keyboard saw nothing. Toasts now also wait longer for errors and stay while the pointer or the focus is on them.

**Code:** `src/app/shared/ui/form-error/form-error.ts`, `src/app/shared/ui/toast/toast/toast.ts`, `e2e/auth.spec.ts`

**Follow-ups:**

- _How does a screen reader get it?_ The alert region is in the page before the message, so the change is read out.
- _Do you log a wrong password?_ No. A refusal the app knows by its code is an answer to the user; only unexpected errors go to the log.

### What happens when a save fails?

**Answer:** The form stays open with everything the user typed and a toast says why, so they can try again. That needed two changes: the layout used to replace the page with a loader for every request, which destroyed the form, so the loader now covers the first load only and a save shows "Saving…" on its button; and the dialogs close only when the store reports success, and the success message waits until the dialog has closed. When the create RPC committed but reading the task back failed, the save still counts as done, built from the row the RPC returned, so a second click cannot create the task twice.

**Code:** `src/app/shell/main-layout/main-layout.ts`, `src/app/features/board/pages/board-page.ts`, `src/app/features/tasks/data-access/task.repository.ts`, `e2e/failed-save.spec.ts`

**Follow-ups:**

- _How do you test it?_ A browser journey answers the write with HTTP 500, checks that the input is still there, then saves again and proves by a reload that there is exactly one row.
- _And if the answer is lost although the server saved?_ Then a retry creates a duplicate; an idempotency key in feature 13 closes that.

## 10. Styling, accessibility, i18n

## 11. Testing, CI and deployment

### What do you unit-test in Angular, and how?

**Answer:** Each layer at its own seam. Pure rules are plain functions with plain tests, a repository runs against a fake network, a store gets a fake repository, a guard runs in an injection context, and a component is rendered and used like a user would. What only the database or a browser can prove stays out: row-level security is an integration test, a whole journey is Playwright. So a red test says which layer broke.

**Code:** `src/app/shared/util/form-validators.spec.ts`, `src/app/features/tasks/data-access/tasks.store.spec.ts`, `src/app/features/auth/guards/create-auth-guard.spec.ts`

**Follow-ups:**

- _How do you test a guard?_ `TestBed.runInInjectionContext` calls it with a fake auth store and the real router; the result is `true` or a `UrlTree`, and the test compares its URL.
- _How do you know that a test can fail?_ I break the code on purpose and look at which test goes red, for example by deleting the check against a second click.

### Why Testing Library and not only TestBed?

**Answer:** It finds elements by role and label, the way a user or a screen reader does, so a test survives a refactoring of the class and fails when a control has no name. Testing Library still uses TestBed underneath. Writing the tests this way found real defects: the toasts had no live region, and the priority icon had the same text for every level. Setting fields through `componentInstance` would have missed both.

**Code:** `src/app/features/tasks/ui/task-form/task-form.spec.ts`, `src/app/shared/ui/toast/toast-container/toast-container.spec.ts`

**Follow-ups:**

- _What is different in a zoneless app?_ Nothing runs change detection for the test. After a user event Angular has rendered; after a signal the test sets itself, it waits with `await fixture.whenStable()`. `fakeAsync` needs Zone.js, so timers are faked with Vitest.
- _How do you set inputs?_ With `inputBinding` and a signal, so the test changes an input the way a parent component does.

### How do you test a repository without a database?

**Answer:** With the real Supabase client and a fake `fetch` that records each request and gives a prepared answer. The test checks the path, the filters and the body the server would get, so a forgotten `.eq('id', id)` on an update fails. Imitating the query builder instead would repeat its chain of methods in every test and prove little. The price is that the tests know the request format of PostgREST.

**Code:** `src/app/core/supabase/testing/fake-supabase.ts`, `src/app/features/contacts/data-access/contact.repository.spec.ts`

**Follow-ups:**

- _Why are retries switched off in the fake?_ The client repeats a failed read for several seconds; the test wants the first answer.
- _Can the fake end up in the app?_ A lint rule lets only spec files import it.

### What does your coverage limit protect, and what not?

**Answer:** The folders with rules and data access have a limit, about 95 percent of the lines; the CI check fails below it, and a file without a test counts as zero. Components have no limit: there a number invites tests that render and check nothing. Coverage only says that a line ran, not that anything checked it, so it finds forgotten code but does not prove quality.

**Code:** `vitest-base.config.mjs`, `angular.json` (target `test`), `.github/workflows/ci.yml` (job `ci`)

**Follow-ups:**

- _Why an own Vitest config?_ The Angular builder has only one limit for everything; per folder it has to come from the Vitest config. The list of measured files stays in `angular.json`, because the builder has to add its bundles to it.
- _Why not 100 percent?_ The last lines are often ones that cannot fail, and tests for them cost upkeep without finding anything.

### How do you test row-level security?

**Answer:** With integration tests in Vitest against a local Supabase stack in Docker: each test signs in real users through the Auth API (an anonymous one, two registered ones, none at all) and checks what each can read and write. The same job in CI applies every migration from scratch, fails when the generated TypeScript types differ from the schema, and runs the Supabase advisors. A few pgTAP tests cover what the API cannot show, like the default privileges of a new table. A unit test with a mocked client could not prove a policy; only the database can.

**Code:** `supabase/tests/`, `vitest.integration.config.mjs`, `scripts/supabase-test-env.mjs`, `.github/workflows/ci.yml` (job `integration`)

**Follow-ups:**

- _How do the tests get the keys?_ A Vitest `globalSetup` reads them from `supabase status` and refuses any URL that is not local, so a test can never hit a hosted project.
- _How do migrations reach production?_ On merge to `main`, `migrate (dev)` then `migrate (production)` run `supabase db push`, and the app deploy waits for production, so a new app never meets an old schema.

### What do your browser tests cover, and what do they not?

**Answer:** Four journeys in Playwright, each on desktop and on a phone layout: sign up, out and in again, the demo, the life of a task, and the life of a contact. They run the production build against a local Supabase stack, so the form, the API, the policies and the database work together for real, without mocks. Rules of one layer stay in cheaper tests: access rights in the integration tests, pure functions in unit tests.

**Code:** `playwright.config.ts`, `e2e/`, `angular.json` (configuration `e2e`)

**Follow-ups:**

- _Is it the same build you deploy?_ The same source and production settings, compiled again with a local `config.json` next to it. Testing the exact files would need an own static server that repeats the host's routing.
- _Did they find anything?_ Yes, on the first run: `/signup` opened directly stayed blank, because the state of the intro animation started as "playing" and only the login page ended it.

### How do you keep browser tests from becoming flaky?

**Answer:** Each test signs up its own user and looks for its own rows by a unique text, so tests run in parallel on a shared board. There are no fixed sleeps and no retries, because a retry turns a race green instead of showing it. A write waits for the server's answer and is then proven by a reload, since moving a task changes the screen before the server confirms. A lint rule with type information catches a forgotten `await`.

**Code:** `e2e/support/wait-for-write.ts`, `e2e/support/wait-for-form.ts`, `e2e/support/test-data.ts`, `eslint.config.js`

**Follow-ups:**

- _Give an example of a race you fixed._ Playwright filled a field a few milliseconds before Angular's first change detection, which then wrote the empty initial value over it. The helper waits for a button that is rendered in the same pass; after that, 90 repeated runs passed.
- _How do you test that something was deleted?_ The test first waits for another row of the same list. Otherwise "not visible" is also true for a list that has not loaded.

### How do you refactor safely?

**Answer:** Before moving every file into feature folders I wrote browser tests of the main journeys. The compiler finds broken imports, but not changed behaviour. The tests use roles and labels, what a user perceives, and not CSS classes or file structure, so they survive the move. The `e2e` check is required, so a pull request that breaks a journey cannot be merged, and on `main` the migrations and the deploy wait for it.

**Code:** `e2e/*.spec.ts`, `.github/workflows/ci.yml` (job `e2e`)

**Follow-ups:**

- _What if an element has no accessible name?_ Then the app gets one instead of a test id: that is how the board columns became named regions and each card's move button got its task's title.
- _Why Playwright and not Cypress?_ It drives desktop and mobile layouts in parallel without a paid service, waits by itself, and its trace shows every step, the DOM and the network of a failed CI run.

### How do you test code that depends on the time?

**Answer:** Code that needs "now" asks the `CLOCK` token, and a pure rule gets the date as a parameter, so a test simply sets it. Due dates are plain `YYYY-MM-DD` strings without a time zone. That fixed a real bug: `new Date('2026-12-20')` is midnight in UTC, so west of it the summary showed December 19. The test runs the page in the time zones of New York and Berlin.

**Code:** `src/app/core/time/clock.ts`, `src/app/core/time/inject-today.ts`, `src/app/shared/ui/long-date/long-date-pipe.ts`, `src/app/features/summary/pages/summary-page.spec.ts`

**Follow-ups:**

- _What happens at midnight in an open tab?_ `injectToday()` is a signal that looks at the clock once a minute, so the next deadline moves on. A timer until midnight would stand still while the laptop sleeps.
- _Why not Angular's `DatePipe`?_ It put 12 kB into the initial bundle for two dates; a pipe of a few lines around `Intl` does the same.

## 12. Security: RLS, secrets, Storage

### The browser talks to Postgres directly. How is the data protected?

**Answer:** Everything is enforced in the database, because the publishable key is public. RLS is on for every table, the `anon` role has no privilege at all, and everybody else reaches only the workspaces they are a member of. Columns the database owns (`auth_user_id`, `version`) have no client grant, the workspace of a row can be set and never changed, and every writable column has a check constraint, so a request built by hand gets the same answer as the app.

**Code:** `supabase/migrations/20261220000100_workspace_data.sql`, `supabase/migrations/20261210000600_data_limits.sql`, ADR 0013

**Follow-ups:**

- _What did production allow before?_ RLS was off and `anon` held every privilege, including `TRUNCATE`; `delete-user` deleted any account whose id it was sent. Integration tests now prove each of these is closed.
- _Why check jsonb in the database?_ Subtasks and files are shared between users; without a shape check one user could store an `https` link or a malformed value that every other user's browser loads or crashes on.

### How do you build multi-tenancy with row-level security?

**Answer:** Every contact, task and assignment has a `workspace_id`, and all policies ask the same question: is this workspace in the list of workspaces the caller is a member of? That list comes from a `security definer` function without an argument, so Postgres evaluates it once per statement and not for every row. The foreign keys of an assignment contain the workspace too, so a task cannot get an assignee from another one, even if a policy had a mistake. The integration tests try each read, write and function with a second user and the real ids.

**Code:** `supabase/migrations/20261220000100_workspace_data.sql`, `supabase/tests/workspace-data.test.ts`, ADR 0013

**Follow-ups:**

- _Why not put the role into the JWT?_ The token stays valid for up to an hour after a change. The membership row is read with each request, so a removed member is out at once.
- _Is RLS enough for what the page shows?_ No. A member of two workspaces may read both, so every list also filters by the current one.
- _What does a removed member see?_ Empty lists, as RLS gives no error. The app loads the memberships again when the tab becomes visible, opens another workspace and says why.

### How does an invitation work, and what keeps strangers out?

**Answer:** The owner enters an email address, and the owner of that address accepts; nobody is added without consent. The answer to the inviter is always the same, so it does not tell who has an account. The address has to be proven by a mail. While email confirmation is off, Supabase marks every address as confirmed, so whoever registers an invited address first would get in. I check that a confirmation mail was really sent, and until that feature exists, inviting is refused in production.

**Code:** `supabase/migrations/20261220000200_invitations.sql`, `supabase/tests/invitations.test.ts`, `src/app/features/workspaces/`

**Follow-ups:**

- _Why can nobody read the invitations table?_ It holds addresses of people who may not know JOIN. Functions give the invitee the two names they need and nothing else, and a nightly job deletes old rows.
- _The owner had already added that person as a contact. What now?_ Accepting links that contact to the account, so its tasks stay assigned.
- _What if someone accepts twice at the same moment?_ The first update locks the invitation and changes its status, the second finds no open one.

### How did you move live data into the new model?

**Answer:** In one migration file with its own transaction, because the Supabase CLI opens none: production has either the old rules or the new ones. I rehearsed it on prepared bad data, such as two contacts with the same address or an account without a contact, and rolled it back. Old shared data has no clear owner, so it went to a workspace without members that nobody can see until its owner is named by hand. Giving it to everybody would have kept the leak.

**Code:** `supabase/migrations/20261220000100_workspace_data.sql`, README ("Data and access")

**Follow-ups:**

- _What about browser tabs with the old app?_ They name no workspace, so a column default fills in the user's own one. The browser tests of the old app ran green against the new schema.
- _How do you limit the downtime?_ The lock waits at most 15 seconds and then gives up without having changed anything.

### What does the `delete-user` Edge Function check?

**Answer:** It takes the caller from the verified JWT and deletes only that account; a request without a session gets 401 and any other id in the body gets 403. It is the only place that uses the service role. The memberships go with the account, and with each membership the person's contact, so name, email and phone are erased while the tasks of a shared workspace stay. A workspace without another member is deleted with everything in it.

**Code:** `supabase/functions/delete-user/index.ts`, `supabase/tests/delete-user.test.ts`

**Follow-ups:**

- _Why 403 instead of ignoring the id?_ An old browser tab still sends a contact's id; ignoring it would delete the caller by surprise.

## 13. Decisions and trade-offs

### How is the app structured, and why by feature?

**Answer:** Code that changes together lives together: each feature has its own folder, and inside it four roles. Pages connect data and components, `ui` only displays and emits, `data-access` holds the state and talks to Supabase, and `domain` has the types and pure rules. Features depend on each other in one direction, from board to tasks to contacts to workspaces to auth. The old structure by file type spread one feature over four folders and had no boundary to check.

**Code:** `src/app/features/`, `context/architecture-rules.md`, `docs/adr/0009-feature-folders-and-sheriff.md`

**Follow-ups:**

- _Why not Nx?_ Its libraries and cached builds pay off with several apps or teams. This is one app and one deployable, so folders with lint rules give the same boundaries for less configuration.
- _Why does the tasks feature have two public files?_ The bundler keeps everything behind one `index.ts` in the same chunk. With one file, every signed-in page would download the task form.

### Why NgRx SignalStore, and not signal services or the classic Store?

**Answer:** I started with services, and the task service grew to 369 lines: it called Supabase, held a hand-written map, rolled back and showed messages. SignalStore gives state, computed values and methods one shape, has updaters for lists, and lets me split a store into features such as the quick moves. The classic Store with actions and effects pays off when many parts react to one event; here one page calls one method, so it would only add files.

**Code:** `src/app/features/tasks/data-access/tasks.store.ts`, `src/app/features/tasks/data-access/with-quick-writes.ts`, ADR 0010

**Follow-ups:**

- _Where are the stores provided?_ In root, because all signed-in pages share tasks and contacts. A route provider would not end with the page anyway: by default the router keeps the injector.
- _Why does the auth store have no `resource()`?_ Signing in is a command, not a load. The store returns the result and the page decides where to go.

### How do you enforce the boundaries between features?

**Answer:** With Sheriff, an ESLint plugin: every folder gets tags for its feature and its role, and a config says which tag may import which. A deep import, a wrong direction or a shared component that imports a feature fails the lint, locally on commit and in CI. I proved it with fifteen deliberate violations, and that was worth it: in a first test the obvious configuration let a deep import into another feature's `domain` folder through.

**Code:** `sheriff.config.ts`, `eslint.config.js`

**Follow-ups:**

- _What can it not see?_ Single files, npm packages and injection. Plain ESLint rules keep the Supabase client to the repositories, and a component that injects another feature's service is left to the code review.
- _What happens with a new feature?_ The lint fails until the feature has its own line in the config, so its dependencies are a conscious decision.

## 14. How the project was built
