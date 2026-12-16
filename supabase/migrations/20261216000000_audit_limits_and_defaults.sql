-- Follow-up of the full security audit after feature 3: size limits that the first limits
-- missed, a race in the demo quota, and default privileges that looked closed but were not.
--
-- The checks are added validated. The data of both hosted projects is compared with them
-- right before the release; the query is in the pull request.

-- ─── Sizes ─────────────────────────────────────────────────────

-- The first checks measured the trimmed text, so leading or trailing spaces did not count;
-- and they limited the number of subtasks and their titles, not the whole value.
-- 64 KB holds 50 subtasks with the longest title the form allows.
alter table public.tasks
  add constraint tasks_title_size check (length(title) <= 200),
  add constraint tasks_subtasks_size check (octet_length(subtasks::text) <= 65536);

alter table public.contacts
  add constraint contacts_names_size check (length(first_name) <= 50 and length(last_name) <= 50);

-- Auth merges every `updateUser({ data })` into `raw_user_meta_data` without a total limit.
-- Only a change of the metadata is checked, so an account that is over the limit already can
-- still sign in. (A WHEN clause cannot name OLD on a trigger that also fires on INSERT.)
-- `full_name` is shorter still: Auth copies it into every row of its audit log, and the app
-- does not set it.
create function private.limit_user_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.raw_user_meta_data is distinct from old.raw_user_meta_data)
    and (
      octet_length(new.raw_user_meta_data::text) > 8192
      or length(new.raw_user_meta_data ->> 'full_name') > 100
    ) then
    raise exception 'The user metadata is too large' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger on_auth_user_metadata_size
  before insert or update on auth.users
  for each row execute function private.limit_user_metadata();

-- ─── Demo quota ────────────────────────────────────────────────

-- Parallel requests counted the rows before the others had committed and all passed. One
-- lock per visitor makes them wait for each other; it ends with the transaction.
-- The files quota drops from 20 MB to 3 MB, since one address may start 30 demos an hour, and
-- it counts the real size: Postgres stores a repetitive value compressed, but every read of
-- the board unpacks and sends all of it.
create or replace function private.limit_demo_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 0));

  if tg_table_name = 'tasks' then
    if (
      select coalesce(sum(octet_length(t.files::text)), 0)
      from public.tasks t
      where t.owner_id = new.owner_id and t.id <> new.id
    ) + octet_length(new.files::text) > 3145728 then
      raise exception 'The demo board is full (3 MB of files)' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' then
      return new;
    end if;
    select count(*) into existing from public.tasks where owner_id = new.owner_id;
  else
    select count(*) into existing from public.contacts where owner_id = new.owner_id;
  end if;
  if existing >= 50 then
    raise exception 'The demo board is full (50 %)', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ─── Sign-up ───────────────────────────────────────────────────

-- The capital form of one letter can be two ('ß' → 'SS'), and `contacts` allows two initials
-- in all: keep one letter per name. Mirrors generateInitials in the app.
create or replace function private.initials(first_name text, last_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(upper(left(first_name, 1)), 1) || left(upper(coalesce(left(last_name, 1), '')), 1);
$$;

-- A refused sign-up answered with the constraint name and the failing row. Every value that
-- comes from the caller is checked here first, with the rules of the table checks on
-- `contacts`, so the answer is a plain sentence.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  first_name text;
  last_name text;
begin
  if new.is_anonymous then
    -- The quota is per visitor; this bounds all demo boards together (about 7 MB each at
    -- most), so a script cannot fill the disk for everyone. The nightly cleanup makes room.
    if (select count(*) from auth.users u where u.is_anonymous) > 200 then
      raise exception 'Too many demo boards are in use' using errcode = 'P0001';
    end if;
    insert into public.contacts (first_name, last_name, email, color, initials, auth_user_id, owner_id, is_demo)
    values ('Guest', '', null, '#9327FF', 'G', new.id, new.id, true);
    perform private.seed_demo_data(new.id);
    return new;
  end if;

  first_name := trim(coalesce(new.raw_user_meta_data ->> 'first_name', ''));
  last_name := trim(coalesce(new.raw_user_meta_data ->> 'last_name', ''));
  if length(first_name) not between 1 and 50 or length(last_name) > 50
    or first_name ~ '[<>]' or last_name ~ '[<>]' then
    raise exception 'The name is not valid' using errcode = 'P0001';
  end if;
  if new.email is null or length(new.email) > 254
    or new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'The email address is not valid' using errcode = 'P0001';
  end if;

  insert into public.contacts (first_name, last_name, email, color, initials, auth_user_id, owner_id, is_demo)
  values (first_name, last_name, new.email, private.avatar_color(first_name),
          private.initials(first_name, last_name), new.id, null, false);
  return new;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;

-- ─── Audit log ─────────────────────────────────────────────────

-- Auth writes every sign-in and token refresh, with the IP address, and never deletes them.
-- 90 days are enough to look into an incident; keeping personal data longer needs a reason.
select cron.schedule(
  'delete-old-auth-audit-log',
  '30 3 * * *',
  $$delete from auth.audit_log_entries where created_at < now() - interval '90 days'$$
);

-- ─── Default privileges ────────────────────────────────────────

-- Postgres lets everybody execute a new function, and a default privilege set for one
-- schema cannot take that away (the lockdown migration tried): the revoke has to be global.
alter default privileges for role postgres revoke execute on functions from public;

-- The lockdown migration closed the defaults for `anon` only. From now on a new table,
-- sequence or function in `public` is closed for every client role until its own migration
-- grants what the app needs. Existing grants do not change.
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from authenticated;
alter default privileges for role postgres in schema public revoke all on functions from authenticated;
