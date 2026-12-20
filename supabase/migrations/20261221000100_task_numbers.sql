-- A short name for a task: #42, unique in its workspace and never used again (feature 29,
-- ADR 0015). The counter is on the workspace: `max(number) + 1` would give the number of a deleted
-- task to the next one, and the same number to two tasks created at once.

begin;
set local lock_timeout = '15s';
lock table public.workspaces, public.tasks in access exclusive mode;

alter table public.workspaces add column last_task_number integer not null default 0;
-- No client grant: only the trigger below writes it.
alter table public.tasks add column number integer;

-- Without the version trigger: a number is no change by anyone, and every open edit form would
-- report a conflict.
alter table public.tasks disable trigger tasks_raise_version;
update public.tasks t
set number = numbered.position
from (
  select id, row_number() over (partition by workspace_id order by created_at, id) as position
  from public.tasks
) numbered
where numbered.id = t.id;
alter table public.tasks enable trigger tasks_raise_version;

update public.workspaces w
set last_task_number = filled.last_number
from (
  select workspace_id, max(number) as last_number from public.tasks group by workspace_id
) filled
where filled.workspace_id = w.id;

alter table public.tasks
  alter column number set not null,
  add constraint tasks_number_per_workspace unique (workspace_id, number);

-- The update locks the workspace until the insert has committed, so the next one counts on.
-- `security definer`: clients cannot write `workspaces`.
create function private.set_task_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The policy refuses a foreign workspace, but only after this trigger, which must not lock it.
  -- Without a user it is the sign-up that fills a demo board, or the service role.
  if (select auth.uid()) is not null
    and new.workspace_id not in (select private.my_workspace_ids()) then
    return new;
  end if;
  update public.workspaces w
  set last_task_number = w.last_task_number + 1
  where w.id = new.workspace_id
  returning w.last_task_number into new.number;
  return new;
end;
$$;

create trigger tasks_number
  before insert on public.tasks
  for each row execute function private.set_task_number();

commit;
