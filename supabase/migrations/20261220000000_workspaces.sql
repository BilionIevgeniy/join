-- Workspaces and their members (feature 8, ADR 0013). This migration only adds: contacts and
-- tasks get their workspace in the next one, which switches the policies over.
--
-- Clients only read these tables. Every change goes through a function that checks the caller.

begin;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Set for a demo workspace only: it goes with its visitor, whom the nightly job deletes.
  demo_user_id uuid unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint workspaces_name_valid
    check (length(trim(name)) >= 1 and length(name) <= 80 and name !~ '[<>]')
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member',
  -- The real time, so that two memberships of one transaction still have an order.
  joined_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, user_id),
  constraint workspace_members_role_valid check (role in ('owner', 'member'))
);

-- The primary key starts with the workspace; the policies and the cascade look up by user.
create index workspace_members_user_id_idx on public.workspace_members (user_id);

-- ─── Access ────────────────────────────────────────────────────

-- The workspaces of the caller. `security definer`, or the policy on `workspace_members` would
-- ask itself. Used as `workspace_id in (select private.my_workspace_ids())`, it runs once per
-- statement; a function that takes the workspace of a row would run for every row.
create function private.my_workspace_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid());
$$;

-- A policy calls the function with the rights of the caller. The schema is not exposed by the
-- API, and every other function in it stays closed (ADR 0008).
grant usage on schema private to authenticated;
grant execute on function private.my_workspace_ids() to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

grant select on public.workspaces, public.workspace_members to authenticated;

create policy "workspaces are readable by their members" on public.workspaces
  for select to authenticated
  using (id in (select private.my_workspace_ids()));

create policy "members are readable by members" on public.workspace_members
  for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

-- ─── The last member ───────────────────────────────────────────

-- A workspace without members would keep its contacts where nobody can see or delete them.
-- `security definer`: deleting an account runs as the role of Auth, which has no rights here.
create function private.delete_empty_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two last members who leave at the same time would each still see the other. The lock lets
  -- the second one look again after the first has gone.
  perform 1 from public.workspaces w where w.id = old.workspace_id for update;

  delete from public.workspaces w
  where w.id = old.workspace_id
    and not exists (
      select 1 from public.workspace_members m where m.workspace_id = old.workspace_id
    );
  return null;
end;
$$;

revoke execute on function private.delete_empty_workspace() from public, anon, authenticated;

create trigger workspace_members_last_one
  after delete on public.workspace_members
  for each row execute function private.delete_empty_workspace();

commit;
