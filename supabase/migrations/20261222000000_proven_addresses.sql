-- Feature 9: which email address an account has proven (ADR 0016). Until now an account counted as
-- proven once a confirmation mail had been sent and its address was confirmed. That says nothing
-- about WHICH address: after a change the proof went on to the new one. Now the proof is a row that
-- names the address, written only for a session that was opened with a link from a mail.
begin;

create table private.proven_addresses (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email = lower(email)),
  proven_at timestamptz not null default now()
);

alter table private.proven_addresses enable row level security;
revoke all on private.proven_addresses from public, anon, authenticated;

-- A token stays valid for up to an hour after its session has ended. Whoever held an account under
-- somebody's address must not use what the owner of the mailbox has proven in the meantime.
create function private.has_live_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = ((select auth.jwt()) ->> 'session_id')::uuid and s.user_id = (select auth.uid())
  );
$$;

revoke execute on function private.has_live_session() from public, anon, authenticated;

-- Same signature, so every caller keeps working. Accounts from before have no row: they prove
-- their address by setting a new password through a mail. Asked about the caller, it also wants
-- their session to be alive; the trigger below asks about an account without being its user.
create or replace function private.proven_email(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.email
  from private.proven_addresses p
  join auth.users u on u.id = p.user_id and lower(u.email) = p.email
  where p.user_id = p_user_id
    and not u.is_anonymous
    and u.email_confirmed_at is not null
    and (p_user_id is distinct from (select auth.uid()) or private.has_live_session());
$$;

-- Notes that the caller has opened a link from a mail to their address. `amr` is part of the signed
-- token: Auth writes `otp` there for such a link and `password` for a sign-in. The token also has
-- to name the address of today: an administrator may have changed it since. Calling it again changes
-- nothing but the time.
create function public.confirm_own_email()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.proven_addresses as p (user_id, email)
  select u.id, lower(u.email)
  from auth.users u
  where u.id = (select auth.uid())
    and not u.is_anonymous
    and u.email <> ''
    and lower(u.email) = lower((select auth.jwt()) ->> 'email')
    and private.has_live_session()
    and coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb) @> '[{"method": "otp"}]'::jsonb
  on conflict (user_id) do update set email = excluded.email, proven_at = now();
  if not found then
    raise exception 'This session was not opened with a link from an email' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.confirm_own_email() from public, anon;
grant execute on function public.confirm_own_email() to authenticated;

-- ─── No change of the address by the user ──────────────────────

-- With the confirmation off, one link in the OLD mailbox changes the address, and its session says
-- `otp` as well: it would prove an address nobody opened a mail of. JOIN has no screen for a change
-- of the address, so it is refused. An administrator writes `email` directly and still can. The
-- conversion of a demo account (feature 9, second part) revisits this.
create function private.refuse_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'The email address of an account cannot be changed yet' using errcode = 'P0001';
end;
$$;

revoke execute on function private.refuse_email_change() from public, anon, authenticated;

create trigger on_auth_user_email_change_refused
  before update on auth.users
  for each row
  when (
    -- A new request,
    (coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change)
    -- or one that was open before this migration.
    or (coalesce(old.email_change, '') <> '' and new.email is distinct from old.email
        and lower(new.email) = lower(old.email_change))
  )
  execute function private.refuse_email_change();

-- ─── Invitations of a deleted account ──────────────────────────

-- Before the delete: afterwards the proof may already be gone with the account. It returns `old`,
-- as a `before` trigger that returns null cancels the delete without an error.
drop trigger on_auth_user_deleted_invitations on auth.users;

create or replace function private.delete_invitations_to_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.workspace_invitations i where i.email = private.proven_email(old.id);
  return old;
end;
$$;

create trigger on_auth_user_deleted_invitations
  before delete on auth.users
  for each row
  execute function private.delete_invitations_to_account();

commit;
