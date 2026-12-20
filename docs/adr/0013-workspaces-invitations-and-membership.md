# 0013. Workspaces, invitations and access by membership

- Status: accepted, amended by [0015](0015-one-owner-and-task-numbers.md) and [0016](0016-mail-links-and-proven-addresses.md)
- Date: 2026-12-19
- Supersedes [0005](0005-demo-users-isolated-by-ownership.md); amends [0009](0009-feature-folders-and-sheriff.md) and [0010](0010-signalstore-keyed-by-user.md)

## Context

Every registered user read and changed the tasks and contacts of everyone else, and sign-up is open. Only demo visitors were kept apart, with two columns and a policy of their own. A team needs a board that nobody else sees, and nobody may be put into a team without their consent (GDPR).

## Options

1. **A board per user**: simple, but no teamwork, which is what JOIN is for.
2. **One board with a list of allowed users per task**: every query and every new table has to check the list.
3. **Workspaces with members**: every row belongs to one workspace, and one question, "is the caller a member?", decides everywhere.

## Decision

Option 3. Every account gets a workspace of its own at sign-up and can be a member of others.

**Access**

- Contacts, tasks and assignments carry `workspace_id`. The policies use `workspace_id in (select private.my_workspace_ids())`: a `security definer` function without an argument runs once per statement, while `is_member(workspace_id)` would run for every row
- The keys of an assignment contain the workspace, so a task cannot have an assignee from another one, whoever writes
- The role is read from the membership row and not from a claim in the JWT, which would stay valid for up to an hour after a removal. Deleting the membership ends the access with the next request
- Clients only read workspaces and members. Everything else goes through functions that check the caller. The app shows actions by the same rules (`permissionsFor`), and a test compares the two

**Invitations**

- An owner invites an address, and its owner accepts. `invite_member` never looks for an account, so its answer does not tell who uses JOIN
- **Only an address proven by a mail counts** (`private.proven_email`). Without email confirmation, Auth marks every address as confirmed, and whoever registers an invited address first would get in. So inviting is refused in production until feature 9 turns the confirmation on. Mails sent before the migration do not count, and the confirmation may not be switched off again. The alternatives were to accept that risk, or a switch per environment, which would be a feature flag

**Members are contacts**

- Tasks are assigned to contacts, so each member has one in every workspace. It hangs on the membership: leaving, removal and account deletion erase name, email and phone the same way; the tasks stay
- The email of that contact is the one of the account, and a changed name is copied to the person's other workspaces. A `profiles` table would hold the name once, but needs its own policies and the same copies for the assignee lists. Feature 9 decides again, when it stores a language per account

**Demo**: a demo board is a workspace with `demo_user_id`. The columns `owner_id` and `is_demo` and their policies are gone, the limits count per workspace.

**App**

- `workspaces` is a feature between `auth` and `contacts`. Its components are for the shell as well, which may import `workspaces/ui`
- The stores of contacts, tasks and members load by `contextKey`, the user and the workspace together: two users of one browser can share a workspace
- The last open workspace is kept in `localStorage` per user, not in the URL: a link to a task (feature 12) will say by itself where it belongs

## Consequences

- Row level security alone no longer decides what a page shows: a member of two workspaces may read both, so every list filters by the current one
- A removed member gets empty lists and no error. The app loads the memberships again when the tab becomes visible, opens another workspace and says why
- Migration: the old shared rows went to a workspace "Legacy" without members, which nobody can see until its owner is named (README). Each registered user's contact moved to their own workspace and lost its assignments, contacts with the same email became one, demo boards were deleted. The migration keeps a copy of what it changed in a closed schema for 14 days, as a dump needs the password of the database and leaves personal data on a laptop
- A migration with more than one statement opens its own transaction: the Supabase CLI opens none
- Tabs with the older app keep working in the user's own workspace, until feature 29 drops the defaults
- An owner cannot leave until feature 29. If they delete their account, the other members keep a workspace without an owner until then
- No `ownerGuard` yet: there is no page for owners only. It comes with the first one in feature 29
