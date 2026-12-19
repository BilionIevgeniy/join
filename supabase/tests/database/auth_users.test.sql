-- What the API cannot show: the nightly cleanup jobs, the cap on all demo boards, and an account whose metadata
-- was over the limit before the limit existed. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous, raw_user_meta_data, created_at)
values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000001', 'authenticated',
   'authenticated', null, true, '{}', now() - interval '8 days'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000002', 'authenticated',
   'authenticated', null, true, '{}', now() - interval '6 days'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000003', 'authenticated',
   'authenticated', 'old.account@example.com', false, '{"first_name": "Old"}', now() - interval '90 days');

create temporary table old_board as
select id as workspace_id from public.workspaces where demo_user_id = 'dddddddd-0000-4000-8000-000000000001';

select is((select active from cron.job where jobname = 'delete-old-demo-users'), true,
  'the cleanup job is active');

-- The statement the job really runs, not a copy of it.
do $$
begin
  execute (select command from cron.job where jobname = 'delete-old-demo-users');
end;
$$;

select is_empty(
  $$select 1 from auth.users where id = 'dddddddd-0000-4000-8000-000000000001'$$,
  'a demo user older than 7 days is deleted');
select is_empty(
  $$select 1 from public.tasks t join old_board b using (workspace_id)
    union all select 1 from public.workspaces w join old_board b on b.workspace_id = w.id$$,
  'and so is the demo board');
select isnt_empty(
  $$select 1 from auth.users where id = 'dddddddd-0000-4000-8000-000000000002'$$,
  'a younger demo user stays');
select isnt_empty(
  $$select 1 from auth.users where id = 'dddddddd-0000-4000-8000-000000000003'$$,
  'a registered user stays, however old');

-- An account from before the limit: written with the triggers off.
set local session_replication_role = replica;
update auth.users set raw_user_meta_data = jsonb_build_object('blob', repeat('x', 10000))
where id = 'dddddddd-0000-4000-8000-000000000003';
set local session_replication_role = origin;

select lives_ok(
  $$update auth.users set last_sign_in_at = now() where id = 'dddddddd-0000-4000-8000-000000000003'$$,
  'an account over the metadata limit can still sign in');
select throws_ok(
  $$update auth.users set raw_user_meta_data = raw_user_meta_data || '{"more": 1}'
    where id = 'dddddddd-0000-4000-8000-000000000003'$$,
  'P0001', 'The user metadata is too large',
  'but its metadata cannot grow');

-- All demo boards together.
insert into auth.users (instance_id, id, aud, role, is_anonymous, raw_user_meta_data, created_at)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
       'authenticated', true, '{}', now()
from generate_series(1, 200 - (select count(*)::integer from auth.users where is_anonymous));
select throws_ok(
  $$insert into auth.users (instance_id, id, aud, role, is_anonymous, raw_user_meta_data, created_at)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated',
            'authenticated', true, '{}', now())$$,
  'P0001', 'Too many demo boards are in use', 'the 201st demo visitor is refused');

insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-0000-4000-8000-000000000001', '{}',
   now() - interval '91 days', ''),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-0000-4000-8000-000000000002', '{}',
   now() - interval '89 days', '');
select is((select active from cron.job where jobname = 'delete-old-auth-audit-log'), true,
  'the audit log job is active');
do $$
begin
  execute (select command from cron.job where jobname = 'delete-old-auth-audit-log');
end;
$$;
select results_eq(
  $$select id from auth.audit_log_entries where id in
    ('eeeeeeee-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002')$$,
  $$values ('eeeeeeee-0000-4000-8000-000000000002'::uuid)$$,
  'only audit rows older than 90 days are deleted');

select * from finish();
rollback;
