# Overview

## JOIN — Kanban task management

JOIN is a collaborative Kanban board for small teams: tasks move through To do → In progress → Awaiting feedback → Done, are assigned to contacts, carry subtasks, a priority, a category, a due date and image attachments, and a summary dashboard shows what needs attention. It started as a Developer Akademie course project (2025–2026) and is now being brought to production standard as a portfolio project.

**Goal:** a codebase that looks and works like what a German company runs in production with Angular — security in the database, tests on every level, CI/CD, accessibility (BFSG), GDPR-aware — and that its author can explain line by line in an interview.

## Users

- **Team member** (signed up with email and password): works in their own workspace and in workspaces they were invited to
- **Demo visitor** ("Try the demo"): an anonymous Supabase session with a seeded demo workspace; can try everything, data is cleaned up later; can convert to a real account
- **Workspace owner**: invites members by email (accept/decline), withdraws invitations, removes members, renames, hands over and deletes the workspace

## Features (today)

- Sign up (the database creates the workspace and the contact), sign in, demo via anonymous sign-in (a private demo board per visitor, deleted after 7 days), sign out
- Email confirmation and password reset by mail: the links sign nobody in, a new password signs out every device. A sign-out in one tab signs out all; a deep link returns after the login
- Summary: counts per status, urgent tasks, next deadline, greeting
- Board: four columns, search, drag and drop (native HTML5 today, CDK in feature 14), "move to" menu on mobile, task detail modal with subtask toggles, edit, delete
- Add / edit task: page on mobile, modal on desktop; a number per workspace (`#42`), title, description, due date, priority, category, assignees, subtasks, image attachments (compressed client-side, today Base64 in a jsonb column — Storage in feature 10)
- Contacts: A–Z list, add, edit, delete; a contact with an account is edited only by that account and never deleted by others (account deletion: feature 9)
- Workspaces: one of your own from the sign-up and up to ten created, invitations by email address that the invitee accepts (in the app; emails with feature 26) and the owner can withdraw, a members page, leaving and removing, a switcher with more than one workspace, a settings page for the owner (rename, hand over, delete). Every account always owns one: whoever gives up the last one gets a new, empty one (ADR 0015). Inviting needs an address proven by a mail: new accounts prove it with the confirmation, older ones with a password reset
- Legal notice, privacy policy, help

Avatar `color` and `initials` of a contact are generated once at registration and stored.

## Data model

Today (schema in `supabase/migrations/`): `workspaces` (with `demo_user_id` for a demo board), `workspace_members` (owner | member), `workspace_invitations`, `contacts` (one per member and workspace through `auth_user_id`, and people without an account), `tasks` (with `subtasks` and `files` as non-null jsonb, and a `version` raised by a trigger, ADR 0012, and a `number` from the counter of the workspace, ADR 0015), `task_contacts` (assignees); all scoped by `workspace_id`. RPCs: `create_task_with_contacts` and `update_task_with_contacts` (`security invoker`); `invite_member`, `my_invitations`, `accept_invitation`, `decline_invitation`, `leave_workspace`, `remove_member`, `create_workspace`, `rename_workspace`, `delete_workspace`, `transfer_ownership`, `pending_invitations`, `revoke_invitation`, `confirm_own_email` (`security definer`, they check the caller); Edge Function `delete-user` (deletes only the caller, and no owner of a workspace with other members); nightly `pg_cron` jobs remove demo users after 7 days and old invitations. RLS on every table: no access without a session, and only to the workspaces of the caller (ADR 0013).

Target (features 10, 14, 16, 17, 21, 26, 27, 28, 30): `workspaces`, `workspace_members` (owner | member), `workspace_invitations`, `contacts`, `board_columns`, `tasks` (with `version`, `position`, `number` and `archived_at`), `subtasks`, `task_contacts`, `labels`, `task_labels`, `task_files` (metadata; bytes in the private Storage bucket `task-files`), `task_comments`, `comment_mentions`, `task_activity` (written only by triggers), `notifications`, `notification_settings`, and the email outbox and suppression list in `private`; all scoped by `workspace_id` and protected by RLS on membership.

## Features (target, from the plan)

On top of today's features: account settings, optional MFA, account deletion, the demo as a real account, CAPTCHA (9); sign-in with GitHub and Google (25); invitations by email (26); custom columns with WIP limits (27); filters in the URL and routed task dialogs (12); ordering inside columns, accessible drag and drop, archive (14); labels (16); comments with mentions and an activity log (17); data export (18); realtime board (20); in-app notifications (21) and by email (28, 30); English and German (22).

## Tech stack

| Layer      | Technology                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework  | Angular 22, TypeScript 6.0, Node 24 (`.nvmrc`), standalone, zoneless, signals                                                                     |
| State      | NgRx SignalStore, loads with `resource()` keyed by user and workspace                                                                             |
| Forms      | Reactive Forms → Signal Forms (feature 15)                                                                                                        |
| UI         | SCSS + BEM, design tokens, own UI kit on Angular CDK + Angular Aria with harnesses (feature 11)                                                   |
| Backend    | Supabase: Postgres + RLS, Auth (email/password, anonymous), Storage, Edge Functions (Deno), Realtime (feature 20)                                 |
| Tests      | Vitest + Angular Testing Library, integration tests against local Supabase, Playwright                                                            |
| Tooling    | angular-eslint, Sheriff (boundaries), Prettier, Stylelint, commitlint + husky, GitHub Actions, Dependabot                                         |
| Hosting    | Static hosting with PR previews, one build for every environment with a runtime `config.json` (feature 2), Supabase cloud (dev and prod projects) |
| Monitoring | Sentry, EU region (feature 13)                                                                                                                    |

## Status

Course phase finished (PR #68). The production plan is in `context/features/plan/` (30 features, the order is the table in its README; what JOIN deliberately does not use is listed in its README with the reason); its table shows what is done.
