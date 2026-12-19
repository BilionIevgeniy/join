# Security review

- Date: 2026-12-19
- Type: full audit, after feature 8 (workspaces, invitations and RLS)
- Scope: all twelve migrations in order, the Edge Function `delete-user`, `supabase/config.jsonc`, the seed and the database tests; auth, session, storage and file handling in `src/app`; `config.json` and the security headers; the workflows, the GitHub settings of the repository, the dependencies
- Method: code reading, the catalog of the local Postgres, requests to the local stack as `anon`, demo visitors, members, owners and strangers, and the app in a local browser. No hosted project and no live site was read or probed
- "Confirmed" means reproduced locally. "By reading" means concluded from the code, the settings or the documentation

## Result

The separation of workspaces holds. A user of one workspace reads and changes nothing of another one, by id, through a table or through a function. Members cannot do what only the owner may, `anon` has no access, an unproven address sees and accepts no invitation, and the backup schema is not reachable through the API.

What is left is around the database: the app accepts a session from a link, and the path that deploys to production trusts more than it has to.

| Severity | Findings |
| -------- | -------- |
| Critical | 0        |
| High     | 0        |
| Medium   | 3        |
| Low      | 5        |

## Status on 2026-12-19

Published after the fixes were live in production (PR #115). The findings below describe the state before them.

| Finding                          | Status                                                                                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 session from a link           | Fixed, with a browser test. PKCE comes with the callback of feature 25                                                                                                             |
| M2 install scripts and the token | Fixed: `npm ci --ignore-scripts`, the migration job ran with it                                                                                                                    |
| M3 write access and production   | A pull request of anybody but the owner needs the owner's approval ([ADR 0014](../adr/0014-owner-approval-for-main.md)). Accepted: the preview token, for people with write access |
| L1 token after a sign-out        | Fixed, with an integration test                                                                                                                                                    |
| L2 attachment as a program       | Fixed in the app: the extension comes from the data. The rule for stored names comes with Storage (feature 10)                                                                     |
| L3 mail link of a contact        | Fixed                                                                                                                                                                              |
| L4 deleted account in the copy   | The privacy policy names the copy; it ends by itself after 14 days                                                                                                                 |
| L5 vulnerable dependencies       | Dependabot alerts and security updates are on; `npm audit` in CI stays in feature 19                                                                                               |

## What became of the audit after feature 3 (2026-12-16)

- H1, M1 to M3, L1, L2, L4 and L5 were fixed then, and the fixes are still in the schema
- **L3, email of a contact: closed.** A member's contact shows the address of the account, a client cannot change it, and a new address counts only after its link was opened. Invitations match only a proven address
- **L6, token after sign-out: half closed.** A deleted account and a removed member lose access with the next request. After a sign-out the old token still works for up to an hour: see L1 below, and feature 9 for `jwt_expiry`
- **Remaining risks:** registered users no longer share data (closed by workspaces). Using up the 200 demo boards is still possible until the CAPTCHA of feature 9. The length of MFA factor names is still planned for feature 9. The preview token is M3 below

## Critical

None.

## High

None.

## Medium

### M1. A link can sign a user in to somebody else's account

`src/app/core/supabase/supabase-client.ts:17`. Confirmed in a browser.

- **Scenario:** the client is created without `auth` options, so auth-js uses its defaults: it takes a session from the address of the page (`detectSessionInUrl`) and stores it in place of the current one. An attacker with an account of their own sends a link to the real JOIN domain that carries their own session. The victim opens it and is in the attacker's account, without a question or a message; their own session in this browser is gone. The attacker chose the name of that account, so the header can show the victim's name
- **Impact:** tasks, contacts with email and phone, and images that the victim then adds land in the attacker's workspace. The victim's existing data is not exposed. JOIN has no flow that needs this: no OAuth, no magic link, and feature 9 plans `verifyOtp` with a `token_hash`
- **Fix:** switch it off, and choose PKCE now for feature 25 (a PKCE callback works only in the browser that started the sign-in):

```ts
createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
  auth: { detectSessionInUrl: false, flowType: 'pkce' },
});
```

Add an E2E test: a signed-in user who opens such a link stays who they are. Feature 25 has to handle its callback on one route only, not on every page.

### M2. Install scripts of all dev dependencies run in the job that holds the production database token

`.github/workflows/migrate.yml:39`. By reading.

- **Scenario:** the job runs `npm ci` for the whole project and then, on the same runner, the step with `SUPABASE_ACCESS_TOKEN`. A compromised release of any package with an install script, direct or transitive, runs first and can replace the files that the next step executes. It then has the token
- **Impact:** the token may write to the production database and deploy Edge Functions, so it reaches all personal data. The probability is low (lockfile with hashes, signatures verified today), the damage is the largest in the system. The `deploy` job already avoids this: it installs nothing from the project
- **Fix:** `npm ci --ignore-scripts` in this job. According to the lockfile the `supabase` package has no install script, so the CLI should keep working; check it on `dev` first. Better still, install only the CLI there, not the 550 other packages

### M3. Write access to the repository is enough to reach production

`.github/workflows/ci.yml:134` (environment `preview`), the ruleset `main: PR only` and the environment `production`. By reading of the settings.

- **Scenario 1:** an account with write access pushes a branch with a changed workflow. The environment `preview` is open to every branch, so the job gets the Vercel token, which can also deploy to production (ADR 0006)
- **Scenario 2:** the same account opens a pull request that also changes the checks themselves, so they pass, and merges it: the ruleset asks for no approval. The workflow then runs on `main` with the production database token
- **Impact:** control of the live site, and through it of every session in a browser, or of the production data. ADR 0006 accepts scenario 1 "for a solo-author repository". That holds only while the author is the only one with write access, and nobody checks that. A stolen account of any collaborator has the same power
- **Fix:** reduce every other account to read access (a contributor to a public repository can work through a fork), and review the list regularly. If others need write access: the author as required reviewer of the environments `production` and `preview`, plus CODEOWNERS for `.github/`, `scripts/` and `supabase/` with a required review. In any case a separate Vercel project for previews ends scenario 1. Amend ADR 0006

## Low

### L1. A token from before the sign-out can delete the account

`supabase/functions/delete-user/index.ts:50`. Confirmed.

- **Scenario:** a user signs out everywhere, for example because a device was stolen. Whoever has the old access token calls `delete-user` within its lifetime (one hour) and gets 200. The account and its own workspace are gone for good. `getClaims` checks the signature and the expiry, not whether the session still exists; the Auth server refuses the same token with 403
- **Fix:** ask the Auth server, which checks the session: `const { data, error } = await admin.auth.getUser(token)`, with `data.user.id` as the caller. Add an integration test with a token from before the sign-out. The password re-entry of feature 9 has to be checked by the function as well, not only in the dialog

### L2. An attachment can be a program

`supabase/migrations/20261210000600_data_limits.sql` (`tasks_files_valid`), `src/app/features/tasks/ui/task-file-list/task-file-list.html` and `src/app/shared/ui/image-viewer/image-viewer.ts` (download). Confirmed.

- **Scenario:** a member saves a file through the API whose content is not an image and whose name ends in `.exe`. The check looks only at the beginning of `data` and at the type of `name`. A colleague clicks "Download" in JOIN and the browser saves it under that name
- **Impact:** small, as it needs a malicious member and a colleague who opens the file. But JOIN promises images only
- **Fix:** build the name of the download from the base name and the extension of the checked type (`png`, `jpg`), in one helper for both places. In the database, limit the length of `name` and allow only image extensions. Feature 10 needs the same rule for `task_files.name` and `Content-Disposition`

### L3. The email of a contact can add fields to a mail

`src/app/features/contacts/pages/contacts-page.html:126`, `contacts_email_valid`. Confirmed.

- **Scenario:** a member saves a contact whose address carries mail parameters after a question mark. The database accepts it, and the page puts it into a `mailto:` link unchanged. A colleague who clicks it gets a mail with a hidden copy to the attacker already filled in
- **Fix:** encode the address in the link (`encodeURIComponent`, keeping the `@`). No change in the database is needed, as a question mark is legal in an address

### L4. A deleted account stays in the backup copy

`supabase/migrations/20261220000100_workspace_data.sql` (`backup_before_workspaces`). By reading.

- **Scenario:** a user from before the migration deletes their account within the 14 days. Name, email and phone go from `contacts` but stay in the copy until the job drops it. The README names the copy, the privacy policy does not
- **Impact:** only the database owner can read the copy, and it ends by itself. It is still an erasure (GDPR Art. 17) that is not complete at once
- **Fix:** once the migrated data is checked on both projects, drop the schema by hand instead of waiting. Until then, delete the person's rows there by hand with each account deletion. A later backup of this kind gets a delete trigger from the start

### L5. Nobody is told about a vulnerable dependency

GitHub settings of the repository. Confirmed in the settings.

- **Scenario:** an advisory for `supabase-js` or Angular is published. Dependabot alerts and security updates are off, and no check runs `npm audit` (planned in feature 19). The fix comes at best with the weekly group, and nothing marks it as urgent
- **Fix:** turn on Dependabot alerts and security updates (free, no code). Bring the audit step of feature 19 forward if it is still far away

## Accepted risks

Written down before this audit, not rated again:

- No email confirmation until feature 9. Inviting is therefore refused on the hosted projects, and sign-up tells whether an address is registered; `invite_member` does not
- An owner who deletes their account leaves a workspace without an owner until feature 29. An invitation cannot be withdrawn until then either
- No CAPTCHA until feature 9, no quota for registered users (`context/todo-before-live.md`). All 200 demo boards at their limit are about 1.3 GB: above the 500 MB quota of the Free plan, and not far from the read-only mode at 95 % of its 2 GB disk
- No full CSP until feature 19. The session is in `localStorage`, so a script injection would read it; none was found
- Other tabs do not notice a sign-out or a change of the account until feature 9. The database decides by the new session, so nothing is written to the wrong workspace
- Every member may delete all tasks and contacts without an account, and there is no history before feature 17
- `Access-Control-Allow-Origin: *` on `delete-user`: it needs a bearer token and uses no cookies

## Checked without findings

- **RLS and grants:** RLS on all six tables, a policy per command, `with check` on writes. `workspace_invitations` has no grant and no policy. `workspace_id` can be set on insert and never changed; `auth_user_id` and `version` cannot be written. A refused insert into a foreign workspace says nothing about what is in it
- **Functions:** every `security definer` function has an empty `search_path` and checks the caller or is closed for clients. `anon` can execute none. No dynamic SQL
- **Invitations:** a member cannot invite or remove, a stranger cannot accept, a removed member reads nothing more. With the confirmation off, neither a one-time link, nor asking for the mail again, nor a second sign-up made an address count as proven
- **Assignments:** a task takes no contact from another workspace, also not from a member of both
- **Demo:** conversion by email or phone is refused, a demo visitor cannot invite
- **Schemas:** `private`, `backup_before_workspaces`, `auth`, `cron` and `storage` are not exposed. No table is published through Realtime. There are no buckets, and a client cannot create one
- **Jobs:** the four `pg_cron` jobs are active and limited to what their names say
- **App:** no secret in `src/`, `config.json` or the git history (searched for Supabase key patterns). The config guard and the deploy script accept publishable keys only. No `bypassSecurityTrust…`; the image viewer escapes file names. After a sign-out the browser keeps only the id of the last open workspace per user id
- **Headers:** the header route comes before the files and covers every answer, and the `deploy` job checks the live site
- **CI:** actions pinned by commit, read-only token by default, no secrets in the pull request checks, production secrets only for `main`, secret scanning with push protection on
- **Dependencies:** `npm audit` reports 0 vulnerabilities, registry signatures verified
- **Tests:** `npm run test:db` and `npm run db:lint` pass; the last run on `main` is green

## Test gaps

- `delete-user` with a token from before the sign-out (L1)
- A session in the address of the page (M1)
- File names and mail links with unusual values (L2, L3)

## Not verified

- The hosted projects: auth settings, rate limits, data, and whether their schema matches the migrations and the backup job runs there
- The live site and its headers: only the script and the check in the workflow were read
- The permissions and expiry dates of the Supabase and Vercel tokens
- M2 was not tried, and `--ignore-scripts` was not tested in the workflow
- The integration and E2E suites were not run here; their last result on `main` was used
- `.env*` files were not read
