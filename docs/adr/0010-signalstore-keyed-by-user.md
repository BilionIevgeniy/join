# 0010. State in NgRx SignalStores, loaded with resource() and keyed by the user

- Status: accepted, amended by [0013](0013-workspaces-invitations-and-membership.md) and [0016](0016-mail-links-and-proven-addresses.md)
- Date: 2026-12-18

## Context

One service per feature calls Supabase, holds the state in a hand-written map, rolls back failed writes and shows the toasts (`task.service.ts` has 369 lines). Every load has to check by hand whether the user who started it is still signed in. Workspaces (feature 8) would add a second key to each of these services, and the tests of feature 7 would have to fake the Supabase client to reach the logic.

## Options

1. **Keep plain services with signals**: no dependency, but the entity map, the updaters and the split of a growing service stay our own code.
2. **NgRx SignalStore** (`@ngrx/signals`): state, computed values and methods in one declared shape, entity updaters, and features (`signalStoreFeature`) to split a store.
3. **Classic NgRx Store with Effects**, or the events plugin of SignalStore: actions pay off when many parts react to one event. In JOIN one page calls one method.

## Decision

Option 2: `AuthStore`, `ContactsStore` and `TasksStore`. The store is what a page injects; there is no facade on top, which would only repeat its methods.

- **Loads use Angular's `resource()` inside the store**, keyed by `currentUserId()`. No user means an idle resource and an empty store; another user cancels the running request. No store has a reset method, and none calls another store's load (architecture rule 3a). `currentUserId()` is set only once the user's own contact has loaded, so a sign-in that failed halfway loads nothing.
- **`AuthStore` has no `resource()`**: signing in and out are commands, and their result decides what the page does next. The store returns the result, the page navigates.
- **The stores are provided in root.** All signed-in pages share contacts and tasks, so it is not per-page state. Providing them on the route of `MainLayout` gains nothing: the router keeps a route's injector after the user has left, unless `withAutoCleanupInjectors()` is on. A store is created when `MainLayout`, a lazy chunk, first injects it.
- **The entities are linked to the resource** by our own store feature `withLinkedEntities` (`core/state/`) instead of `withEntities`. `withEntities` holds plain state, so an `effect()` would have to copy each load into it and clear it for the next user. `withLinkedEntities` has the same state shape built from `linkedSignal`, so the NgRx updaters (`setEntity`, `updateEntity`, `removeEntity`) work on it, and a changed key empties it without an effect.

Not used: `@ngrx/signals/resource` (experimental) and the route resources of the Angular router (developer preview).

## Consequences

- `withLinkedEntities` reads its key and the value of the resource and nothing else. Any other signal read there would throw away the local changes when it changes; joins with other stores belong in a `computed()` behind it
- `resource.value()` throws after a failed load, so `hasValue()` is asked first: a failed first load leaves the list empty, a failed reload keeps it, and the store exposes `loadError` for the error state of feature 13
- A move or a subtask toggle that is pending, or was saved after the load had started, is put on top of the loaded rows. A task or contact created or deleted during a load is not: it can be missing or come back until the next load, as before this record
- "Keyed by the user" holds within one tab. auth-js shares the session between tabs, so a tab whose user was changed in another one keeps showing the old data until feature 9 listens to `onAuthStateChange`; the database judges each request by the real session
- The stores live as long as the tab, so `MainLayout` reloads them when the user comes back from a public page
- `ContactsStore` tells `AuthStore` when the user's own contact was edited, so the header shows the new name. This is a write into a lower feature, not a reset or a load
- `@ngrx/signals` is part of the initial bundle, because the session is restored before the first route; its major version follows Angular's
