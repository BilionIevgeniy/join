# Architecture decision records

One short file per decision that shapes the structure of the code, in the [MADR](https://adr.github.io/madr/) form: context, options, the decision and its consequences. The rules that follow from a decision are in [context/architecture-rules.md](../../context/architecture-rules.md); the record says why they are the way they are.

| No.                                                   | Decision                                                                  | Status             |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | ------------------ |
| [0001](0001-supabase-as-backend.md)                   | Supabase as the backend, no own server                                    | accepted           |
| [0002](0002-client-only-spa.md)                       | A client-only SPA, no SSR                                                 | accepted           |
| [0003](0003-runtime-configuration.md)                 | Runtime configuration from config.json, loaded before Angular starts      | accepted           |
| [0004](0004-static-host-vercel.md)                    | Vercel as the static host, deployed from GitHub Actions                   | accepted           |
| [0005](0005-demo-users-isolated-by-ownership.md)      | Demo users isolated by ownership until workspaces                         | superseded by 0013 |
| [0006](0006-environments-previews-and-migrations.md)  | Supabase environments, pull request previews and migrations from CI       | amended by 0014    |
| [0007](0007-ci-tokens-scoped-to-one-project.md)       | CI access tokens scoped to one Supabase project                           | accepted           |
| [0008](0008-closed-default-privileges.md)             | New database objects are closed for client roles                          | accepted           |
| [0009](0009-feature-folders-and-sheriff.md)           | Feature folders with public entries, boundaries checked by Sheriff        | accepted           |
| [0010](0010-signalstore-keyed-by-user.md)             | State in NgRx SignalStores, loaded with resource() and keyed by the user  | accepted           |
| [0011](0011-data-contract-repositories-and-dates.md)  | Generated row types as the contract, camelCase models behind repositories | accepted           |
| [0012](0012-task-version-against-lost-updates.md)     | A task version against lost updates                                       | accepted           |
| [0013](0013-workspaces-invitations-and-membership.md) | Workspaces, invitations and access by membership                          | accepted           |
| [0014](0014-owner-approval-for-main.md)               | The owner approves what others merge into main                            | accepted           |
| [0015](0015-one-owner-and-task-numbers.md)            | One owner per workspace, a workspace for every account, and task numbers  | accepted           |
| [0016](0016-mail-links-and-proven-addresses.md)       | Mail links sign nobody in, a proven address, one session for every tab    | accepted           |

Planned records (written by the feature that makes the decision): files in Storage and subtasks as rows (10), the UI kit and design tokens (11), error monitoring (13), ordering (14), Signal Forms (15), activity by triggers (17), no consent banner (18), realtime (20), the i18n library (22).

## How to add one

1. Copy the shape of an existing record and use the next number: `NNNN-short-title.md`.
2. Write it when a rule changes or a new one is added, before the change lands. If a rule blocks you, write a record that changes the rule; do not work around it.
3. Statuses: `proposed`, `accepted`, `superseded by NNNN`. An accepted record is not edited afterwards except for its status; a new record replaces it.
