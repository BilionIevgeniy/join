-- Lost updates (feature 8): two people open the same task, and the second save silently
-- overwrote the first. Every change now raises `version`, and a save names the version its
-- form was opened with.

-- No client grant: only the trigger below writes it.
alter table public.tasks add column version integer not null default 1;

-- A trigger and not the RPC: moves and subtask toggles update the table directly, and the RPC
-- runs with the rights of the caller, who must not write the column.
create function private.raise_task_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

revoke execute on function private.raise_task_version() from public, anon, authenticated;

create trigger tasks_raise_version
  before update on public.tasks
  for each row execute function private.raise_task_version();

-- Saves a task only when nobody has changed it since `expected_version`. PT409 makes PostgREST
-- answer 409. The assignees are written as a difference: a contact that stays assigned keeps
-- its row, so later triggers on `task_contacts` (features 17 and 21) see real changes only.
create function public.update_task_with_contacts(
  p_task_id uuid,
  task_data jsonb,
  contact_ids uuid[],
  expected_version integer
)
returns public.tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_version integer;
  updated_task public.tasks;
begin
  -- The lock makes a parallel save wait, and then see the new version.
  select t.version into current_version
  from public.tasks t
  where t.id = p_task_id
  for update;

  if current_version is null then
    raise exception 'task % not found', p_task_id using errcode = 'P0002';
  end if;
  if current_version is distinct from expected_version then
    raise exception 'task % was changed by someone else', p_task_id using errcode = 'PT409';
  end if;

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

  delete from public.task_contacts tc
  where tc.task_id = p_task_id
    and tc.contact_id <> all (coalesce(contact_ids, '{}'));

  insert into public.task_contacts (task_id, contact_id)
  select distinct p_task_id, picked.id
  from unnest(contact_ids) as picked (id)
  where not exists (
    select 1 from public.task_contacts tc
    where tc.task_id = p_task_id and tc.contact_id = picked.id
  );

  return updated_task;
end;
$$;

revoke execute on function public.update_task_with_contacts(uuid, jsonb, uuid[], integer)
  from public, anon;
grant execute on function public.update_task_with_contacts(uuid, jsonb, uuid[], integer)
  to authenticated;

-- For tabs that still run the app from before this migration (ADR 0006): saves without a check,
-- as before. Feature 29 drops it (context/features/plan/29.workspace-management.md).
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
  current_version integer;
begin
  select t.version into current_version
  from public.tasks t
  where t.id = p_task_id
  for update;

  return public.update_task_with_contacts(p_task_id, task_data, contact_ids, current_version);
end;
$$;
