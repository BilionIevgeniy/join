-- Limits for every value a client can write (feature 3 security review). The browser writes
-- through the API with the public key, so the database, not the form, decides what is valid:
-- - a demo visitor (one click, no account) must not be able to fill the database
-- - a registered user must not be able to plant a link or a malformed value that every other
--   user's browser then loads or crashes on (shared data until feature 8)
-- The forms mirror the same limits. Prod data was checked against them on 2026-12-10.
-- CHECK expressions cannot call functions in `private` (clients have no usage on it) nor
-- contain subqueries, so the jsonb shape is checked with SQL/JSON path expressions.

alter table public.tasks
  add constraint tasks_title_valid check (length(trim(title)) between 1 and 200),
  add constraint tasks_description_valid check (description is null or length(description) <= 2000),
  add constraint tasks_status_valid
    check (status in ('todo', 'inProgress', 'awaitingFeedback', 'done')),
  add constraint tasks_priority_valid check (priority in ('urgent', 'medium', 'low')),
  add constraint tasks_category_valid check (category in ('User Story', 'Technical Task')),
  -- Subtasks: at most 50, each { id: string, title: 1–200 chars, done: boolean }.
  add constraint tasks_subtasks_valid check (
    jsonb_typeof(subtasks) = 'array'
    and jsonb_array_length(subtasks) <= 50
    -- strict: lax mode would look inside a nested array and accept [[{...}]]
    and not subtasks @? 'strict $[*] ? (@.type() != "object")'
    and not subtasks @? '$[*] ? (!exists(@.id) || @.id.type() != "string"
                                 || !exists(@.done) || @.done.type() != "boolean"
                                 || !exists(@.title) || @.title.type() != "string"
                                 || !(@.title like_regex "^.{1,200}$" flag "s"))'
  ),
  -- Files: at most 10 images inlined as data URLs (Storage in feature 10), 3 MB in all (the
  -- app compresses each image before upload). Anything else in `data` (an https link) would
  -- be loaded by every viewer's browser.
  add constraint tasks_files_valid check (
    jsonb_typeof(files) = 'array'
    and jsonb_array_length(files) <= 10
    and pg_column_size(files) <= 3145728
    and not files @? 'strict $[*] ? (@.type() != "object")'
    and not files @? '$[*] ? (!exists(@.data) || @.data.type() != "string"
                              || !(@.data like_regex "^data:image/(png|jpeg);base64,")
                              || !exists(@.name) || @.name.type() != "string")'
  );

alter table public.contacts
  add constraint contacts_email_valid
    check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add constraint contacts_phone_valid check (phone is null or length(phone) <= 30),
  add constraint contacts_color_valid check (color ~ '^#[0-9A-Fa-f]{6}$'),
  add constraint contacts_initials_valid check (length(initials) between 1 and 2);

-- A demo board has room to try everything, not to store data: 50 tasks, 50 contacts and
-- 20 MB of files per visitor (the seeded board uses 4 tasks and 5 contacts). Registered users
-- have no quota until email confirmation (feature 9) and Storage (feature 10).
-- The trigger is `security definer` to count the visitor's rows without RLS in the way.
create function private.limit_demo_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing integer;
begin
  if tg_table_name = 'tasks' then
    if (
      select coalesce(sum(pg_column_size(t.files)), 0)
      from public.tasks t
      where t.owner_id = new.owner_id and t.id <> new.id
    ) + pg_column_size(new.files) > 20971520 then
      raise exception 'The demo board is full (20 MB of files)' using errcode = 'P0001';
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

revoke execute on function private.limit_demo_rows() from public, anon, authenticated;

create trigger tasks_demo_quota
  before insert or update of files on public.tasks
  for each row when (new.is_demo)
  execute function private.limit_demo_rows();

create trigger contacts_demo_quota
  before insert on public.contacts
  for each row when (new.is_demo)
  execute function private.limit_demo_rows();
