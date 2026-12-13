-- Demo visitors are real `auth.users` rows (anonymous sign-in) with a private demo board.
-- Supabase has no automatic cleanup of anonymous users, so a nightly job deletes the ones
-- older than 7 days; their contacts and tasks go with them (`owner_id … on delete cascade`).
-- The query is the one the Supabase anonymous sign-in guide recommends.

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'delete-old-demo-users',
  '15 3 * * *',
  $$delete from auth.users where is_anonymous and created_at < now() - interval '7 days'$$
);
