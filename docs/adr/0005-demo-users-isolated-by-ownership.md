# 0005. Demo users isolated by ownership until workspaces

- Status: superseded by [0013](0013-workspaces-invitations-and-membership.md)
- Date: 2026-12-10

## Context

Before feature 3 the "Guest log in" was a fake user in memory without a Supabase session, so the tables had to accept the `anon` role, and with it anyone who holds the public publishable key: RLS was off and `anon` held every privilege, `TRUNCATE` included. Feature 3 replaces the fake guest with an anonymous Supabase session (`signInAnonymously()`), and locks `anon` out.

An anonymous user uses the same Postgres role, `authenticated`, as a registered one; only the JWT claim `is_anonymous` tells them apart. Workspaces, which will scope every row by membership, come in feature 8. Until then every signed-in user sees all rows, so a demo visitor would see the names, emails and phone numbers of the registered users — personal data shown to strangers (GDPR).

## Options

1. **Shared data for every signed-in user**, anonymous ones included (the plan's spec). Simplest; demo visitors see and can change real users' data.
2. **Demo rows owned by their visitor**: `contacts` and `tasks` get `owner_id` (the anonymous user, `on delete cascade`) and `is_demo`; a restrictive policy keeps the two worlds apart; each visitor gets a private demo board from a trigger at sign-in.
3. **A demo workspace now**: build the workspace model of feature 8 early, only for demo users.

## Decision

Option 2. It keeps real data away from demo sessions with two columns and one restrictive policy per table, and needs nothing of feature 8. Option 1 leaks personal data to anyone who presses a button. Option 3 would build half of feature 8 without its invitations and permissions, and then rebuild it.

Rules that follow:

- Only demo rows have an owner. A registered user's rows stay unowned and shared: deleting an account must never take shared tasks with it
- `owner_id` and `is_demo` are set by column defaults (from the JWT) for API writes, and explicitly by the `auth.users` trigger, which runs without a JWT. Clients cannot write them, nor `auth_user_id`: `INSERT`/`UPDATE` are granted per column, so every new column needs its own grant in its migration
- The restrictive policy `is_demo = is_anonymous` is on every table that holds user data
- A nightly `pg_cron` job deletes anonymous users older than 7 days; their rows go with them
- Every value a client can write has a limit in the database (lengths, allowed values, the shape of the jsonb columns, images only as data URLs), and a demo board holds at most 50 tasks and 50 contacts: one click must not be able to fill the database, and no user can plant a link or a malformed value in shared data
- A contact is deleted with its account (`auth_user_id … on delete cascade`): its name, email and phone go, shared tasks stay

## Consequences

- **Not a confidentiality boundary for registered users.** Sign-up is open, and every registered user sees all registered data until feature 8. The isolation protects real data from demo sessions and demo sessions from each other, nothing more
- **Feature 8** maps the demo rows to a demo workspace per visitor and drops `owner_id` and `is_demo` (in the Scope of spec 8)
- **Feature 9** converts an anonymous user to a permanent account. After the conversion the JWT says `is_anonymous = false`, so the restrictive policy would hide the user's own demo rows from them, and they would have no non-demo contact: the conversion must flip `is_demo` on their rows, clear `owner_id`, and give the account a real contact (an `on update of is_anonymous` trigger; in the Scope of spec 9). Until then the conversion is refused in the database: `enable_manual_linking` only gates `linkIdentity`, while `auth.updateUser({ email })` converts an anonymous user at once, so the trigger `private.refuse_demo_conversion` blocks the flip of `is_anonymous` (proven by a test)
- Integration tests prove each rule (`supabase/tests/demo.test.ts`, `registered.test.ts`)
