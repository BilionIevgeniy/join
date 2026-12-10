-- An anonymous user can turn itself into a permanent one with `auth.updateUser({ email })`
-- (GoTrue clears `is_anonymous`; `enable_manual_linking` only gates linkIdentity). Its
-- demo rows would then be hidden from it by the restrictive policy, never cleaned up by the
-- nightly job, and it would have no real contact. Until feature 9 builds the conversion
-- (context/features/plan/9.auth-and-account-settings.md, step 5), it is refused; feature 9
-- replaces this trigger.

create function private.refuse_demo_conversion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Demo accounts cannot be converted yet; please sign up instead'
    using errcode = 'P0001';
end;
$$;

revoke execute on function private.refuse_demo_conversion() from public, anon, authenticated;

-- No column list: the WHEN clause alone decides, whichever columns GoTrue names in its
-- UPDATE; sign-ins and token refreshes do not flip is_anonymous and pass.
create trigger on_auth_user_demo_conversion
  before update on auth.users
  for each row
  when (old.is_anonymous and not new.is_anonymous)
  execute function private.refuse_demo_conversion();
