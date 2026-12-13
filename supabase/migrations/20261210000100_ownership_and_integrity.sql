-- Columns and constraints the lockdown (feature 3) builds on. Grants and policies follow in
-- the lockdown migration; this one changes structure and data. It breaks the sign-up of the
-- app deployed before feature 3 (its upsert on `email` needs the unique constraint dropped
-- here), so the new app is deployed right after it in the same workflow run (ADR 0006).

-- Demo rows belong to the anonymous user who created them and are deleted with that user.
-- Rows of registered users have no owner: they are shared until workspaces (feature 8),
-- and deleting an account must never take shared tasks with it (ADR 0005).
alter table public.contacts
  add column owner_id uuid references auth.users (id) on delete cascade
    default (case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
                  then auth.uid() end),
  add column is_demo boolean not null
    default coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false),
  add constraint contacts_demo_has_owner check (is_demo = (owner_id is not null));

alter table public.tasks
  add column owner_id uuid references auth.users (id) on delete cascade
    default (case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
                  then auth.uid() end),
  add column is_demo boolean not null
    default coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false),
  add constraint tasks_demo_has_owner check (is_demo = (owner_id is not null));

-- A sign-up with the email of an existing contact gets its own contact row instead of
-- taking over that row (the course phase upserted on email). Uniqueness per workspace
-- returns with feature 8. The demo user's own "Guest" contact has no email.
alter table public.contacts
  drop constraint contacts_email_key,
  alter column email drop not null,
  add constraint contacts_email_required check (email is not null or is_demo);

-- The link to an account had no foreign key: a deleted account left a dangling id behind.
-- Existing dangling links are cleared (the contact stays as one without an account); from
-- now on the contact, with the person's name, email and phone, is deleted with its account
-- (GDPR: erasure), whoever deletes it. Shared tasks stay; only the assignments go.
update public.contacts c
set auth_user_id = null
where c.auth_user_id is not null
  and not exists (select 1 from auth.users u where u.id = c.auth_user_id);

alter table public.contacts
  add constraint contacts_auth_user_id_fkey
    foreign key (auth_user_id) references auth.users (id) on delete cascade;

-- Names are shown as avatars and in lists: a sane length and no markup, for every writer
-- (the app, the sign-up trigger, a direct API call). The forms mirror the same rule.
alter table public.contacts
  add constraint contacts_first_name_valid
    check (length(trim(first_name)) between 1 and 50 and first_name !~ '[<>]'),
  add constraint contacts_last_name_valid
    check (length(trim(last_name)) <= 50 and last_name !~ '[<>]');

-- Subtasks and files were nullable; the app had to coalesce them on every read.
update public.tasks set subtasks = '[]'::jsonb where subtasks is null;
update public.tasks set files = '[]'::jsonb where files is null;

alter table public.tasks
  alter column subtasks set not null,
  alter column files set default '[]'::jsonb,
  alter column files set not null;

-- Foreign keys used by policies and cascades.
create index contacts_owner_id_idx on public.contacts (owner_id);
create index tasks_owner_id_idx on public.tasks (owner_id);
create index task_contacts_contact_id_idx on public.task_contacts (contact_id);
