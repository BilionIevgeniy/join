# 0009. Feature folders with public entries, boundaries checked by Sheriff

- Status: accepted, amended by [0013](0013-workspaces-invitations-and-membership.md) and [0016](0016-mail-links-and-proven-addresses.md)
- Date: 2026-12-17

## Context

The course code is split by technical type (`components/`, `pages/`, `core/services/`). One feature is spread over several folders, and nothing stops an import in the wrong direction: `AuthService` imports a constant from the summary component and clears the contact and task services. Features 6 to 22 add stores, workspaces, comments and notifications on top, so the boundaries have to hold without someone remembering them in every review.

## Options

1. **Keep the type folders** and rely on review: no work now, and every new feature adds imports that nobody sees.
2. **Feature folders in the Angular CLI workspace, boundaries checked by the lint**, with Sheriff or with `eslint-plugin-boundaries`.
3. **An Nx monorepo** with one library per feature and role: the strongest boundaries plus cached builds, for a project configuration per library.

## Decision

Option 2 with Sheriff (`@sheriff-arch/*`). Nx pays off with several apps or teams; JOIN is one app, one team and one deployable. Sheriff describes a folder by tags and the allowed imports between tags, which is the layout of `context/architecture-rules.md` almost word for word; `eslint-plugin-boundaries` can check the same with more configuration and stays the fallback.

What the layout needs beyond plain feature folders:

- **Two public entries.** `index.ts` exports services, guards, types and pure rules; `ui/index.ts` exports components, and exists only where another feature renders them (`tasks`, for `board`). The bundler keeps everything behind one entry in the same chunk, so a single `index.ts` would load the task form with every signed-in page.
- **Pages are in no entry.** `app.config.ts` imports the `auth` entry at startup; a page exported there would land in the initial bundle. `app.routes.ts` loads each page directly with `loadComponent`, and no feature imports a page of another.
- **Models live in `domain/`.** `ui/` and `domain/` need `Task` and `Contact` and may not import `data-access/`. Row types and the mapping stay in `data-access/`.
- **`auth` is the lowest feature.** `AuthService` reads the user's own row of `contacts` itself, because going through the `contacts` feature would be a cycle. The contact and task services key their data by the user id of `auth`, so a sign-out empties them without `auth` knowing them.

## Consequences

- `npm run lint` fails on a deep import, a wrong direction, and `shared/` or `core/` importing a feature. A new feature needs its own entry in `sheriff.config.ts`, or the lint fails
- Sheriff sees folders, not single files or npm packages: which files may use the Supabase client is checked by ESLint's `no-restricted-imports`
- Sheriff cannot see injection: that a `ui/` component injects no feature service stays a point for the code review
- The `contacts` table is read in two features; a change to its name or color columns touches both
- The direction between features is fixed (`board → tasks → contacts → workspaces → auth`); what two features need goes into the lower one
