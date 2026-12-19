-- Every contact and task belongs to a workspace (feature 8, ADR 0013). Until now registered users
-- shared all rows, and demo rows were kept apart by `owner_id` and `is_demo` (ADR 0005).
--
-- One transaction, opened here because the CLI opens none: production has either the old rules or
-- the new ones, never a part of them. Existing data:
-- - demo accounts are deleted with their boards; a visitor starts a new demo
-- - every registered user gets a workspace of their own with their own contact in it. The contact
--   loses its assignments, as it is no longer in the workspace of those tasks
-- - everything else goes to a workspace "Legacy" without members, which nobody can see until its
--   owner is named (README, "Data and access"). Contacts with the same email become one

begin;

-- Waiting for this lock holds up every other request, so it gives up rather than wait long.
-- Taken at once and in the order a sign-up takes them, or the two could block each other.
set local lock_timeout = '15s';
lock table auth.users, public.contacts, public.tasks, public.task_contacts in access exclusive mode;

-- What this migration changes for good, as it was: a way back if something was wrong. In a schema
-- the API does not expose and no client role can enter. Demo rows are not kept. The copy holds
-- personal data, so a job drops it after 14 days (README, "Data and access").
create schema backup_before_workspaces;
create table backup_before_workspaces.taken as select now() as taken_at;
create table backup_before_workspaces.contacts as select * from public.contacts where not is_demo;
create table backup_before_workspaces.tasks as select * from public.tasks where not is_demo;
create table backup_before_workspaces.task_contacts as
  select tc.* from public.task_contacts tc join public.tasks t on t.id = tc.task_id
  where not t.is_demo;

create function private.drop_old_backup()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (
    select 1 from backup_before_workspaces.taken where taken_at < now() - interval '14 days'
  ) then
    drop schema backup_before_workspaces cascade;
    perform cron.unschedule('drop-backup-before-workspaces');
  end if;
end;
$$;

select cron.schedule(
  'drop-backup-before-workspaces', '0 4 * * *', 'select private.drop_old_backup()'
);

delete from auth.users where is_anonymous;

-- ─── The old rules go ──────────────────────────────────────────

drop policy "demo rows only for demo users" on public.contacts;
drop policy "contacts are readable" on public.contacts;
drop policy "contacts can be added" on public.contacts;
drop policy "contacts without another account can be edited" on public.contacts;
drop policy "contacts without an account can be deleted" on public.contacts;
drop policy "demo rows only for demo users" on public.tasks;
drop policy "tasks are readable" on public.tasks;
drop policy "tasks can be added" on public.tasks;
drop policy "tasks can be edited" on public.tasks;
drop policy "tasks can be deleted" on public.tasks;
drop policy "assignments are readable" on public.task_contacts;
drop policy "assignments can be added" on public.task_contacts;
drop policy "assignments can be removed" on public.task_contacts;

drop trigger tasks_demo_quota on public.tasks;
drop trigger contacts_demo_quota on public.contacts;
drop function private.seed_demo_data(uuid);

-- Their checks and indexes go with them.
alter table public.contacts drop column owner_id, drop column is_demo;
alter table public.tasks drop column owner_id, drop column is_demo;

alter table public.contacts
  add column workspace_id uuid references public.workspaces (id) on delete cascade,
  drop constraint contacts_auth_user_id_key,
  drop constraint contacts_auth_user_id_fkey,
  -- The demo visitor's own "Guest" has no email.
  add constraint contacts_email_required check (email is not null or auth_user_id is not null);
alter table public.tasks
  add column workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.task_contacts add column workspace_id uuid;

-- ─── Members and their contacts ────────────────────────────────

