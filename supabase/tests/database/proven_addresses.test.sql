-- What the API cannot show: the table of the proofs is closed, and what was open at the migration.
-- Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, confirmation_sent_at, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000011', 'authenticated',
        'authenticated', 'Before@Example.com', now(), now(), '{"first_name": "Before"}');

select ok(not has_table_privilege(r, 'private.proven_addresses', 'select, insert, update, delete'),
  r || ' cannot touch the proofs') from unnest(array['anon', 'authenticated']) as r;
select ok(not has_function_privilege('anon', 'public.confirm_own_email()', 'execute'),
  'anon cannot call the function');

select is(private.proven_email('dddddddd-0000-4000-8000-000000000011'), null,
  'a mail that was sent proves nothing');
insert into private.proven_addresses (user_id, email)
values ('dddddddd-0000-4000-8000-000000000011', 'before@example.com');
select is(private.proven_email('dddddddd-0000-4000-8000-000000000011'), 'before@example.com',
  'the proof names the address, whatever its case');

select throws_ok(
  $$update auth.users set email_change = 'victim@example.com'
    where id = 'dddddddd-0000-4000-8000-000000000011'$$,
  'P0001', null, 'a request for another address is refused');

set local session_replication_role = replica;
update auth.users set email_change = 'victim@example.com'
where id = 'dddddddd-0000-4000-8000-000000000011';
set local session_replication_role = origin;
select throws_ok(
  $$update auth.users set email = 'victim@example.com', email_change = ''
    where id = 'dddddddd-0000-4000-8000-000000000011'$$,
  'P0001', null, 'so is one that was open before');

delete from auth.users where id = 'dddddddd-0000-4000-8000-000000000011';
select is((select count(*) from private.proven_addresses
           where user_id = 'dddddddd-0000-4000-8000-000000000011'), 0::bigint,
  'the proof is erased with the account');

select * from finish();
rollback;
