-- Baseline: the schema of the production project `join` as it was built in the dashboard
-- during the course phase, read on 2026-12-10. It reproduces prod exactly, including its
-- security holes (RLS disabled, full grants to anon through Supabase's default privileges);
-- the later migrations of feature 3 close them. Never edit this file: prod has it applied.

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null unique,
  phone text,
  color text not null,
  initials text not null,
  created_at timestamptz default now(),
  auth_user_id uuid unique
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'todo',
  priority text not null default 'medium',
  category text not null,
  due_date date,
  subtasks jsonb default '[]'::jsonb,
  created_at timestamptz default now(),
  files jsonb
);

create table public.task_contacts (
  task_id uuid not null references public.tasks (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  primary key (task_id, contact_id)
);

create or replace function public.create_task_with_contacts(task_data jsonb, contact_ids uuid[])
returns public.tasks
language plpgsql
as $function$
declare
  new_task tasks;
begin
  insert into tasks (title, description, status, priority, category, subtasks, files, due_date)
  values (
    task_data->>'title',
    task_data->>'description',
    (task_data->>'status')::text,
    (task_data->>'priority')::text,
    (task_data->>'category')::text,
    coalesce((task_data->'subtasks')::jsonb, '[]'::jsonb),
    coalesce((task_data->'files')::jsonb, '[]'::jsonb),
    (task_data->>'due_date')::date
  )
  returning * into new_task;

  if array_length(contact_ids, 1) > 0 then
    insert into task_contacts (task_id, contact_id)
    select new_task.id, unnest(contact_ids);
  end if;

  return new_task;
exception
  when others then
    raise exception 'create_task_with_contacts failed: %', sqlerrm;
end;
$function$;

create or replace function public.update_task_with_contacts(
  p_task_id uuid,
  task_data jsonb,
  contact_ids uuid[]
)
returns public.tasks
language plpgsql
as $function$
declare
  updated_task tasks;
begin
  update tasks set
    title       = coalesce(task_data->>'title', title),
    description = coalesce(task_data->>'description', description),
    status      = coalesce(task_data->>'status', status::text)::text,
    priority    = coalesce(task_data->>'priority', priority::text)::text,
    category    = coalesce(task_data->>'category', category::text)::text,
    subtasks    = coalesce((task_data->'subtasks')::jsonb, subtasks),
    files       = coalesce((task_data->'files')::jsonb, files),
    due_date    = coalesce((task_data->>'due_date')::date, due_date)
  where id = p_task_id
  returning * into updated_task;

  delete from task_contacts where task_contacts.task_id = p_task_id;

  if array_length(contact_ids, 1) > 0 then
    insert into task_contacts (task_id, contact_id)
    select updated_task.id, unnest(contact_ids);
  end if;

  return updated_task;
exception
  when others then
    raise exception 'update_task_with_contacts failed: %', sqlerrm;
end;
$function$;
