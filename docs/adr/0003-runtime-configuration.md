# 0003. Runtime configuration from config.json, loaded before Angular starts

- Status: accepted
- Date: 2026-12-10

## Context

The Supabase URL and publishable key were compiled into the bundle from `src/environments/environment.ts`. Every environment (local, production, and from feature 3 the PR previews against a `dev` project) would need its own build, so the artifact that CI tests is not the one that runs in production.

The Supabase client is created in the constructor of `SupabaseService`, which the existing app initializer (`AuthService.loadSession`) injects. Angular starts every app initializer and then waits for all of them together (`ApplicationInitStatus.runInitializers`), so a second initializer that loads the configuration cannot finish before the client is built.

## Options

1. **Load `config.json` in `main.ts` before `bootstrapApplication`** with `fetch`, validate it, and provide it as the value of `APP_CONFIG`.
2. **One app initializer** that loads the configuration with `HttpClient` into a holder and then restores the session; the Supabase client is created lazily from the holder.
3. **Build per environment** with `fileReplacements` (the Angular CLI default).

## Decision

Option 1. `APP_CONFIG` is a plain, frozen value that exists before any service, so nothing can read it too early and no later initializer (Sentry in feature 13, i18n in feature 22) has to know an order. Option 2 works, but it adds a timing rule that every future initializer must follow, and it breaks silently when one does not. Option 3 gives up "build once, deploy many".

`HttpClient` is not used: the request happens before Angular exists. `fetch` with `cache: 'no-store'` and a 10 s timeout (`AbortSignal.timeout`) is enough, and `loadAppConfig` takes `fetch` as a parameter, so it is tested with a stub. The validation is a hand-written guard (`parseAppConfig`), not a schema library: five fields do not justify a dependency.

## Consequences

- One build artifact for every environment; each deployment serves its own `config.json` next to `index.html` (Supabase URL and publishable key, Sentry DSN, environment, version). Only public values go there
- The production build contains no `config.json`. The deploy job writes it last, after copying the build, and fails if one is already there. A deployment without it shows the startup error page instead of silently using another project ("fails closed")
- `ng serve` and development builds serve `config/local/config.json` as `config.json` (asset mapping in the `development` configuration of `angular.json`)
- `parseAppConfig` accepts plain `http` only for `localhost`/`127.0.0.1` in the `local` environment, and rejects a local host in any other environment
- A failed load (missing file, network error, timeout, invalid JSON, invalid value) replaces the loading spinner with a static error page: a heading, one sentence, a reload button with the focus; no technical detail
- The host must not cache `config.json` (it has no content hash); the Vercel routes set `Cache-Control: no-cache` on it ([0004](0004-static-host-vercel.md))
- `src/environments/` and the `@env/*` path alias are gone; a build-time flag, if one is ever needed, gets a new `environment.ts` with only that flag
