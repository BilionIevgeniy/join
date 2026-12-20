-- What the API cannot show: two owners, and numbers for tasks from before they had one. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000011', 'authenticated',
   'authenticated', 'first.owner@example.com', '{"first_name": "First"}'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000012', 'authenticated',
   'authenticated', 'second.owner@example.com', '{"first_name": "Second"}');
insert into public.workspaces (id, name) values ('99999999-0000-4000-8000-000000000011', 'Team');
insert into public.workspace_members (workspace_id, user_id, role)
values ('99999999-0000-4000-8000-000000000011', 'dddddddd-0000-4000-8000-000000000011', 'owner');

select throws_ok(
  $$insert into public.workspace_members (workspace_id, user_id, role)
    values ('99999999-0000-4000-8000-000000000011', 'dddddddd-0000-4000-8000-000000000012', 'owner')$$,
  '23505', null, 'a workspace has one owner, whoever writes');
select is_empty(
  $$select 1 from auth.users u where u.email like '%.owner@example.com' and not exists (
      select 1 from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
      where m.user_id = u.id and m.role = 'owner' and w.name like '%''s workspace')$$,
  'a sign-up still gets its own workspace');

-- The number is the one of the counter, whatever the insert says.
insert into public.tasks (workspace_id, title, category, number)
values ('99999999-0000-4000-8000-000000000011', 'One', 'User Story', 7),
       ('99999999-0000-4000-8000-000000000011', 'Two', 'User Story', 7);
select results_eq(
  $$select title, number from public.tasks
    where workspace_id = '99999999-0000-4000-8000-000000000011' order by number$$,
  $$values ('One', 1), ('Two', 2)$$, 'tasks are counted from 1');

delete from public.tasks
where workspace_id = '99999999-0000-4000-8000-000000000011' and number = 2;
insert into public.tasks (workspace_id, title, category)
values ('99999999-0000-4000-8000-000000000011', 'Three', 'User Story');
select is(
  (select number from public.tasks
   where workspace_id = '99999999-0000-4000-8000-000000000011' and title = 'Three'),
  3, 'the number of a deleted task is not used again');

select is_empty(
  $$select 1 from public.workspaces w join public.tasks t on t.workspace_id = w.id
    group by w.id having max(t.number) > w.last_task_number$$,
  'no counter is behind the tasks of its workspace');

-- The demo board is filled by the sign-up, without a user in the session.
insert into auth.users (instance_id, id, aud, role, is_anonymous, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000013',
        'authenticated', 'authenticated', true, '{}');
select results_eq(
  $$select t.number from public.tasks t join public.workspaces w on w.id = t.workspace_id
    where w.demo_user_id = 'dddddddd-0000-4000-8000-000000000013' order by t.number$$,
  array[1, 2, 3, 4], 'the tasks of a new demo board have numbers');

select * from finish();
rollback;
