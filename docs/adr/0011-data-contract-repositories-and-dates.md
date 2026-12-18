# 0011. Generated row types as the contract, camelCase models behind repositories

- Status: accepted
- Date: 2026-12-18

## Context

Rows of the database reach the templates as they are (`due_date`, `first_name`, `assigned_contacts`), so a changed column touches every feature. Errors are passed on as Supabase returns them, and each caller reads another part of them: a code, a status or the text. Dates have two bugs: the deadline on the summary is parsed as midnight UTC and shows the day before west of UTC, and it does not move on at midnight while the tab stays open.

## Options

1. **Use the row types everywhere**: no mapping, but the schema decides what a component looks like.
2. **Camel-case models with mappers in the repository**: a mapper per table, and one place to change when the schema does.
3. **Generate a client from OpenAPI**: a second contract next to the generated database types, for an API that only this app uses.

## Decision

Option 2.

- **Contract**: the generated `Row`, `Insert` and `Update` types of `database.types.ts`. The models are camelCase types in `domain/`. Pure, tested mappers next to the repository translate between them; snake_case and `Json` never leave `data-access/`.
- **Repository**: a plain class that takes the Supabase client in its constructor, with an `InjectionToken` that creates it with the app's client. The integration tests create it with their own client, without Angular's injector, and a store test provides a fake for the token. An `@Injectable` class with `inject()` would be the more common form, but then every test needs an injection context.
- **Errors**: a repository throws a `DataError` with a code from a closed list. The type is in `shared/util`, because `domain/` and the pages read it and may not import `core/supabase`. `toDataError()` in `core/supabase` is the only code that knows how Supabase reports an error, including the quota of the demo board, which only its message names.
- **Dates**: a due date is a `YYYY-MM-DD` string without a time zone, compared as text. "Now" comes from the `CLOCK` token in `core/time`, and `injectToday()` gives the local date as a signal that moves on to the next day while the tab stays open. Templates show it through `LongDatePipe`, a few lines around `Intl`: Angular's `DatePipe` would add 12 kB to the initial bundle.

## Consequences

- A new column needs the migration, the generated types and the mapper; components change only if they show it
- `core/` may import `shared/util` (`sheriff.config.ts`), which itself imports nothing
- Pages and the shell may import `core/time`. `ui/` may not import `core/`, so a page passes `today` to the task form as an input
- The file picker, a `ui/` component, passes `new Date()` to `buildTaskFile()` for the time a file was added: no rule depends on that value, and an input through two components would cost more than it gives
- A Supabase error without its own code becomes `unknown`, and the user sees the general message of the action
