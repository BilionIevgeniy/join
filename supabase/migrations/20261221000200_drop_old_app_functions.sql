-- What kept tabs with the app from before feature 8 working (ADR 0006): functions without a
-- version or a workspace, and the own workspace as a default. The app has named both since then.

begin;
set local lock_timeout = '15s';

drop function public.update_task_with_contacts(uuid, jsonb, uuid[]);
drop function public.create_task_with_contacts(jsonb, uuid[]);

alter table public.contacts alter column workspace_id drop default;
alter table public.tasks alter column workspace_id drop default;
drop function private.own_workspace_id();

commit;
