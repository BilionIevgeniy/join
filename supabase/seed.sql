-- Local development data (`npm run db:reset`). Invented people only; never loaded into a
-- hosted project. Both users sign in with the password `Join-local-1!`.
-- The sign-up trigger creates a workspace and a contact for each from `raw_user_meta_data`.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'maria.hoffmann@example.com',
   extensions.crypt('Join-local-1!', extensions.gen_salt('bf')), now(),
   '{"provider": "email", "providers": ["email"]}',
   '{"first_name": "Maria", "last_name": "Hoffmann"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'jonas.weber@example.com',
   extensions.crypt('Join-local-1!', extensions.gen_salt('bf')), now(),
   '{"provider": "email", "providers": ["email"]}',
   '{"first_name": "Jonas", "last_name": "Weber"}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');

-- As if both had confirmed their address by email: without it, nobody can invite or be invited.
insert into private.proven_addresses (user_id, email)
select id, lower(email) from auth.users
where id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');

-- Maria's workspace is the shared one: Jonas is a member, next to his own workspace.
create temporary table team as
select workspace_id as id from public.workspace_members
where user_id = '11111111-1111-4111-8111-111111111111';
select private.add_member(team.id, '22222222-2222-4222-8222-222222222222', 'member') from team;

-- Contacts without an account and a board with every column filled.
insert into public.contacts (workspace_id, first_name, last_name, email, phone, color, initials)
select team.id, c.*
from team, (values
  ('Lena', 'Fischer', 'lena.fischer@example.com', '+49 160 1000001', '#FF5EB3', 'LF'),
  ('Tim', 'Becker', 'tim.becker@example.com', null, '#1FD7C1', 'TB')
) as c;

insert into public.tasks (workspace_id, id, title, description, status, priority, category, due_date, subtasks)
select team.id, t.*
from team, (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Plan the sprint', 'Pick the stories for the next two weeks.',
   'todo', 'medium', 'User Story', current_date + 5,
   '[{"id": "seed-1", "title": "Estimate", "done": false}]'::jsonb),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Fix the login error message', 'Show the reason in plain words.',
   'inProgress', 'urgent', 'Technical Task', current_date + 1, '[]'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'Update the privacy policy', null,
   'awaitingFeedback', 'low', 'User Story', null, '[]'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'Set up the repository', 'Branch rules and CI.',
   'done', 'medium', 'Technical Task', current_date - 10, '[]')
) as t;

insert into public.task_contacts (task_id, contact_id)
select a.task_id, c.id
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'maria.hoffmann@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'jonas.weber@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'lena.fischer@example.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'tim.becker@example.com')
) as a (task_id, email)
join team on true
join public.contacts c on c.workspace_id = team.id and c.email = a.email;
