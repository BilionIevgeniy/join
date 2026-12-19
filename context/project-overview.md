# Overview

## JOIN — Kanban task management

JOIN is a collaborative Kanban board for small teams: tasks move through To do → In progress → Awaiting feedback → Done, are assigned to contacts, carry subtasks, a priority, a category, a due date and image attachments, and a summary dashboard shows what needs attention. It started as a Developer Akademie course project (2025–2026) and is now being brought to production standard as a portfolio project.

**Goal:** a codebase that looks and works like what a German company runs in production with Angular — security in the database, tests on every level, CI/CD, accessibility (BFSG), GDPR-aware — and that its author can explain line by line in an interview.

## Users

- **Team member** (signed up with email and password): works in their own workspace and in workspaces they were invited to
- **Demo visitor** ("Try the demo"): an anonymous Supabase session with a seeded demo workspace; can try everything, data is cleaned up later; can convert to a real account
- **Workspace owner**: invites members by email (accept/decline), removes members

## Features (today)

- Sign up (the database creates the contact), sign in, demo via anonymous sign-in (a private demo board per visitor, deleted after 7 days), sign out
- Summary: counts per status, urgent tasks, next deadline, greeting
- Board: four columns, search, drag and drop (native HTML5 today, CDK in feature 14), "move to" menu on mobile, task detail modal with subtask toggles, edit, delete
- Add / edit task: page on mobile, modal on desktop; title, description, due date, priority, category, assignees, subtasks, image attachments (compressed client-side, today Base64 in a jsonb column — Storage in feature 10)
- Contacts: A–Z list, add, edit, delete; a contact with an account is edited only by that account and never deleted by others (account deletion: feature 9)
- Legal notice, privacy policy, help

Avatar `color` and `initials` of a contact are generated once at registration and stored.

## Data model

Today (schema in `supabase/migrations/`): `contacts` (one row per person, `auth_user_id` links an account, created by a trigger on sign-up), `tasks` (with `subtasks` and `files` as non-null jsonb, and a `version` raised by a trigger, ADR 0012), `task_contacts` (assignees, cascade delete); `owner_id` and `is_demo` on `contacts` and `tasks` keep demo rows apart (ADR 0005); RPCs `create_task_with_contacts` and `update_task_with_contacts` (`security invoker`); Edge Function `delete-user` (deletes only the caller); a nightly `pg_cron` job removes demo users after 7 days. RLS on every table: no access without a session, registered users share all non-demo rows until feature 8.

Target (features 3, 8, 10, 14, 16, 17, 21, 26, 27, 28, 29, 30): `profiles` (created by a trigger on `auth.users`), `workspaces`, `workspace_members` (owner | member), `workspace_invitations`, `contacts`, `board_columns`, `tasks` (with `version`, `position`, `number` and `archived_at`), `subtasks`, `task_contacts`, `labels`, `task_labels`, `task_files` (metadata; bytes in the private Storage bucket `task-files`), `task_comments`, `comment_mentions`, `task_activity` (written only by triggers), `notifications`, `notification_settings`, and the email outbox and suppression list in `private`; all scoped by `workspace_id` and protected by RLS on membership.

## Features (target, from the plan)

On top of today's features: workspaces with invitations and an owner/member permission matrix (8); several workspaces, ownership transfer, task numbers (29); email confirmation, password reset, account settings, optional MFA, account deletion, CAPTCHA (9); sign-in with GitHub and Google (25); invitations by email (26); custom columns with WIP limits (27); filters in the URL and routed task dialogs (12); ordering inside columns, accessible drag and drop, archive (14); labels (16); comments with mentions and an activity log (17); data export (18); realtime board (20); in-app notifications (21) and by email (28, 30); English and German (22).

## Tech stack

| Layer      | Technology                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework  | Angular 22, TypeScript 6.0, Node 24 (`.nvmrc`), standalone, zoneless, signals                                                                     |
| State      | NgRx SignalStore, loads with `resource()` keyed by the user                                                                                       |
| Forms      | Reactive Forms → Signal Forms (feature 15)                                                                                                        |
| UI         | SCSS + BEM, design tokens, own UI kit on Angular CDK + Angular Aria with harnesses (feature 11)                                                   |
| Backend    | Supabase: Postgres + RLS, Auth (email/password, anonymous), Storage, Edge Functions (Deno), Realtime (feature 20)                                 |
| Tests      | Vitest + Angular Testing Library, integration tests against local Supabase, Playwright                                                            |
| Tooling    | angular-eslint, Sheriff (boundaries), Prettier, Stylelint, commitlint + husky, GitHub Actions, Dependabot                                         |
| Hosting    | Static hosting with PR previews, one build for every environment with a runtime `config.json` (feature 2), Supabase cloud (dev and prod projects) |
| Monitoring | Sentry, EU region (feature 13)                                                                                                                    |

## Status

Course phase finished (PR #68). The production plan is in `context/features/plan/` (30 features, the order is the table in its README; what JOIN deliberately does not use is listed in its README with the reason); its table shows what is done.
