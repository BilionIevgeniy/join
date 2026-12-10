# JOIN

A Kanban board for small teams: tasks move through To do → In progress → Awaiting feedback → Done, are assigned to contacts, carry subtasks, a priority, a category, a due date and image attachments, and a summary page shows what needs attention.

**Live demo:** <https://join.ievgenbilion.de> ("Guest Log in" needs no account)

JOIN started as a Developer Akademie course project and is being brought to production standard: security in the database, tests on every level, CI/CD, accessibility (BFSG) and GDPR awareness. The plan is in [`context/features/plan/`](context/features/plan/README.md).

## Stack

| Layer     | Technology                                                                                                                         |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Frontend  | Angular 22 (standalone, zoneless, signals), TypeScript 6.0, SCSS                                                                   |
| Backend   | Supabase: Postgres with row-level security, Auth, Edge Functions. No own server ([ADR 0001](docs/adr/0001-supabase-as-backend.md)) |
| Rendering | Client-only single-page app ([ADR 0002](docs/adr/0002-client-only-spa.md))                                                         |
| Tests     | Vitest (`ng test`)                                                                                                                 |
| Tooling   | ESLint (angular-eslint), Prettier, Stylelint, husky + lint-staged + commitlint                                                     |
| CI/CD     | GitHub Actions: the `ci` check on every pull request; `main` deploys to Vercel ([ADR 0004](docs/adr/0004-static-host-vercel.md))   |

## Getting started

Requirements: Node 24 (`nvm use` reads `.nvmrc`) and npm 11.

```bash
npm ci
npm start
```

`npm start` serves the app on <http://localhost:4200>. The Supabase project and other runtime settings come from `config.json`, loaded before the app starts; locally the dev server serves `config/local/config.json` under that name ([ADR 0003](docs/adr/0003-runtime-configuration.md)).

## Scripts

| Script                            | What it does                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `npm start`                       | Dev server on <http://localhost:4200>                                        |
| `npm run build`                   | Production build into `dist/join/browser` (budgets must not warn)            |
| `npm test`                        | Unit and component tests (Vitest)                                            |
| `npm run lint`                    | ESLint over TypeScript and templates, including accessibility and size rules |
| `npm run lint:styles`             | Stylelint over SCSS                                                          |
| `npm run format` / `format:check` | Prettier: write / check formatting                                           |
| `npm run typecheck`               | TypeScript of the app and the specs, without emitting                        |
| `npm run lint:dup`                | Duplicate-code report (jscpd), not a gate                                    |

Every pull request runs `format:check`, `lint`, `lint:styles`, `typecheck`, `test` and `build` as the required check `ci`. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).

## Documentation

- [Architecture](docs/arc42-lite.md): how JOIN is built and deployed
- [Architecture decisions](docs/adr/README.md)
- [Workflow](context/ai-interaction.md): how a feature goes from spec to merge
- [Coding standards](context/coding-standards.md) and [architecture rules](context/architecture-rules.md)
