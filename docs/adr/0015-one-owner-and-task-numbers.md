# 0015. One owner per workspace, a workspace for every account, and task numbers

- Status: accepted
- Date: 2026-12-19
- Amends [0013](0013-workspaces-invitations-and-membership.md) (an owner can hand over, delete and then leave) and [0012](0012-task-version-against-lost-updates.md) (the functions for tabs with the older app are gone)

## Context

An owner could neither leave a workspace nor delete one, and deleting their account left the other members with a workspace nobody could manage. Signing in needs an own contact, and contacts exist only in a workspace, so an account without any workspace is locked out. And people had no short name for a task.

## Options

For whoever gives up the last workspace they own:

1. **Refuse it**: simple, but they would have to create another one first, also before they delete their account.
2. **Allow an account without a workspace**: the sign-in, the shell and every store need a state for it, and the name of the person, which lives in the contacts, would be lost.
3. **Give them a new, empty one in the same transaction.**

For the owner who deletes their account: a check in `delete-user` alone has a gap between the check and the deletion, and the dashboard goes around it. A trigger in the database has neither.

For the numbers: `max(number) + 1` gives the number of a deleted task to the next one, and the same number to two tasks created at once. A counter on the workspace row does neither.

## Decision

**Ownership**

- **Every account owns at least one workspace, always.** `delete_workspace` and `transfer_ownership` create the new one (option 3) before they take the old one away, so the contact in it keeps the edited name. Being a member somewhere else is not enough, as that owner can remove them at any time
- **A workspace has one owner.** A partial unique index allows no second one, and the functions never leave none. The trigger `on_auth_user_deletion_owner` refuses to delete an account that owns a workspace with other members; `delete-user` asks first and answers 409
- `private.require_owner` looks at the role, locks the workspace and looks again: whoever waited for the lock may have handed the workspace over meanwhile
- **Locks in one order**: the caller, the workspace, then memberships and invitations. `leave_workspace` and the answers to an invitation follow it too
- At most 10 workspaces created per account. A demo visitor keeps exactly their board: a second workspace would have no quota

**Task numbers**: a trigger takes the next number from `workspaces.last_task_number`. Clients have no grant on it. URLs keep the uuid, as `#42` exists in every workspace

**App**: `WorkspaceSettingsStore` is keyed by the user and not by the open workspace, because a deletion changes that one itself. `ownerGuard` comes with `import()` in `app.routes.ts`, so the workspace store stays out of the initial bundle

## Consequences

- Creating tasks in one workspace waits for the one before to commit, which takes milliseconds
- A failed insert leaves no gap, a deleted task does
- A former member cannot be told whether the workspace was deleted or they were removed: the database shows them neither. The message names both. They read it when they come back to the tab, until Realtime (feature 20)
- The new owner of a handover is not asked. They cannot leave or delete their account before they hand the workspace on or delete it, which they can do alone. An offer they accept would be a second invitation flow for a rare case between people who already work together
- The guard runs on navigation only, so the settings page also leaves by itself when the role changes
- An owner can be deleted in the dashboard only after a handover
- Tabs with the app from before feature 8 can no longer save tasks and contacts until they are reloaded. Feature 29 follows it by less than a day, which the owner accepted: the app has hardly any users yet
