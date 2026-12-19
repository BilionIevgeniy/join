-- The copy from before workspaces holds personal data: closed for clients, and gone after 14 days.
-- Rolls back. Once the job has dropped it on every project, feature 29 removes this test.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(5);

select is(
  (select count(*)::integer from unnest(array['anon', 'authenticated']) r
   where has_schema_privilege(r, 'backup_before_workspaces', 'usage')),
  0, 'no client role can enter the backup');
select is((select active from cron.job where jobname = 'drop-backup-before-workspaces'), true,
  'the job is active');

do $$
begin
  update backup_before_workspaces.taken set taken_at = now() - interval '13 days';
  execute (select command from cron.job where jobname = 'drop-backup-before-workspaces');
end;
$$;
select has_schema('backup_before_workspaces', 'it stays for 14 days');

do $$
begin
  update backup_before_workspaces.taken set taken_at = now() - interval '15 days';
  execute (select command from cron.job where jobname = 'drop-backup-before-workspaces');
end;
$$;
select hasnt_schema('backup_before_workspaces', 'and is dropped then');
select is_empty(
  $$select 1 from cron.job where jobname = 'drop-backup-before-workspaces'$$,
  'together with its job');

select * from finish();
rollback;
