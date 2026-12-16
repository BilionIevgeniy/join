# 0007. CI access tokens scoped to one Supabase project

- Status: accepted
- Date: 2026-12-16

## Context

[0006](0006-environments-previews-and-migrations.md) accepted that `SUPABASE_ACCESS_TOKEN` covers the whole account, so the token of the `dev` environment could also push to production. Supabase also offers scoped tokens: limited to chosen projects, with a permission per resource and an expiry date. The first releases after feature 3 failed because the token in use was a scoped one without the needed permissions.

## Options

1. **One legacy token** with full access to the account: works at once, never limited to a project.
2. **One scoped token** for both projects.
3. **Two scoped tokens**, one per project, with the same permissions.

## Decision

Option 3. The `dev` token cannot change production, which makes the split between the GitHub environments real. Both tokens carry the same permissions on purpose: `migrate (dev)` runs first and proves the set, so production does not fail between the migrations and the function deploy.

This replaces the consequence in 0006 that calls the split nominal. The rest of 0006 stands.

## Consequences

- The permissions are listed in the README ("Environments"), taken from the `PERMISSIONS` section of `supabase link`, `db push` and `functions deploy --help`. A new CLI command in `migrate.yml` may need another one, and a token's access cannot be changed after it is created: create a new token
- "Projects (account-wide)" is read-only and lets each token list the account's projects, the other one included, but not change them
- The tokens expire. An expired one fails `migrate (dev)` before anything is applied, and the app is not deployed until it is replaced
- A missing permission can surface as a different error: a token without enough permissions most likely caused the CLI's "IPv6 is not supported on your current network"
