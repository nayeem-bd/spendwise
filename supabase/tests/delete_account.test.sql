-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, instance_id, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

create temp table ids as select
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid a,
  'bbbbbbbb-0000-0000-0000-000000000002'::uuid b,
  public.default_row_id('aaaaaaaa-0000-0000-0000-000000000001', 'account:cash') a_cash,
  public.default_row_id('bbbbbbbb-0000-0000-0000-000000000002', 'account:cash') b_cash;
grant select on ids to authenticated;

create or replace function pg_temp.act_as(p_user uuid, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'email', p_email)::text, true);
$$;

set local role anon;
select throws_ok('select public.delete_my_account()', '42501', null, 'anon cannot call it');
set local role authenticated;

-- A shares Cash with B, who pays into it.
select pg_temp.act_as((select a from ids), 'a@test.local');
create temp table invite as select public.create_account_invite((select a_cash from ids)) as code;
select pg_temp.act_as((select b from ids), 'b@test.local');
select public.join_account((select code from invite));
insert into transactions (id, user_id, account_id, to_account_id, type, amount)
  select '70000000-0000-0000-0000-0000000000b1', b, b_cash, a_cash, 'transfer', 100 from ids;

select throws_ok('select public.delete_my_account()', '55000', null, 'a member must leave first');
select pg_temp.act_as((select a from ids), 'a@test.local');
select throws_ok('select public.delete_my_account()', '55000', null, 'an owner must stop sharing first');

select public.remove_account_member((select a_cash from ids), (select b from ids));
select lives_ok('select public.delete_my_account()', 'works once nothing is shared');

reset role;
select is((select count(*)::int from auth.users where id = (select a from ids)), 0, 'the login is gone');
select is((select count(*)::int from accounts where user_id = (select a from ids)), 0, 'so are the accounts');
select is((select count(*)::int from auth.users where id = (select b from ids)), 1, 'B is untouched');
select is((select to_account_id from transactions where id = '70000000-0000-0000-0000-0000000000b1'), null, 'B''s transfer stays, without the account');
select ok((select count(*) > 0 from categories where user_id = (select b from ids)), 'B keeps their data');

select * from finish();
rollback;
