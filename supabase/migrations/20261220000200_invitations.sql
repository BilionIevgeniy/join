-- Invitations, leaving and removing (feature 8, ADR 0013). Nobody is put into a workspace without
-- their consent: an owner invites an email address, and whoever has proven to own it accepts.
--
-- Error codes of the app's own rules, which the repositories map (never the text):
--   JN001 the caller has not proven their email address    JN002 already a member
--   JN003 too many open invitations                        JN004 the owner cannot leave
--   P0002 nothing there, or not for this caller: one answer, so that an id tells nothing

begin;

-- No grant and no policy: an address belongs to a person who may not know JOIN, so it is reached
-- through the functions below only.
create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text not null,
  status text not null default 'pending',
  -- An account can always be deleted, whatever it has sent.
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  answered_at timestamptz,
  constraint workspace_invitations_email_valid check (
    length(email) <= 254 and email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  constraint workspace_invitations_status_valid check (status in ('pending', 'accepted', 'declined')),
  constraint workspace_invitations_answered check ((status = 'pending') = (answered_at is null))
);

create unique index workspace_invitations_one_pending
  on public.workspace_invitations (workspace_id, email) where status = 'pending';
create index workspace_invitations_email_idx on public.workspace_invitations (email);
create index workspace_invitations_invited_by_idx on public.workspace_invitations (invited_by);

alter table public.workspace_invitations enable row level security;

-- ─── Helpers ───────────────────────────────────────────────────

-- The address of an account that has opened a link sent to it, else null. `email_confirmed_at`
-- alone proves nothing: while Auth asks for no confirmation, it sets it for every sign-up, and
-- whoever registers an invited address first would get in. Only a mail that was really sent sets
-- `confirmation_sent_at`. So invitations are off until feature 9 turns the confirmation on. It must
-- stay on from then: without it, a second sign-up confirms an account whose mail nobody opened.
create function private.proven_email(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email)
  from auth.users u
  where u.id = p_user_id
    and not u.is_anonymous
    and u.email_confirmed_at is not null
    and u.confirmation_sent_at is not null;
$$;

