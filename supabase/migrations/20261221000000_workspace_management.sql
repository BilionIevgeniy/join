-- Managing workspaces (feature 29, ADR 0015): create, rename, hand over, delete, withdraw an
-- invitation. One rule holds everywhere: every account owns at least one workspace. Signing in
-- needs an own contact, and contacts hang on memberships. An owner can remove a member at any
-- time, so only a workspace of one's own is safe.
--
-- Locks are taken in one order, or two actions could block each other: the caller (create, hand
-- over, delete), then the workspace, then memberships and invitations.
--
-- New error codes, which the repositories map:
--   JN005 too many own workspaces    JN006 the account owns a workspace with other members

begin;
-- A waiting lock on these tables holds up every request behind it.
set local lock_timeout = '15s';

-- At most one owner; the functions below never leave a workspace without one.
create unique index workspace_members_one_owner
  on public.workspace_members (workspace_id) where role = 'owner';

-- ─── Helpers ───────────────────────────────────────────────────

create function private.is_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- As before, with a second look: whoever waited for the lock may have handed the workspace over
-- meanwhile. The first look keeps strangers from locking a workspace they know the id of.
create or replace function private.require_owner(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_owner(p_workspace_id) then
    perform 1 from public.workspaces w where w.id = p_workspace_id for update;
    if private.is_owner(p_workspace_id) then
      return;
    end if;
  end if;
  raise exception 'Only the owner of the workspace can do this' using errcode = '42501';
end;
$$;

-- A demo board belongs to its visitor and goes with them: it keeps its name and its owner.
create function private.require_team_owner(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_owner(p_workspace_id);
  if exists (
    select 1 from public.workspaces w where w.id = p_workspace_id and w.demo_user_id is not null
  ) then
    raise exception 'A demo workspace cannot be changed' using errcode = '42501';
  end if;
end;
$$;

-- Lets the caller create, hand over or delete one workspace at a time: two at once would each
-- still count the other one.
create function private.lock_caller()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('workspaces of ' || (select auth.uid())::text, 0)
  );
$$;

create function private.add_own_workspace(p_user_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace uuid;
begin
  insert into public.workspaces (name) values (p_name) returning id into new_workspace;
  perform private.add_member(new_workspace, p_user_id, 'owner');
  return new_workspace;
end;
$$;

-- A new workspace for a caller who is about to give up the only one they own, else null. It runs
-- before that: the new contact takes the name from the old one.
create function private.replace_last_workspace(p_workspace_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  first_name text;
  new_name text;
begin
  if exists (
    select 1 from public.workspace_members m
    where m.user_id = caller and m.role = 'owner' and m.workspace_id <> p_workspace_id
  ) then
    return null;
  end if;
  select c.first_name into first_name from public.contacts c
  where c.workspace_id = p_workspace_id and c.auth_user_id = caller;
  -- Most workspaces still have the name from the sign-up. Two of one name could not be told apart.
  new_name := first_name || '''s workspace';
  if exists (
    select 1 from public.workspaces w where w.id = p_workspace_id and w.name = new_name
  ) then
    new_name := first_name || '''s new workspace';
  end if;
  return private.add_own_workspace(caller, new_name);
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

  perform private.add_own_workspace(new.id, first_name || '''s workspace');
  return new;
end;
$$;

-- Whoever owns none today, for whatever reason.
do $$
declare
  account record;
begin
  for account in
    select u.id from auth.users u
    where not u.is_anonymous and not exists (
      select 1 from public.workspace_members m where m.user_id = u.id and m.role = 'owner'
    )
  loop
    perform private.add_own_workspace(account.id, coalesce((
      select c.first_name from public.contacts c
      where c.auth_user_id = account.id order by c.created_at, c.id limit 1
    ), 'Member') || '''s workspace');
  end loop;
end;
$$;

-- ─── Create, rename, delete, hand over ─────────────────────────

create function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  new_workspace uuid;
begin
  -- A second workspace of a demo visitor would be no demo board and have no quota.
  if not exists (select 1 from auth.users u where u.id = caller and not u.is_anonymous) then
    raise exception 'Sign up to create a workspace' using errcode = '42501';
  end if;
  perform private.lock_caller();
  -- Against abuse. Workspaces somebody hands over do not stop at it.
  if (
    select count(*) from public.workspace_members m where m.user_id = caller and m.role = 'owner'
  ) >= 10 then
    raise exception 'You own 10 workspaces' using errcode = 'JN005';
  end if;

  insert into public.workspaces (name) values (trim(p_name)) returning id into new_workspace;
  perform private.add_member(new_workspace, caller, 'owner');
  return new_workspace;
end;
$$;

create function public.rename_workspace(p_workspace_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_team_owner(p_workspace_id);
  update public.workspaces w set name = trim(p_name) where w.id = p_workspace_id;
end;
$$;

-- Everything in the workspace goes with it, by the foreign keys. Returns the new workspace of a
-- caller who owned no other one, so that the app can open it; else no row.
create function public.delete_workspace(p_workspace_id uuid)
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  replacement uuid;
begin
  perform private.lock_caller();
  perform private.require_team_owner(p_workspace_id);
  replacement := private.replace_last_workspace(p_workspace_id);
  delete from public.workspaces w where w.id = p_workspace_id;
  return query select w.id, w.name from public.workspaces w where w.id = replacement;
end;
$$;

-- The caller stays as a member. Returns the same as `delete_workspace`.
create function public.transfer_ownership(p_workspace_id uuid, p_user_id uuid)
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  replacement uuid;
begin
  perform private.lock_caller();
  perform private.require_team_owner(p_workspace_id);
  perform 1 from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = p_user_id and m.role = 'member'
  for update;
  if not found then
    raise exception 'Not a member of this workspace' using errcode = 'P0002';
  end if;

  replacement := private.replace_last_workspace(p_workspace_id);
  -- In this order: the index allows no two owners, not even within a transaction.
  update public.workspace_members m set role = 'member'
  where m.workspace_id = p_workspace_id and m.user_id = caller;
  update public.workspace_members m set role = 'owner'
  where m.workspace_id = p_workspace_id and m.user_id = p_user_id;
  return query select w.id, w.name from public.workspaces w where w.id = replacement;
end;
$$;

-- ─── Open invitations ──────────────────────────────────────────

-- For the owner only, who has typed these addresses: they belong to people who may not know JOIN.
create function public.pending_invitations(p_workspace_id uuid)
returns table (id uuid, email text, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_owner(p_workspace_id) then
    raise exception 'Only the owner of the workspace can do this' using errcode = '42501';
  end if;
  return query
    select i.id, i.email, i.expires_at
    from public.workspace_invitations i
    where i.workspace_id = p_workspace_id and i.status = 'pending' and i.expires_at > now()
    order by i.created_at, i.id;
end;
$$;

-- Deletes the row, and the address with it.
create function public.revoke_invitation(p_workspace_id uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_owner(p_workspace_id);
  delete from public.workspace_invitations i
  where i.id = p_id and i.workspace_id = p_workspace_id and i.status = 'pending';
  if not found then
    raise exception 'There is no such open invitation' using errcode = 'P0002';
  end if;
end;
$$;

-- As before, but the workspace is locked before the invitation, like everywhere else: an owner
-- who withdraws it at the same moment holds the workspace and waits for the invitation.
create or replace function private.answer_invitation(p_id uuid, p_status text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  answered_workspace uuid;
begin
  perform 1 from public.workspaces w
  where w.id = (
    select i.workspace_id from public.workspace_invitations i
    where i.id = p_id and i.email = private.proven_email((select auth.uid()))
  )
  for key share;

  update public.workspace_invitations i
  set status = p_status, answered_at = now()
  where i.id = p_id
    and i.email = private.proven_email((select auth.uid()))
    and i.status = 'pending' and i.expires_at > now()
  returning i.workspace_id into answered_workspace;
  if not found then
    raise exception 'There is no such open invitation' using errcode = 'P0002';
  end if;
  return answered_workspace;
end;
$$;

-- ─── Leaving ───────────────────────────────────────────────────

-- As before, but the workspace is locked before the membership, which a handover may be changing.
create or replace function public.leave_workspace(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  own_role text;
begin
  -- Only a member gets to lock it.
  perform 1 from public.workspaces w
  where w.id = p_workspace_id and w.id in (select private.my_workspace_ids())
  for update;

  select m.role into own_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Not a member of this workspace' using errcode = 'P0002';
  end if;
  if own_role = 'owner' then
    raise exception 'The owner cannot leave the workspace' using errcode = 'JN004';
  end if;
  delete from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
end;
$$;

-- ─── Deleting an account ───────────────────────────────────────

-- The other members would keep a workspace nobody can manage. `delete-user` asks first and answers
-- in plain words; this holds for a change in between, the dashboard and the admin API.
create function private.refuse_owner_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- All of them, not only the own ones: one may be handed to this account right now.
  perform 1 from public.workspaces w
  where w.id in (select m.workspace_id from public.workspace_members m where m.user_id = old.id)
  order by w.id
  for update;

  if exists (
    select 1
    from public.workspace_members own
    join public.workspace_members other
      on other.workspace_id = own.workspace_id and other.user_id <> own.user_id
    where own.user_id = old.id and own.role = 'owner'
  ) then
    raise exception 'The account owns a workspace with other members' using errcode = 'JN006';
  end if;
  return old;
end;
$$;

create trigger on_auth_user_deletion_owner
  before delete on auth.users
  for each row execute function private.refuse_owner_deletion();

-- ─── Privileges ────────────────────────────────────────────────

grant execute on function
  public.create_workspace(text),
  public.rename_workspace(uuid, text),
  public.delete_workspace(uuid),
  public.transfer_ownership(uuid, uuid),
  public.pending_invitations(uuid),
  public.revoke_invitation(uuid, uuid)
to authenticated;

commit;
