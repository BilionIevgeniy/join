# 0012. A task version against lost updates

- Status: accepted, amended by [0015](0015-one-owner-and-task-numbers.md)
- Date: 2026-12-19

## Context

Two people open the same task. The edit form sends every field back, so the second save silently overwrote the first one, and also a move or a ticked subtask made in between.

## Options

1. **Last write wins**: no work, and changes disappear without anyone noticing.
2. **Lock the task while someone edits it**: a closed laptop keeps the lock, so it needs a timeout, a heartbeat and a way to break it.
3. **Optimistic locking**: the save names the version the form was opened with, and the database refuses an old one.
4. **Merge field by field**: the fewest conflicts, but two texts for the same description still need a person, and the form would have to show both.

## Decision

Option 3. Conflicts are rare on a board of a small team, and when one happens the user decides.

- **A trigger raises `tasks.version` on every update**, not the save function: moves and subtask toggles update the table directly and have to count too. Clients have no grant on the column
- `update_task_with_contacts` locks the row, compares `expected_version` and raises `PT409`, which PostgREST answers with HTTP 409. The repository turns it into the `DataError` code `conflict`
- **The form stays open with its input** and offers "Reload task", which says before the click that the input is discarded
- **Own quick changes are no conflict.** A user who ticks a subtask and then saves the form has raised the version themselves. `OwnVersions` remembers the versions their quick writes answered with. A save waits for those on their way and then steps from the opened version over own ones only. It stops at the first version of someone else, so that change is never overwritten. A load is judged the same way: a row keeps an own move or toggle on top only when its version is older than that write

## Consequences

- Every new direct update of `tasks` from the app has to pass its answered version to `OwnVersions`, or the user gets a conflict with themselves
- One gap is accepted: a form opened while an own move is still on its way, right after a load that already held a newer change of the same field by someone else, saves the own value
- A quick change of the same user in another tab or on another device counts as someone else's
- Moves and toggles are not checked: the last one wins. A toggle still sends the whole subtask list until subtasks are rows (feature 10)
- A changed assignment alone, for example through a deleted contact, does not raise the version
- The function without `expected_version` stays for tabs with the app from before this change ([0006](0006-environments-previews-and-migrations.md)) and goes in feature 29
