-- Lockdown (feature 3, ADR 0005). Before it, RLS was off and `anon` held every privilege,
-- so the public publishable key alone could read, change or truncate all data.
--
-- After it:
-- - `anon` (no session) has no privilege on anything in `public`
-- - registered users share all non-demo rows until workspaces (feature 8)
-- - an anonymous (demo) user sees only the demo rows it owns; a registered user never
--   sees demo rows (restrictive policy on `is_demo`)
-- - nobody deletes a contact that belongs to an account; only the account itself edits it
-- - `owner_id`, `is_demo` and `auth_user_id` are set by defaults and triggers only: the
--   table-level INSERT/UPDATE grants are replaced by column lists, so every new column
--   needs an explicit grant in its migration

-- ─── Privileges ────────────────────────────────────────────────

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from public, anon;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from public, anon;

grant select, delete on public.contacts to authenticated;
grant insert (first_name, last_name, email, phone, color, initials),
      update (first_name, last_name, email, phone, color, initials)
  on public.contacts to authenticated;

grant select, delete on public.tasks to authenticated;
grant insert (title, description, status, priority, category, due_date, subtasks, files),
      update (title, description, status, priority, category, due_date, subtasks, files)
  on public.tasks to authenticated;

grant select, insert (task_id, contact_id), delete on public.task_contacts to authenticated;

-- ─── Row level security ────────────────────────────────────────

alter table public.contacts enable row level security;
alter table public.tasks enable row level security;
alter table public.task_contacts enable row level security;

-- A row is visible when it is shared (not demo) or when it is the caller's own demo row.
-- The restrictive policies below then split the two worlds by the `is_anonymous` claim.

create policy "demo rows only for demo users" on public.contacts
  as restrictive for all to authenticated
  using (is_demo = coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false))
  with check (is_demo = coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create policy "contacts are readable" on public.contacts
  for select to authenticated
  using (not is_demo or owner_id = (select auth.uid()));

create policy "contacts can be added" on public.contacts
  for insert to authenticated
  with check (not is_demo or owner_id = (select auth.uid()));

create policy "contacts without another account can be edited" on public.contacts
  for update to authenticated
  using (
    (not is_demo or owner_id = (select auth.uid()))
    and (auth_user_id is null or auth_user_id = (select auth.uid()))
  )
  with check (
    (not is_demo or owner_id = (select auth.uid()))
    and (auth_user_id is null or auth_user_id = (select auth.uid()))
  );

-- Deleting one's own account (and its contact) is feature 9, through delete-user.
create policy "contacts without an account can be deleted" on public.contacts
  for delete to authenticated
  using ((not is_demo or owner_id = (select auth.uid())) and auth_user_id is null);

create policy "demo rows only for demo users" on public.tasks
  as restrictive for all to authenticated
  using (is_demo = coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false))
  with check (is_demo = coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create policy "tasks are readable" on public.tasks
  for select to authenticated
  using (not is_demo or owner_id = (select auth.uid()));

create policy "tasks can be added" on public.tasks
  for insert to authenticated
  with check (not is_demo or owner_id = (select auth.uid()));

create policy "tasks can be edited" on public.tasks
  for update to authenticated
  using (not is_demo or owner_id = (select auth.uid()))
  with check (not is_demo or owner_id = (select auth.uid()));

create policy "tasks can be deleted" on public.tasks
  for delete to authenticated
  using (not is_demo or owner_id = (select auth.uid()));

-- An assignment follows its task and contact: the subqueries run under the caller's RLS,
-- so a row is visible only when both ends are, and both ends must be in the same world.
create policy "assignments are readable" on public.task_contacts
  for select to authenticated
  using (
    exists (select 1 from public.tasks t where t.id = task_id)
    and exists (select 1 from public.contacts c where c.id = contact_id)
  );

create policy "assignments can be added" on public.task_contacts
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.tasks t
      join public.contacts c on c.id = contact_id
      where t.id = task_id and t.is_demo = c.is_demo
    )
  );

create policy "assignments can be removed" on public.task_contacts
  for delete to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));

-- ─── RPCs ──────────────────────────────────────────────────────
-- security invoker (the default, stated): they run under the caller's RLS. search_path is
-- empty and every name qualified. The course-phase `exception when others` wrapper is gone:
-- the transaction rolls back by itself, and the wrapper hid the error code from the app.

create or replace function public.create_task_with_contacts(task_data jsonb, contact_ids uuid[])
returns public.tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_task public.tasks;
begin
  insert into public.tasks (title, description, status, priority, category, subtasks, files, due_date)
  values (
    task_data ->> 'title',
    task_data ->> 'description',
    task_data ->> 'status',
    task_data ->> 'priority',
    task_data ->> 'category',
    coalesce(task_data -> 'subtasks', '[]'::jsonb),
    coalesce(task_data -> 'files', '[]'::jsonb),
    (task_data ->> 'due_date')::date
  )
  returning * into new_task;

  if array_length(contact_ids, 1) > 0 then
    insert into public.task_contacts (task_id, contact_id)
    select new_task.id, unnest(contact_ids);
  end if;

  return new_task;
end;
$$;

create or replace function public.update_task_with_contacts(
  p_task_id uuid,
  task_data jsonb,
  contact_ids uuid[]
)
returns public.tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated_task public.tasks;
begin
  update public.tasks set
    title       = coalesce(task_data ->> 'title', title),
    description = coalesce(task_data ->> 'description', description),
    status      = coalesce(task_data ->> 'status', status),
    priority    = coalesce(task_data ->> 'priority', priority),
    category    = coalesce(task_data ->> 'category', category),
    subtasks    = coalesce(task_data -> 'subtasks', subtasks),
    files       = coalesce(task_data -> 'files', files),
    due_date    = coalesce((task_data ->> 'due_date')::date, due_date)
  where id = p_task_id
  returning * into updated_task;

  if updated_task.id is null then
    raise exception 'task % not found', p_task_id using errcode = 'P0002';
  end if;

  delete from public.task_contacts where task_id = p_task_id;

  if array_length(contact_ids, 1) > 0 then
    insert into public.task_contacts (task_id, contact_id)
    select updated_task.id, unnest(contact_ids);
  end if;

  return updated_task;
end;
$$;

revoke execute on function public.create_task_with_contacts(jsonb, uuid[]) from public, anon;
revoke execute on function public.update_task_with_contacts(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.create_task_with_contacts(jsonb, uuid[]) to authenticated;
grant execute on function public.update_task_with_contacts(uuid, jsonb, uuid[]) to authenticated;