-- Refuses everyone but the owner, with the same answer for a workspace that does not exist. It
-- locks the workspace, so that the actions of an owner on it run one after the other.
create function private.require_owner(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.workspaces w
  join public.workspace_members m on m.workspace_id = w.id
  where w.id = p_workspace_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  for update of w;
  if not found then
    raise exception 'Only the owner of the workspace can do this' using errcode = '42501';
  end if;
end;
$$;

-- For the same reason a mail from before today proves nothing. An account that is still waiting for
-- its confirmation asks for a new mail.
update auth.users set confirmation_sent_at = null where confirmation_sent_at is not null;

-- ─── Inviting ──────────────────────────────────────────────────

-- Never looks for an account with the address, so neither the answer nor its time tells whether
-- there is one. Inviting again renews the invitation.
create function public.invite_member(p_workspace_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invited_email text := lower(trim(p_email));
begin
  perform private.require_owner(p_workspace_id);
  -- A demo visitor has no address, so this refuses them as well.
  if private.proven_email((select auth.uid())) is null then
    raise exception 'The inviter has not confirmed their email address' using errcode = 'JN001';
  end if;

  -- The owner sees the members and their addresses anyway.
  if exists (
    select 1 from public.contacts c
    where c.workspace_id = p_workspace_id and c.auth_user_id is not null
      and lower(c.email) = invited_email
  ) then
    raise exception 'This person is already a member' using errcode = 'JN002';
  end if;

  if (
    select count(*) from public.workspace_invitations i
    where i.workspace_id = p_workspace_id and i.status = 'pending' and i.expires_at > now()
      and i.email <> invited_email
  ) >= 20 then
    raise exception 'The workspace has 20 open invitations' using errcode = 'JN003';
  end if;

  insert into public.workspace_invitations (workspace_id, email, invited_by)
  values (p_workspace_id, invited_email, (select auth.uid()))
  on conflict (workspace_id, email) where status = 'pending'
  do update set invited_by = excluded.invited_by, created_at = excluded.created_at,
                expires_at = excluded.expires_at;
end;
$$;

-- ─── Answering ─────────────────────────────────────────────────

-- The open invitations of the caller. They are no member yet, so the policies hide the workspace
-- and the inviter from them: this gives the two names and nothing else.
create function public.my_invitations()
returns table (id uuid, workspace_name text, inviter_name text, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, w.name, trim(c.first_name || ' ' || c.last_name), i.expires_at
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  left join public.contacts c on c.workspace_id = i.workspace_id and c.auth_user_id = i.invited_by
  where i.email = private.proven_email((select auth.uid()))
    and i.status = 'pending' and i.expires_at > now()
  order by i.created_at, i.id;
$$;

-- Ends an open invitation of the caller and returns its workspace. The lock lets only one of two
-- answers through.
create function private.answer_invitation(p_id uuid, p_status text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  answered_workspace uuid;
begin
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

-- Makes the caller a member and returns the workspace, so the app can open it.
create function public.accept_invitation(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  joined_workspace uuid := private.answer_invitation(p_id, 'accepted');
begin
  -- Invited at two addresses, they may be in already: then the invitation is only used up.
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = joined_workspace and m.user_id = (select auth.uid())
  ) then
    perform private.add_member(joined_workspace, (select auth.uid()), 'member');
  end if;
  return joined_workspace;
end;
$$;

create function public.decline_invitation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.answer_invitation(p_id, 'declined');
end;
$$;

-- ─── Leaving and removing ──────────────────────────────────────

-- The contact of the member and its assignments go with the membership; the tasks stay.
create function public.leave_workspace(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  own_role text;
begin
  select m.role into own_role
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Not a member of this workspace' using errcode = 'P0002';
  end if;
  -- Handing over and deleting a workspace come with feature 29.
  if own_role = 'owner' then
    raise exception 'The owner cannot leave the workspace' using errcode = 'JN004';
  end if;
  delete from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid());
end;
$$;

create function public.remove_member(p_workspace_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_owner(p_workspace_id);
  if p_user_id = (select auth.uid()) then
    raise exception 'The owner cannot leave the workspace' using errcode = 'JN004';
  end if;
  -- Or they could come back through a second invitation, which the owner cannot see until 29.
  delete from public.workspace_invitations i
  where i.workspace_id = p_workspace_id and i.status = 'pending'
    and i.email = private.proven_email(p_user_id);

  delete from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = p_user_id;
  if not found then
    raise exception 'Not a member of this workspace' using errcode = 'P0002';
  end if;
end;
$$;

grant execute on function
  public.invite_member(uuid, text),
  public.my_invitations(),
  public.accept_invitation(uuid),
  public.decline_invitation(uuid),
  public.leave_workspace(uuid),
  public.remove_member(uuid, uuid)
to authenticated;

-- ─── Creating a task in a workspace ────────────────────────────

create function public.create_task_with_contacts(
  task_data jsonb,
  contact_ids uuid[],
  p_workspace_id uuid
)
returns public.tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_task public.tasks;
begin
  insert into public.tasks
    (workspace_id, title, description, status, priority, category, subtasks, files, due_date)
  values (
    p_workspace_id,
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

  insert into public.task_contacts (task_id, contact_id)
  select distinct new_task.id, picked.id
  from unnest(contact_ids) as picked (id);

  return new_task;
end;
$$;

grant execute on function public.create_task_with_contacts(jsonb, uuid[], uuid) to authenticated;

-- For tabs with the app from before workspaces: the own workspace. Feature 29 drops it.
create or replace function public.create_task_with_contacts(task_data jsonb, contact_ids uuid[])
returns public.tasks
language sql
security invoker
set search_path = ''
as $$
  select public.create_task_with_contacts(task_data, contact_ids, private.own_workspace_id());
$$;

-- ─── Erasure ───────────────────────────────────────────────────

-- An invitation is kept for 30 days after its answer or its end, to see what happened; then the
-- address goes.
select cron.schedule(
  'delete-old-invitations',
  '45 3 * * *',
  $$delete from public.workspace_invitations
    where coalesce(answered_at, expires_at) < now() - interval '30 days'$$
);

-- Deleting an account erases the invitations to its address at once. Only for a proven address:
-- an account under a foreign address must not be able to cancel what was sent to its real owner.
create function private.delete_invitations_to_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.workspace_invitations i where i.email = lower(old.email);
  return null;
end;
$$;

create trigger on_auth_user_deleted_invitations
  after delete on auth.users
  for each row
  when (old.email_confirmed_at is not null and old.confirmation_sent_at is not null)
  execute function private.delete_invitations_to_account();

commit;
