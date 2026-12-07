begin;

create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
set local search_path = public, extensions;

select plan(26);

-- Two students and one admin, each with settings, a favorite and a check-in.
insert into auth.users (id, email)
values
  ('a1000000-0000-0000-0000-000000000001', 'delete-me@umich.edu'),
  ('b2000000-0000-0000-0000-000000000002', 'keep-me@umich.edu'),
  ('c3000000-0000-0000-0000-000000000003', 'delete-admin@umich.edu');

insert into auth.identities (provider_id, user_id, identity_data, provider)
values (
  'google-delete-me',
  'a1000000-0000-0000-0000-000000000001',
  '{"sub":"google-delete-me","email":"delete-me@umich.edu"}',
  'google'
);

insert into private.admins (email, name)
values ('delete-admin@umich.edu', 'Test Admin');

insert into public.floor_alignments (sheet, sha256, width, height, corners, aligned_by)
values (
  'test_delete_account',
  repeat('d', 64),
  10,
  10,
  '[[0,0],[1,0],[1,1],[0,1]]',
  'delete-admin@umich.edu'
);

insert into public.buildings (slug, name)
values ('test-delete-building', 'Test Delete Building');

insert into public.spaces (id, slug, building_slug, name, source, is_listed)
values (
  'd4000000-0000-0000-0000-000000000004',
  'test-delete-space',
  'test-delete-building',
  'Delete Test Space',
  'manual',
  true
);

insert into public.user_settings (user_id, settings)
values
  ('a1000000-0000-0000-0000-000000000001', '{"theme":"dark"}'),
  ('b2000000-0000-0000-0000-000000000002', '{"theme":"light"}'),
  ('c3000000-0000-0000-0000-000000000003', '{"theme":"dark"}');

insert into public.favorites (user_id, space_id, building_slug, position)
values
  ('a1000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000004', null, 0),
  ('a1000000-0000-0000-0000-000000000001', null, 'test-delete-building', 1),
  ('b2000000-0000-0000-0000-000000000002', 'd4000000-0000-0000-0000-000000000004', null, 0),
  ('c3000000-0000-0000-0000-000000000003', 'd4000000-0000-0000-0000-000000000004', null, 0);

insert into private.check_ins (user_id, space_id, visited_at, created_at, noise)
values
  ('a1000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000004', now() - interval '3 hours', now() - interval '3 hours', 'quiet'),
  ('a1000000-0000-0000-0000-000000000001', 'd4000000-0000-0000-0000-000000000004', now() - interval '2 hours', now() - interval '2 hours', 'quiet'),
  ('b2000000-0000-0000-0000-000000000002', 'd4000000-0000-0000-0000-000000000004', now() - interval '2 hours', now() - interval '2 hours', 'loud'),
  ('c3000000-0000-0000-0000-000000000003', 'd4000000-0000-0000-0000-000000000004', now() - interval '1 hour', now() - interval '1 hour', 'quiet');

select is_definer('public', 'delete_my_account', '{}'::name[], 'delete_my_account is security definer');

select ok(
  not has_function_privilege('anon', 'public.delete_my_account()', 'execute'),
  'anon cannot execute delete_my_account'
);
select ok(
  has_function_privilege('authenticated', 'public.delete_my_account()', 'execute'),
  'authenticated can execute delete_my_account'
);
select ok(
  not has_function_privilege('service_role', 'public.delete_my_account()', 'execute'),
  'service_role cannot execute delete_my_account'
);

-- A guest can't call it.
set local role anon;

select throws_ok(
  $$select public.delete_my_account()$$,
  '42501',
  null,
  'a guest cannot delete an account'
);

reset role;

-- The authenticated role without a user (no sub claim) is refused too.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';

select throws_ok(
  $$select public.delete_my_account()$$,
  'PT401',
  'Sign in to delete your account',
  'a request with no signed-in user is refused'
);

reset role;

-- The first student deletes their own account.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"a1000000-0000-0000-0000-000000000001","email":"delete-me@umich.edu","role":"authenticated"}';

select is(
  (select count(*)::int from public.my_check_in_history()),
  1,
  'before: the student has a check-in history'
);

select lives_ok(
  $$select public.delete_my_account()$$,
  'a student can delete their own account'
);

select lives_ok(
  $$select public.delete_my_account()$$,
  'calling it again with the same session is not an error'
);

select is(
  (select count(*)::int from public.my_check_in_history()),
  0,
  'after: a stale session sees no check-in history'
);

reset role;

select is(
  (select count(*)::int from auth.users where id = 'a1000000-0000-0000-0000-000000000001'),
  0,
  'the auth user is gone'
);
select is(
  (select count(*)::int from auth.identities where user_id = 'a1000000-0000-0000-0000-000000000001'),
  0,
  'the Google identity is gone, so the next sign-in is a new user'
);
select is(
  (select count(*)::int from public.user_settings where user_id = 'a1000000-0000-0000-0000-000000000001'),
  0,
  'their settings are gone'
);
select is(
  (select count(*)::int from public.favorites where user_id = 'a1000000-0000-0000-0000-000000000001'),
  0,
  'their favorites are gone'
);
select is(
  (select count(*)::int from private.check_ins where space_id = 'd4000000-0000-0000-0000-000000000004'),
  4,
  'every check-in is still there'
);
select is(
  (select count(*)::int from private.check_ins
   where space_id = 'd4000000-0000-0000-0000-000000000004' and user_id is null),
  2,
  'their check-ins remain with no user'
);
select is(
  (public.check_in_summary('space', 'd4000000-0000-0000-0000-000000000004') ->> 'count')::int,
  4,
  'the public totals still count their check-ins'
);

select is(
  (select count(*)::int from auth.users where id = 'b2000000-0000-0000-0000-000000000002'),
  1,
  'the other student still has an account'
);
select is(
  (select count(*)::int from public.user_settings where user_id = 'b2000000-0000-0000-0000-000000000002'),
  1,
  'the other student keeps their settings'
);
select is(
  (select count(*)::int from public.favorites where user_id = 'b2000000-0000-0000-0000-000000000002'),
  1,
  'the other student keeps their favorites'
);
select is(
  (select count(*)::int from private.check_ins where user_id = 'b2000000-0000-0000-0000-000000000002'),
  1,
  'the other student keeps their check-ins'
);

-- An admin deletes their account. The team's content stays, and signing up
-- again with the same address is still an admin.
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"c3000000-0000-0000-0000-000000000003","email":"delete-admin@umich.edu","role":"authenticated"}';

select lives_ok(
  $$select public.delete_my_account()$$,
  'an admin can delete their own account'
);

reset role;

select is(
  (select count(*)::int from private.admins where email = 'delete-admin@umich.edu'),
  1,
  'the admin list is keyed by email and keeps the admin'
);
select is(
  (select aligned_by from public.floor_alignments where sheet = 'test_delete_account'),
  'delete-admin@umich.edu',
  'floor alignments the admin saved stay'
);

insert into auth.users (id, email)
values ('c3000000-0000-0000-0000-00000000000f', 'delete-admin@umich.edu');

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"c3000000-0000-0000-0000-00000000000f","email":"delete-admin@umich.edu","role":"authenticated"}';

select is(public.is_admin(), true, 'the same address signed up again is an admin');
select is(
  (select count(*)::int from public.favorites),
  0,
  'the new account starts with no favorites'
);

reset role;

select * from finish();
rollback;
