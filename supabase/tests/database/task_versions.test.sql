-- What the API cannot show: an assignment that stays keeps its row. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(3);

insert into public.workspaces (id, name) values ('99999999-0000-4000-8000-000000000001', 'Team');
insert into public.contacts (workspace_id, id, first_name, last_name, email, color, initials)
values
  ('99999999-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Stays', 'On', 'stays@example.com', '#000000', 'SO'),
  ('99999999-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002', 'Goes', 'Away', 'goes@example.com', '#000000', 'GA'),
  ('99999999-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003', 'Comes', 'In', 'comes@example.com', '#000000', 'CI');
insert into public.tasks (workspace_id, id, title, category)
values ('99999999-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'Assigned', 'User Story');
insert into public.task_contacts (task_id, contact_id)
values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002');

-- `ctid` is the place of a row in the table: a deleted and inserted row gets a new one.
create temporary table stays_before as
select ctid as place from public.task_contacts
where contact_id = 'cccccccc-0000-4000-8000-000000000001';

select lives_ok(
  $$select public.update_task_with_contacts(
      'bbbbbbbb-0000-4000-8000-000000000001', '{}',
      array['cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003',
            'cccccccc-0000-4000-8000-000000000003']::uuid[], 1)$$,
  'a save with one kept, one removed and one new assignee, named twice');
select results_eq(
  $$select contact_id from public.task_contacts
    where task_id = 'bbbbbbbb-0000-4000-8000-000000000001' order by contact_id$$,
  $$values ('cccccccc-0000-4000-8000-000000000001'::uuid),
           ('cccccccc-0000-4000-8000-000000000003'::uuid)$$,
  'the task has exactly the picked assignees');
select results_eq(
  $$select ctid from public.task_contacts where contact_id = 'cccccccc-0000-4000-8000-000000000001'$$,
  'select place from stays_before',
  'the assignee that stays was not written again');

select * from finish();
rollback;
