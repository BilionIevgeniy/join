-- What a later migration gets when it forgets a grant or a revoke. Runs as `postgres`, the
-- role that owns everything the migrations create, and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
set local role postgres;
select plan(8);

create table public.probe_table (id bigint generated always as identity primary key, note text);
create sequence public.probe_sequence;
create function public.probe_function() returns integer language sql as 'select 1';
create function private.probe_function() returns integer language sql as 'select 1';

select is(
  (select count(*)::integer
   from unnest(array['anon', 'authenticated']) r,
        unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
   where has_table_privilege(r, 'public.probe_table', p)),
  0, 'a new table gives the client roles nothing');
select is(
  (select count(*)::integer
   from unnest(array['anon', 'authenticated']) r, unnest(array['USAGE', 'SELECT', 'UPDATE']) p
   where has_sequence_privilege(r, 'public.probe_sequence', p)),
  0, 'a new sequence gives the client roles nothing');
select ok(not has_function_privilege('anon', 'public.probe_function()', 'execute'),
  'anon cannot execute a new function in public');
select ok(not has_function_privilege('authenticated', 'public.probe_function()', 'execute'),
  'authenticated cannot execute a new function in public');
select ok(not has_function_privilege('authenticated', 'private.probe_function()', 'execute'),
  'authenticated cannot execute a new function in private');
select ok(has_function_privilege('service_role', 'public.probe_function()', 'execute'),
  'the service role keeps its default');

drop function public.probe_function();
select is(
  (select count(*)::integer from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
     and has_function_privilege('anon', p.oid, 'execute')),
  0, 'anon can execute no function of the app');
select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text collate "C") from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
     and has_function_privilege('authenticated', p.oid, 'execute')),
  array['accept_invitation(uuid)',
        'confirm_own_email()',
        'create_task_with_contacts(jsonb,uuid[],uuid)',
        'create_workspace(text)',
        'decline_invitation(uuid)',
        'delete_workspace(uuid)',
        'invite_member(uuid,text)',
        'leave_workspace(uuid)',
        'my_invitations()',
        'pending_invitations(uuid)',
        'private.my_workspace_ids()',
        'remove_member(uuid,uuid)',
        'rename_workspace(uuid,text)',
        'revoke_invitation(uuid,uuid)',
        'transfer_ownership(uuid,uuid)',
        'update_task_with_contacts(uuid,jsonb,uuid[],integer)'],
  'signed-in users can execute the RPCs and the helper of the policies, nothing else');

select * from finish();
rollback;
