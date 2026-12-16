# Security review

- Date: 2026-12-16
- Type: full audit, after feature 3 (Supabase as code and security lockdown)
- Scope: `supabase/migrations/` (seven migrations), `supabase/functions/delete-user`, `supabase/config.jsonc`, `supabase/seed.sql`, `supabase/tests/`, auth, session and file handling in `src/app`, `.github/workflows/ci.yml` and `migrate.yml`, ADRs 0005, 0006 and 0007, README "Environments"
- Method: code reading, the catalog of the local Postgres, and requests to the local stack as `anon`, a demo user and registered users. No hosted project was read or probed

## Result

The lockdown holds. `anon` has no privilege on the three tables or the two RPCs, RLS is on everywhere, demo users are isolated from registered data and from each other, the protected columns cannot be written, and `delete-user` acts only on the caller.

The main gap is availability: a demo visitor can still store far more than the quota allows. The second is a default privilege that looks revoked and is not, which matters as soon as a migration adds a function.

| Severity | Findings |
| -------- | -------- |
| Critical | 0        |
| High     | 1        |
| Medium   | 3        |
| Low      | 6        |

## Status on 2026-12-16

Published after the fixes were live in production (PR #100, migration `20261216000000_audit_limits_and_defaults.sql`). The findings below describe the state before it.

| Finding                          | Status                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| H1 size of `subtasks`            | Fixed; the same gap for titles and names padded with spaces, found while fixing it, too                           |
| M1, M2 default privileges        | Fixed ([ADR 0008](../adr/0008-closed-default-privileges.md)), tested with pgTAP                                   |
| M3 size of the account metadata  | Fixed                                                                                                             |
| L1 sign-out without a connection | Fixed                                                                                                             |
| L2 race in the demo quota        | Fixed                                                                                                             |
| L3 email of a contact            | Planned: feature 8 takes it from `auth.users` and matches invitations only against the confirmed address          |
| L4 database details on sign-up   | Fixed                                                                                                             |
| L5 password change               | Fixed in `config.jsonc`; on hosted projects a dashboard setting (README, "Environments"). The screen is feature 9 |
| L6 token after sign-out          | Planned: features 8 (membership check) and 9 (`jwt_expiry`)                                                       |

The review of the fix found four more points. Fixed with it: many demo visitors from one address (3 MB of files per board instead of 20, 200 boards in all), the quota counted compressed bytes, and a long `full_name` was copied into every row of the Auth audit log (now limited, and the log is kept for 90 days). Planned for feature 9: the length of MFA factor names.

Remaining risk: a script can use up the 200 demo boards and lock other visitors out of the demo until the cleanup. Only CAPTCHA prevents that (`context/todo-before-live.md`).

"Confirmed" means reproduced on the local stack. "By reading" means concluded from the code or the documentation.

## Critical

None.

## High

### H1. A demo visitor can fill the database through `subtasks`

`supabase/migrations/20261210000600_data_limits.sql:18` (check) and `:85` (quota trigger). Confirmed.

- **Scenario:** a demo user (one click, no account) sends `PATCH /rest/v1/tasks?id=eq.<own task>` with `{"subtasks":[{"id":"<20 MB string>","title":"x","done":true}]}`. The answer is 204 and the row holds 20,000,040 characters. The check limits the number of subtasks and the length of `title`, but not the length of `id`, extra keys, or the total size. The quota counts only `files`, and its trigger fires only on `insert or update of files`
- **Impact:** 50 tasks of this size are about 1 GB for one visitor. The test string compresses well, so it used little disk; incompressible data would be stored at close to full size (not tested). Supabase documents read-only mode at 95 % of the Free plan's 2 GB disk: then nobody can write. A registered user can do the same to a shared task, and every user's board load (`select *`) then downloads it. ADR 0005 states that one click must not be able to fill the database
- **Fix:** a new migration, after checking the existing rows against the limit:

```sql
alter table public.tasks
  add constraint tasks_subtasks_size check (octet_length(subtasks::text) <= 65536);
```

50 subtasks with 200-character titles fit, unless most titles use 4-byte characters. Also limit `id` to 64 characters in the path expression. Add tests for an oversized `id` and an oversized extra key, for a demo and a registered user.

## Medium

### M1. New functions in `public` are executable by `anon`

`supabase/migrations/20261210000300_lockdown.sql:22`. Confirmed (in a rolled-back transaction).

- **Scenario:** a later migration creates a function in `public` and forgets the `revoke`. `anon` can call it with the publishable key through `POST /rest/v1/rpc/<name>`. A probe function got the ACL `{=X/postgres,…}`, and `has_function_privilege('anon', …, 'execute')` was true
- **Why:** `alter default privileges in schema public revoke … from public` has no effect. The Postgres documentation says that per-schema defaults are added to the global ones and cannot remove the built-in `EXECUTE` for `PUBLIC`
- **Impact:** nothing is exposed today, because both RPCs have an explicit `revoke`. Features 8, 14 and 18 add RPCs, and a `security definer` one would be open to everyone. `context/architecture-rules.md:76` promises the opposite
- **Fix:**

```sql
alter default privileges for role postgres revoke execute on functions from public;
```

Add an integration test that lists the functions in `public` that `anon` may execute and expects none.

### M2. New tables give `authenticated` every privilege

`supabase/migrations/20261210000300_lockdown.sql:20`. Confirmed (in a rolled-back transaction).

- **Scenario:** a later migration adds a table. `authenticated`, which includes demo users, gets `SELECT, INSERT, UPDATE, DELETE, TRUNCATE` on all its columns by default. If the migration forgets RLS, any demo visitor reads and writes the table. If it has RLS but relies on column grants, a client can write `workspace_id` or the author column, because the table-level grant is already there
- **Why:** the defaults were revoked only from `anon`. The rule "every new column needs its own grant" therefore holds for the existing tables, not for new ones
- **Impact:** nothing is exposed today. Features 8, 10, 16, 17 and 21 add about ten tables
- **Fix:**

```sql
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from authenticated;
```

Each new table and RPC then states its grants.

### M3. A demo visitor can grow its Auth metadata without a visible limit

`supabase/migrations/20261210000600_data_limits.sql:52` (the quota covers `public` only). Confirmed.

- **Scenario:** a demo user calls `PUT /auth/v1/user` with `{"data":{"k0":"<900 KB>"}}`, then `k1`, `k2` and so on. Auth merges the keys: four calls left 3.6 MB in `raw_user_meta_data`. A single 5 MB request is refused (413), but the total was not limited in the test
- **Impact:** the same as H1, through a table that the quota does not see. The hosted Auth version and its rate limits may differ
- **Fix:** a trigger on `auth.users`, like the existing conversion block:

```sql
create function private.limit_user_metadata() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if octet_length(new.raw_user_meta_data::text) > 8192 then
    raise exception 'The user metadata is too large' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_user_metadata() from public, anon, authenticated;
create trigger on_auth_user_metadata_size
  before insert or update on auth.users
  for each row execute function private.limit_user_metadata();
```

## Low

### L1. Sign-out reports success when the session is still stored

`src/app/core/services/auth.service.ts:121`. By reading (auth-js 2.120.0).

- **Scenario:** on a shared computer the user signs out while offline or during an Auth outage. `signOut()` returns `{ error }` and does not throw; with the default scope `global` it returns before removing the local session. The app ignores `error`, clears its signals and shows "You have been signed out". The next person reloads the page and is signed in as that user
- **Fix:** check `error`, and on failure call `signOut({ scope: 'local' })`, which removes the stored session before it sends the request. Add a unit test. The other session gaps (`onAuthStateChange`, sign-out across tabs) are already in feature 9

### L2. Parallel requests pass the demo quota

`supabase/migrations/20261210000600_data_limits.sql:72`. Confirmed.

- **Scenario:** a demo user sends 150 `create_task_with_contacts` calls at once and ends with 52 tasks instead of 50: each transaction counts before the others commit. The 20 MB file limit uses the same pattern
- **Impact:** small here; the overshoot depends on how many transactions run in parallel
- **Fix:** take a lock per visitor at the start of `limit_demo_rows`: `perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));`

### L3. A contact can carry another person's name and email

`supabase/migrations/20261210000300_lockdown.sql:26`. Confirmed.

- **Scenario:** registered user A updates their own contact to B's first name and email. The answer is 200, and everyone sees two accounts with the same identity. Email confirmation is off in the local config, so the sign-up email is unverified there too
- **Impact:** misleading assignments today. It becomes serious if feature 8 matches invitations by `contacts.email`
- **Fix:** for a contact with `auth_user_id`, take `email` from `auth.users` in a trigger and refuse client changes. In feature 8, match invitations only against the confirmed `auth.users.email`

### L4. A failed sign-up returns database internals

`supabase/migrations/20261210000200_contact_from_auth_user.sql:126`. Confirmed.

- **Scenario:** `POST /auth/v1/signup` with `first_name: "<b>"` returns 500 with the table name, the constraint name and `Failing row contains (…)`. The values are the caller's own, so no other user's data leaks
- **Fix:** check the name length and markup in `handle_new_user` before the insert, and raise a plain message

### L5. A session alone is enough to change the password

`supabase/config.jsonc:263` and `README.md:73`. Confirmed locally.

- **Scenario:** someone with a stolen access token, or at an unlocked browser, calls `PUT /auth/v1/user` with a new password and takes the account over for good. The current password is not asked for. The README checklist for the hosted projects does not mention this setting
- **Fix:** with feature 9, turn on `secure_password_change` (and consider `require_current_password`), and add it to the README checklist

### L6. An access token outlives sign-out

`supabase/functions/delete-user/index.ts:60` and the RLS policies. Confirmed for sign-out; by reading for account deletion.

- **Scenario:** after a global sign-out the old access token still read `contacts` (200). Supabase access tokens stay valid until they expire (`jwt_expiry`, one hour). The policies on shared rows do not check that the user exists, so a deleted account should keep reading and writing shared data for the same time
- **Fix:** accept it and write it down in the ADR of feature 9, or shorten `jwt_expiry`. The membership check of feature 8 closes it for deleted accounts, because the membership row is gone

## Accepted risks

Known before this audit, listed without a new rating:

- Registered users share all non-demo data until feature 8 (ADR 0005). This covers integrity as well as confidentiality: one `DELETE /rest/v1/tasks?id=not.is.null` from any registered user removes every shared task, with no history to restore it from. ADR 0005 names only confidentiality and could say this too
- The preview Vercel token can deploy to production (ADR 0006)
- No CAPTCHA, and no storage quota for registered users (`context/todo-before-live.md`)
- `Access-Control-Allow-Origin: *` on `delete-user`: the function needs a bearer token and uses no cookies
- Default privileges of `supabase_admin` in `public`

Already planned: security headers and a CSP (feature 19). `scripts/prepare-vercel-output.mjs` sets only `Cache-Control` today.

## Checked without findings

- **RLS and grants:** RLS on all three tables; per-command policies with `with check` on writes; restrictive demo policy on `contacts` and `tasks`; assignments follow the RLS of both ends; a registered user could not assign a demo contact, and the answer does not reveal whether a task id exists
- **Functions:** RPCs are `security invoker`; definer functions live in `private`, have `search_path = ''` and no client `EXECUTE`; no dynamic SQL
- **Triggers on `auth.users`:** names are validated by the table checks; converting a demo user is refused
- **Cleanup job:** active, limited to anonymous users older than 7 days
- **`delete-user`:** takes the account from the verified token, refuses other ids (by reading)
- **Storage and GraphQL:** no buckets, creating one as a demo user is refused; `pg_graphql` is not enabled locally
- **App:** no secret key in `src/`; the config guard and the deploy script accept only publishable keys; no `bypassSecurityTrust…`; the image viewer escapes file names; uploads are checked in the form and in the database
- **CI:** actions pinned by commit, `contents: read` by default, `persist-credentials: false`, the Supabase token only in the step that migrates, no hosted credentials in the pull request checks

## Test gaps

- No test for the size of `subtasks` (H1), default privileges (M1, M2), metadata size (M3) or parallel quota use (L2)
- No test runs the cleanup statement against an old and a recent demo user
- No test that a demo user cannot update or delete a registered user's contact by id

## Not verified

- The hosted projects: their auth settings, rate limits, data and whether their schema matches the migrations
- GitHub settings: environment protection rules, the ruleset on `main`, the scopes of the tokens
- `delete-user` at runtime: the local Edge Runtime was stopped
- The integration test suite was read, not run
- `.env*` files and `.claude/settings.json` were not read

## Side effect on the local stack

A probe deleted data in the local development database. An unfiltered `DELETE` on `tasks` as a registered user was sent with `Prefer: tx=rollback`, which the local stack does not honour, so it was committed. All non-demo tasks, the four seeded ones included, and their assignments are gone. No hosted project was touched.

The probes also left two registered test users (last name "Audit"), a demo user with 48 extra tasks, and a second demo user with 3.6 MB of metadata. `npm run db:reset` restores the seed and removes all of this, along with any other local data.