-- The email of an account as its contacts show it; null for a demo visitor, and for an old
-- address that `contacts` would refuse.
create function private.account_email(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email
  from auth.users u
  where u.id = p_user_id
    and length(u.email) <= 254
    and u.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
$$;

-- The only way into a workspace: the membership and the member's contact, which tasks are
-- assigned to. The name is the one the person has elsewhere, else the one from the sign-up. A
-- contact somebody has added for this address before becomes the member's, with its assignments.
create function private.add_member(p_workspace_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account auth.users;
  person public.contacts;
begin
  select * into strict account from auth.users u where u.id = p_user_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (p_workspace_id, p_user_id, p_role);

  select * into person
  from public.contacts c
  where c.auth_user_id = p_user_id
  order by c.created_at, c.id
  limit 1;

  if not found then
    if account.is_anonymous then
      person.first_name := 'Guest';
      person.last_name := '';
      person.color := '#9327FF';
    else
      person.first_name := trim(coalesce(account.raw_user_meta_data ->> 'first_name', ''));
      person.last_name := trim(coalesce(account.raw_user_meta_data ->> 'last_name', ''));
      -- Only an account from before the sign-up checks can have another name.
      if length(person.first_name) not between 1 and 50 or length(person.last_name) > 50
        or person.first_name ~ '[<>]' or person.last_name ~ '[<>]' then
        person.first_name := 'Member';
        person.last_name := '';
      end if;
      person.color := private.avatar_color(person.first_name);
    end if;
    person.initials := private.initials(person.first_name, person.last_name);
  end if;

  update public.contacts c
  set auth_user_id = p_user_id, email = private.account_email(p_user_id),
      first_name = person.first_name, last_name = person.last_name,
      initials = person.initials, color = person.color
  where c.workspace_id = p_workspace_id
    and c.auth_user_id is null
    and lower(c.email) = lower(private.account_email(p_user_id));

  if not found then
    insert into public.contacts
      (workspace_id, auth_user_id, email, first_name, last_name, initials, color)
    values (p_workspace_id, p_user_id, private.account_email(p_user_id),
            person.first_name, person.last_name, person.initials, person.color);
  end if;
end;
$$;

-- ─── Existing data ─────────────────────────────────────────────

do $$
declare
  account record;
  own_contact public.contacts;
  new_workspace uuid;
begin
  for account in select u.id from auth.users u order by u.created_at, u.id loop
    select * into own_contact from public.contacts c where c.auth_user_id = account.id;

    if found then
      insert into public.workspaces (name)
      values (own_contact.first_name || '''s workspace')
      returning id into new_workspace;
      insert into public.workspace_members (workspace_id, user_id, role)
      values (new_workspace, account.id, 'owner');
      delete from public.task_contacts tc where tc.contact_id = own_contact.id;
      update public.contacts
      set workspace_id = new_workspace, email = private.account_email(account.id)
      where id = own_contact.id;
    else
      insert into public.workspaces (name) values ('My workspace') returning id into new_workspace;
      perform private.add_member(new_workspace, account.id, 'owner');
    end if;
  end loop;
end;
$$;

do $$
declare
  legacy uuid;
begin
  if not exists (select 1 from public.contacts where workspace_id is null)
    and not exists (select 1 from public.tasks where workspace_id is null) then
    return;
  end if;

  insert into public.workspaces (name) values ('Legacy') returning id into legacy;
  update public.contacts set workspace_id = legacy where workspace_id is null;
  update public.tasks set workspace_id = legacy where workspace_id is null;

  -- The oldest contact of an address stays and takes over the assignments of the others.
  create temporary table same_email on commit drop as
  select c.id, first_value(c.id) over (
    partition by lower(c.email) order by c.created_at, c.id
  ) as kept_id
  from public.contacts c
  where c.workspace_id = legacy;

  insert into public.task_contacts (task_id, contact_id)
  select tc.task_id, s.kept_id
  from public.task_contacts tc
  join same_email s on s.id = tc.contact_id
  where s.id <> s.kept_id
  on conflict do nothing;

  delete from public.contacts c using same_email s where c.id = s.id and s.id <> s.kept_id;
end;
$$;

update public.task_contacts tc
set workspace_id = t.workspace_id
from public.tasks t
where t.id = tc.task_id;

-- ─── Constraints ───────────────────────────────────────────────

alter table public.contacts
  alter column workspace_id set not null,
  add constraint contacts_workspace_id_id_key unique (workspace_id, id),
  add constraint contacts_one_per_member unique (workspace_id, auth_user_id),
  -- Leaving, being removed and deleting the account all end the membership, and the contact with
  -- its name, email and phone goes with it (GDPR: erasure). The tasks stay.
  add constraint contacts_member_fkey
    foreign key (workspace_id, auth_user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade;
create unique index contacts_email_per_workspace on public.contacts (workspace_id, lower(email));
create index contacts_auth_user_id_idx on public.contacts (auth_user_id);

alter table public.tasks
  alter column workspace_id set not null,
  add constraint tasks_workspace_id_id_key unique (workspace_id, id);

-- With the workspace in both keys, a task cannot have an assignee from another workspace. They
-- replace the old keys: with two keys between the same tables, the API refuses to join them.
alter table public.task_contacts
  alter column workspace_id set not null,
  drop constraint task_contacts_task_id_fkey,
  drop constraint task_contacts_contact_id_fkey,
  add constraint task_contacts_task_fkey
    foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade,
  add constraint task_contacts_contact_fkey
    foreign key (workspace_id, contact_id) references public.contacts (workspace_id, id) on delete cascade;
drop index public.task_contacts_contact_id_idx;
create index task_contacts_contact_idx on public.task_contacts (workspace_id, contact_id);
create index task_contacts_task_idx on public.task_contacts (workspace_id, task_id);

-- ─── Privileges ────────────────────────────────────────────────

-- A client may say in which workspace a row is created, and never move it to another one.
grant insert (workspace_id) on public.contacts to authenticated;
grant insert (workspace_id) on public.tasks to authenticated;

-- For tabs that still run the app from before this migration and name no workspace (ADR 0006).
-- Feature 29 drops the default (context/features/plan/29.workspace-management.md).
create function private.own_workspace_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid()) and m.role = 'owner'
  order by m.joined_at, m.workspace_id
  limit 1;
$$;

grant execute on function private.own_workspace_id() to authenticated;

alter table public.contacts alter column workspace_id set default private.own_workspace_id();
alter table public.tasks alter column workspace_id set default private.own_workspace_id();

-- The workspace of an assignment is the one of its task; clients have no grant on the column. It
-- runs with the rights of the caller: for a task they cannot see it stays empty, and the policy
-- refuses the row.
create function private.set_assignment_workspace()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.workspace_id := (select t.workspace_id from public.tasks t where t.id = new.task_id);
  return new;
end;
$$;

create trigger task_contacts_workspace
  before insert on public.task_contacts
  for each row execute function private.set_assignment_workspace();

-- ─── Row level security ────────────────────────────────────────

create policy "contacts are readable by members" on public.contacts
  for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

create policy "contacts can be added by members" on public.contacts
  for insert to authenticated
  with check (workspace_id in (select private.my_workspace_ids()));

create policy "contacts without another account can be edited by members" on public.contacts
  for update to authenticated
  using (
    workspace_id in (select private.my_workspace_ids())
    and (auth_user_id is null or auth_user_id = (select auth.uid()))
  )
  with check (
    workspace_id in (select private.my_workspace_ids())
    and (auth_user_id is null or auth_user_id = (select auth.uid()))
  );

-- The contact of a member goes with the membership only.
create policy "contacts without an account can be deleted by members" on public.contacts
  for delete to authenticated
  using (workspace_id in (select private.my_workspace_ids()) and auth_user_id is null);

create policy "tasks are readable by members" on public.tasks
  for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

create policy "tasks can be added by members" on public.tasks
  for insert to authenticated
  with check (workspace_id in (select private.my_workspace_ids()));

create policy "tasks can be edited by members" on public.tasks
  for update to authenticated
  using (workspace_id in (select private.my_workspace_ids()))
  with check (workspace_id in (select private.my_workspace_ids()));

create policy "tasks can be deleted by members" on public.tasks
  for delete to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

create policy "assignments are readable by members" on public.task_contacts
  for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

-- The foreign key would refuse a contact that is deleted or foreign as well. Refused here, the
-- error stays the one the app knows (`assignee-deleted`).
create policy "assignments can be added by members" on public.task_contacts
  for insert to authenticated
  with check (
    workspace_id in (select private.my_workspace_ids())
    and exists (
      select 1 from public.contacts c
      where c.id = contact_id and c.workspace_id = task_contacts.workspace_id
    )
  );

create policy "assignments can be removed by members" on public.task_contacts
  for delete to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

-- ─── The contact of an account ─────────────────────────────────

-- Its email is the one of the account: an invitation goes to an address, and a member could
-- otherwise show the address of someone else (audit of feature 3, L3).
create function private.keep_account_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from private.account_email(new.auth_user_id) then
    raise exception 'The email address of this contact is the one of its account'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger contacts_account_email
  before insert or update on public.contacts
  for each row when (new.auth_user_id is not null)
  execute function private.keep_account_email();

-- A new address of the account goes to its contacts. Where somebody has added a contact for that
-- address, the two become one.
create function private.copy_account_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  own record;
  added_id uuid;
begin
  for own in select c.id, c.workspace_id from public.contacts c where c.auth_user_id = new.id loop
    select c.id into added_id
    from public.contacts c
    where c.workspace_id = own.workspace_id and c.auth_user_id is null
      and lower(c.email) = lower(new.email);
    if found then
      insert into public.task_contacts (task_id, contact_id)
      select tc.task_id, own.id from public.task_contacts tc where tc.contact_id = added_id
      on conflict do nothing;
      delete from public.contacts where id = added_id;
    end if;
    update public.contacts set email = private.account_email(new.id) where id = own.id;
  end loop;
  return null;
end;
$$;

-- No column list: Auth may name any column in its UPDATE, the WHEN clause decides.
create trigger on_auth_user_email_changed
  after update on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.copy_account_email();

-- One person has one name: a change in one workspace goes to their contacts in the others. The
-- nested update finds nothing left to change, which ends it.
create function private.copy_member_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.contacts c
  set first_name = new.first_name, last_name = new.last_name,
      initials = new.initials, color = new.color
  where c.auth_user_id = new.auth_user_id and c.id <> new.id
    and (c.first_name, c.last_name, c.initials, c.color)
      is distinct from (new.first_name, new.last_name, new.initials, new.color);
  return null;
end;
$$;

create trigger contacts_member_name
  after update on public.contacts
  for each row
  when (
    old.auth_user_id is not null and new.auth_user_id is not null
    and (old.first_name, old.last_name, old.initials, old.color)
      is distinct from (new.first_name, new.last_name, new.initials, new.color)
  )
  execute function private.copy_member_name();

-- ─── Sign-up and demo ──────────────────────────────────────────

-- A small board for one demo visitor: contacts, tasks in every column, assignees, subtasks.
create function private.seed_demo_data(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  anna uuid;
  ben uuid;
  clara uuid;
  david uuid;
  task_id uuid;
begin
  insert into public.contacts (workspace_id, first_name, last_name, email, phone, color, initials)
  values (p_workspace_id, 'Anna', 'Berger', 'anna.berger@example.com', '+49 151 0000001',
          private.avatar_color('Anna'), 'AB')
  returning id into anna;
  insert into public.contacts (workspace_id, first_name, last_name, email, phone, color, initials)
  values (p_workspace_id, 'Ben', 'Krause', 'ben.krause@example.com', '+49 151 0000002',
          private.avatar_color('Ben'), 'BK')
  returning id into ben;
  insert into public.contacts (workspace_id, first_name, last_name, email, phone, color, initials)
  values (p_workspace_id, 'Clara', 'Neumann', 'clara.neumann@example.com', null,
          private.avatar_color('Clara'), 'CN')
  returning id into clara;
  insert into public.contacts (workspace_id, first_name, last_name, email, phone, color, initials)
  values (p_workspace_id, 'David', 'Schulz', 'david.schulz@example.com', '+49 151 0000004',
          private.avatar_color('David'), 'DS')
  returning id into david;

  insert into public.tasks (workspace_id, title, description, status, priority, category, due_date, subtasks)
  values (p_workspace_id, 'Design the landing page',
          'First draft of the hero section and the feature list.',
          'todo', 'medium', 'User Story', current_date + 7,
          '[{"id": "demo-1", "title": "Collect references", "done": true},
            {"id": "demo-2", "title": "Wireframe", "done": false}]'::jsonb)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, anna), (task_id, clara);

  insert into public.tasks (workspace_id, title, description, status, priority, category, due_date)
  values (p_workspace_id, 'Set up the CI pipeline', 'Lint, tests and build on every pull request.',
          'inProgress', 'urgent', 'Technical Task', current_date + 2)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, ben);

  insert into public.tasks (workspace_id, title, description, status, priority, category, due_date, subtasks)
  values (p_workspace_id, 'Review the sign-up flow',
          'Check the texts and the error messages with the team.',
          'awaitingFeedback', 'low', 'User Story', current_date + 14,
          '[{"id": "demo-3", "title": "Texts", "done": true},
            {"id": "demo-4", "title": "Error messages", "done": true}]'::jsonb)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, david), (task_id, anna);

  insert into public.tasks (workspace_id, title, description, status, priority, category, due_date)
  values (p_workspace_id, 'Write the release notes', 'Summarise the changes of the last sprint.',
          'done', 'medium', 'Technical Task', current_date - 3)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, clara);
end;
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_name text;
  last_name text;
  new_workspace uuid;
begin
  if new.is_anonymous then
    -- The quota is per board; this bounds all demo boards together (about 7 MB each at most),
    -- so a script cannot fill the disk for everyone. The nightly cleanup makes room.
    if (select count(*) from auth.users u where u.is_anonymous) > 200 then
      raise exception 'Too many demo boards are in use' using errcode = 'P0001';
    end if;
    insert into public.workspaces (name, demo_user_id)
    values ('Demo workspace', new.id)
    returning id into new_workspace;
    perform private.add_member(new_workspace, new.id, 'owner');
    perform private.seed_demo_data(new_workspace);
    return new;
  end if;

  -- Checked here with the rules of `contacts`, so that a refused sign-up answers with a plain
  -- sentence and not with the name of a constraint and the failing row.
  first_name := trim(coalesce(new.raw_user_meta_data ->> 'first_name', ''));
  last_name := trim(coalesce(new.raw_user_meta_data ->> 'last_name', ''));
  if length(first_name) not between 1 and 50 or length(last_name) > 50
    or first_name ~ '[<>]' or last_name ~ '[<>]' then
    raise exception 'The name is not valid' using errcode = 'P0001';
  end if;
  if private.account_email(new.id) is null then
    raise exception 'The email address is not valid' using errcode = 'P0001';
  end if;

  insert into public.workspaces (name)
  values (first_name || '''s workspace')
  returning id into new_workspace;
  perform private.add_member(new_workspace, new.id, 'owner');
  return new;
end;
$$;

-- The quota of a demo board (50 tasks, 50 contacts, 3 MB of files), now counted per workspace.
create or replace function private.limit_demo_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing integer;
begin
  -- The policy refuses a foreign workspace, but only after this trigger: its answer must not tell
  -- how full the board of somebody else is.
  if (select auth.uid()) is not null
    and new.workspace_id not in (select private.my_workspace_ids()) then
    return new;
  end if;
  if not exists (
    select 1 from public.workspaces w where w.id = new.workspace_id and w.demo_user_id is not null
  ) then
    return new;
  end if;

  -- Parallel requests wait for each other, or they would all count the same rows.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.workspace_id::text, 0));

  if tg_table_name = 'tasks' then
    if (
      select coalesce(sum(octet_length(t.files::text)), 0)
      from public.tasks t
      where t.workspace_id = new.workspace_id and t.id <> new.id
    ) + octet_length(new.files::text) > 3145728 then
      raise exception 'The demo board is full (3 MB of files)' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' then
      return new;
    end if;
    select count(*) into existing from public.tasks where workspace_id = new.workspace_id;
  else
    select count(*) into existing from public.contacts where workspace_id = new.workspace_id;
  end if;
  if existing >= 50 then
    raise exception 'The demo board is full (50 %)', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger tasks_demo_quota
  before insert or update of files on public.tasks
  for each row execute function private.limit_demo_rows();

create trigger contacts_demo_quota
  before insert on public.contacts
  for each row execute function private.limit_demo_rows();

commit;
