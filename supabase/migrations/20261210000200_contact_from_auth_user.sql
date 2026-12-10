-- Every new account gets its contact from the database, not from the browser (feature 3).
-- The course phase upserted the contact from the app on `email`, so anyone could sign up
-- with an existing contact's email and take that row over. Here the row is created by a
-- trigger on `auth.users`, from the names passed in `signUp` options (`user_metadata`).
-- An anonymous (demo) user gets a "Guest" contact and a private demo board instead.
--
-- GoTrue inserts into `auth.users` without a request JWT: `auth.uid()` is null in these
-- functions, so every insert sets `owner_id` and `is_demo` itself instead of using the
-- column defaults.

create schema if not exists private;
revoke all on schema private from public;

-- Mirrors generateAvatarColor (src/app/core/utils/contact.utils.ts); an integration test
-- keeps the two palettes equal.
create function private.avatar_color(name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select (array['#FF7A00', '#FF5EB3', '#6E52FF', '#9327FF',
                '#00BEE8', '#1FD7C1', '#FF745E', '#FFA35E'])[(ascii(name) % 8) + 1];
$$;

-- Mirrors generateInitials.
create function private.initials(first_name text, last_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(left(first_name, 1)) || upper(coalesce(left(last_name, 1), ''));
$$;

-- A small board for one demo visitor: contacts, tasks in every column, assignees, subtasks.
-- Owned by that visitor, so nobody else sees it and it goes when the visitor is deleted.
create function private.seed_demo_data(demo_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  anna uuid;
  ben uuid;
  clara uuid;
  david uuid;
  task_id uuid;
begin
  insert into public.contacts (first_name, last_name, email, phone, color, initials, owner_id, is_demo)
  values ('Anna', 'Berger', 'anna.berger@example.com', '+49 151 0000001',
          private.avatar_color('Anna'), 'AB', demo_user_id, true)
  returning id into anna;
  insert into public.contacts (first_name, last_name, email, phone, color, initials, owner_id, is_demo)
  values ('Ben', 'Krause', 'ben.krause@example.com', '+49 151 0000002',
          private.avatar_color('Ben'), 'BK', demo_user_id, true)
  returning id into ben;
  insert into public.contacts (first_name, last_name, email, phone, color, initials, owner_id, is_demo)
  values ('Clara', 'Neumann', 'clara.neumann@example.com', null,
          private.avatar_color('Clara'), 'CN', demo_user_id, true)
  returning id into clara;
  insert into public.contacts (first_name, last_name, email, phone, color, initials, owner_id, is_demo)
  values ('David', 'Schulz', 'david.schulz@example.com', '+49 151 0000004',
          private.avatar_color('David'), 'DS', demo_user_id, true)
  returning id into david;

  insert into public.tasks (title, description, status, priority, category, due_date, subtasks, owner_id, is_demo)
  values ('Design the landing page', 'First draft of the hero section and the feature list.',
          'todo', 'medium', 'User Story', current_date + 7,
          '[{"id": "demo-1", "title": "Collect references", "done": true},
            {"id": "demo-2", "title": "Wireframe", "done": false}]'::jsonb,
          demo_user_id, true)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, anna), (task_id, clara);

  insert into public.tasks (title, description, status, priority, category, due_date, subtasks, owner_id, is_demo)
  values ('Set up the CI pipeline', 'Lint, tests and build on every pull request.',
          'inProgress', 'urgent', 'Technical Task', current_date + 2, '[]'::jsonb,
          demo_user_id, true)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, ben);

  insert into public.tasks (title, description, status, priority, category, due_date, subtasks, owner_id, is_demo)
  values ('Review the sign-up flow', 'Check the texts and the error messages with the team.',
          'awaitingFeedback', 'low', 'User Story', current_date + 14,
          '[{"id": "demo-3", "title": "Texts", "done": true},
            {"id": "demo-4", "title": "Error messages", "done": true}]'::jsonb,
          demo_user_id, true)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, david), (task_id, anna);

  insert into public.tasks (title, description, status, priority, category, due_date, subtasks, owner_id, is_demo)
  values ('Write the release notes', 'Summarise the changes of the last sprint.',
          'done', 'medium', 'Technical Task', current_date - 3, '[]'::jsonb,
          demo_user_id, true)
  returning id into task_id;
  insert into public.task_contacts (task_id, contact_id) values (task_id, clara);
end;
$$;

create function private.handle_new_user()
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
    insert into public.contacts (first_name, last_name, email, color, initials, auth_user_id, owner_id, is_demo)
    values ('Guest', '', null, '#9327FF', 'G', new.id, new.id, true);
    perform private.seed_demo_data(new.id);
    return new;
  end if;

  first_name := trim(new.raw_user_meta_data ->> 'first_name');
  last_name := trim(coalesce(new.raw_user_meta_data ->> 'last_name', ''));
  if first_name is null or first_name = '' then
    raise exception 'first_name is required in the sign-up metadata';
  end if;

  -- The name checks on public.contacts refuse anything too long or with markup.
  insert into public.contacts (first_name, last_name, email, color, initials, auth_user_id, owner_id, is_demo)
  values (first_name, last_name, new.email, private.avatar_color(first_name),
          private.initials(first_name, last_name), new.id, null, false);
  return new;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
