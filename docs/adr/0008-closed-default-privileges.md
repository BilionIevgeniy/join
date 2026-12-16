# 0008. New database objects are closed for client roles

- Status: accepted
- Date: 2026-12-16

## Context

Supabase grants every new table, sequence and function in `public` to `anon` and `authenticated` by default, and leaves the protection to RLS. The lockdown of feature 3 took the defaults away from `anon` only, and its revoke for functions had no effect: Postgres lets `PUBLIC` execute every new function, and a default privilege set for one schema is added to that and cannot remove it. Features 8 to 21 add about ten tables and several RPCs; one forgotten line in one of them would open it to every signed-in user, demo visitors included.

## Options

1. **Keep the Supabase defaults** and revoke in every migration: a forgotten revoke fails open and silently.
2. **Close the defaults** for every client role: a forgotten grant fails closed and loudly, as the feature does not work.

## Decision

Option 2, for everything the role `postgres` creates, which is what the migrations run as. The revoke of `EXECUTE` from `PUBLIC` is global and not limited to a schema, as only that has an effect.

## Consequences

- Every migration states the grants of its new tables, sequences and functions. A function that an RLS policy calls needs `grant execute … to authenticated` too, or every query on the table fails
- Table privileges for writing are granted per column ([0005](0005-demo-users-isolated-by-ownership.md)); with the open defaults a column grant on a new table would have restricted nothing
- `supabase/tests/database/default_privileges.test.sql` creates a table, a sequence and functions and proves that the client roles get nothing, and lists the functions signed-in users may call: a new RPC has to be added there
- Objects created as `supabase_admin` (extensions, the dashboard) keep the Supabase defaults; schema changes in the dashboard are not allowed
