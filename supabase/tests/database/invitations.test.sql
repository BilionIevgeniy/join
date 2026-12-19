-- What the API cannot show: the nightly job for invitations. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(2);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000009', 'authenticated',
        'authenticated', 'inviter@example.com', '{"first_name": "Inviter"}');

insert into public.workspace_invitations (workspace_id, invited_by, email, status, answered_at, expires_at)
select m.workspace_id, m.user_id, i.*
from public.workspace_members m, (values
  ('open@example.com', 'pending', null::timestamptz, now() + interval '1 day'),
  ('expired@example.com', 'pending', null, now() - interval '29 days'),
  ('expired.long.ago@example.com', 'pending', null, now() - interval '31 days'),
  ('declined@example.com', 'declined', now() - interval '29 days', now() - interval '20 days'),
  ('accepted.long.ago@example.com', 'accepted', now() - interval '31 days', now() - interval '20 days')
) as i
where m.user_id = 'dddddddd-0000-4000-8000-000000000009';

select is((select active from cron.job where jobname = 'delete-old-invitations'), true,
  'the job is active');
do $$
begin
  execute (select command from cron.job where jobname = 'delete-old-invitations');
end;
$$;
select results_eq(
  $$select email from public.workspace_invitations
    where invited_by = 'dddddddd-0000-4000-8000-000000000009' order by email$$,
  $$values ('declined@example.com'), ('expired@example.com'), ('open@example.com')$$,
  'an address is deleted 30 days after the answer or the end');

select * from finish();
rollback;
