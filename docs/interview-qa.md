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

## 3. Authentication

### How does "Try the demo" work without an account?

**Answer:** The button calls `signInAnonymously()`, so the visitor gets a real Supabase session with the JWT claim `is_anonymous`. A trigger on `auth.users` gives that user a "Guest" contact and a small private board. Demo rows carry `owner_id` and `is_demo`, and a restrictive RLS policy keeps them apart from real data in both directions. Before this, the guest was a fake user in memory, which forced the tables to accept requests without any session.

**Code:** `src/app/core/services/auth.service.ts`, `supabase/migrations/20261210000200_contact_from_auth_user.sql`, `supabase/migrations/20261210000300_lockdown.sql`

**Follow-ups:**

- _Can a visitor fill your database?_ No: a demo board holds at most 50 tasks, 50 contacts and 3 MB of files, at most 200 boards exist at a time, the Auth rate limit allows 30 demo sessions per hour per IP, and a nightly `pg_cron` job deletes demo users after 7 days, their rows with them.
- _Can a demo user turn into a real account?_ Not yet: `updateUser({ email })` would convert it, so a trigger refuses the flip of `is_anonymous` until feature 9 builds the conversion properly.

### Why is the contact created by a database trigger and not by the app after sign-up?

**Answer:** The old app upserted the contact on `email` from the browser, so anyone could sign up with an existing contact's email and take that row over. Now `signUp` only passes the names as metadata, and a `security definer` trigger on `auth.users` inserts a new contact for the new account, validated by check constraints. The client cannot write `auth_user_id` at all, because `INSERT` and `UPDATE` are granted per column.

**Code:** `supabase/migrations/20261210000200_contact_from_auth_user.sql`, `supabase/migrations/20261210000100_ownership_and_integrity.sql`

**Follow-ups:**

- _What if the names are invalid?_ The insert fails, so the whole sign-up fails; the form checks the same limits first, so a user only meets this through the API.
- _Why `security definer`?_ GoTrue inserts the user without a request JWT, so the function runs with its owner's rights, with `search_path = ''`, in the unexposed schema `private`, not executable by any client role.

## 4. Data flow: Supabase, repositories, stores

## 5. Components and communication

## 6. Forms and validation

## 7. Reactivity: signals, RxJS, change detection

## 8. Board: drag and drop, ordering, realtime

## 9. Loading, error and empty states

## 10. Styling, accessibility, i18n

## 11. Testing, CI and deployment

### How do you test row-level security?

**Answer:** With integration tests in Vitest against a local Supabase stack in Docker: each test signs in real users through the Auth API (an anonymous one, two registered ones, none at all) and checks what each can read and write. The same job in CI applies every migration from scratch, fails when the generated TypeScript types differ from the schema, and runs the Supabase advisors. A few pgTAP tests cover what the API cannot show, like the default privileges of a new table. A unit test with a mocked client could not prove a policy; only the database can.

**Code:** `supabase/tests/`, `vitest.integration.config.mjs`, `scripts/supabase-test-env.mjs`, `.github/workflows/ci.yml` (job `integration`)

**Follow-ups:**

- _How do the tests get the keys?_ A Vitest `globalSetup` reads them from `supabase status` and refuses any URL that is not local, so a test can never hit a hosted project.
- _How do migrations reach production?_ On merge to `main`, `migrate (dev)` then `migrate (production)` run `supabase db push`, and the app deploy waits for production, so a new app never meets an old schema.

## 12. Security: RLS, secrets, Storage

### The browser talks to Postgres directly. How is the data protected?

**Answer:** Everything is enforced in the database, because the publishable key is public. RLS is on for every table, the `anon` role has no privilege at all, registered users share non-demo rows until workspaces arrive, and demo users see only their own rows. Columns the database owns (`owner_id`, `is_demo`, `auth_user_id`) have no client grant, and every writable column has a check constraint, so a request built by hand gets the same answer as the app.

**Code:** `supabase/migrations/20261210000300_lockdown.sql`, `supabase/migrations/20261210000600_data_limits.sql`, ADR 0005

**Follow-ups:**

- _What did production allow before?_ RLS was off and `anon` held every privilege, including `TRUNCATE`; `delete-user` deleted any account whose id it was sent. Integration tests now prove each of these is closed.
- _Why check jsonb in the database?_ Subtasks and files are shared between users; without a shape check one user could store an `https` link or a malformed value that every other user's browser loads or crashes on.

### What does the `delete-user` Edge Function check?

**Answer:** It takes the caller from the verified JWT and deletes only that account; a request without a session gets 401 and any other id in the body gets 403. It is the only place that uses the service role. The account's contact goes with it through `on delete cascade`, so the person's name, email and phone are erased, while shared tasks stay.

**Code:** `supabase/functions/delete-user/index.ts`, `supabase/tests/delete-user.test.ts`

**Follow-ups:**

- _Why 403 instead of ignoring the id?_ An old browser tab still sends a contact's id; ignoring it would delete the caller by surprise.

## 13. Decisions and trade-offs

## 14. How the project was built
