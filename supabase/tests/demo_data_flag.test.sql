begin;

create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
set local search_path = public, extensions;

select plan(14);

insert into auth.users (id, email)
values ('d1111111-1111-1111-1111-111111111111', 'demo-flag@umich.edu');

insert into public.buildings (slug, name)
values ('test-demo-building', 'Test Demo Building');

insert into public.spaces (id, slug, building_slug, name, source, is_listed)
values
  ('d2222222-2222-2222-2222-222222222222', 'test-demo-a', 'test-demo-building', 'Demo A', 'manual', true),
  ('d3333333-3333-3333-3333-333333333333', 'test-demo-b', 'test-demo-building', 'Demo B', 'manual', true),
  ('d4444444-4444-4444-4444-444444444444', 'test-demo-c', 'test-demo-building', 'Demo C', 'manual', true);

select col_not_null('private', 'check_ins', 'is_demo', 'check_ins.is_demo is not null');
select col_default_is('private', 'check_ins', 'is_demo', 'false', 'check_ins.is_demo defaults to false');
select col_not_null('public', 'favorites', 'is_demo', 'favorites.is_demo is not null');
select col_default_is('public', 'favorites', 'is_demo', 'false', 'favorites.is_demo defaults to false');

-- What the loader does, as postgres: demo rows for a real user.
insert into private.check_ins (user_id, space_id, visited_at, created_at, noise, is_demo)
values (
  'd1111111-1111-1111-1111-111111111111',
  'd3333333-3333-3333-3333-333333333333',
  now() - interval '3 hours',
  now() - interval '3 hours',
  'quiet',
  true
);
insert into public.favorites (user_id, space_id, position, is_demo)
values ('d1111111-1111-1111-1111-111111111111', 'd3333333-3333-3333-3333-333333333333', 0, true);

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"d1111111-1111-1111-1111-111111111111","email":"demo-flag@umich.edu","role":"authenticated"}';

select lives_ok(
  $$select public.submit_check_in(target_kind => 'space', target_id => 'd2222222-2222-2222-2222-222222222222', noise => 'quiet')$$,
  'a real check-in still works'
);
select lives_ok(
  $$select public.submit_check_in(target_kind => 'space', target_id => 'd3333333-3333-3333-3333-333333333333', noise => 'quiet')$$,
  'a demo check-in three hours ago does not trip the hourly limit'
);

-- The app's insert sends space_id, building_slug and position.
select lives_ok(
  $$insert into public.favorites (space_id, building_slug, position)
    values ('d2222222-2222-2222-2222-222222222222', null, 1)$$,
  'a user can still add a favorite'
);
select lives_ok(
  $$insert into public.favorites (space_id, position, is_demo)
    values ('d4444444-4444-4444-4444-444444444444', 2, true)$$,
  'a client sending is_demo is not an error'
);
select is(
  (select count(*)::int from public.favorites where is_demo),
  1,
  'a client cannot add a demo favorite'
);

update public.favorites set is_demo = true
where space_id = 'd2222222-2222-2222-2222-222222222222';
update public.favorites set is_demo = false, position = 5
where space_id = 'd3333333-3333-3333-3333-333333333333';

select is(
  (select is_demo from public.favorites where space_id = 'd2222222-2222-2222-2222-222222222222'),
  false,
  'a client cannot mark a favorite as demo data'
);
select is(
  (select array[is_demo::int, position] from public.favorites where space_id = 'd3333333-3333-3333-3333-333333333333'),
  array[1, 5],
  'a client can reorder a demo favorite but not unmark it'
);

reset role;

select is(
  (select count(*)::int from private.check_ins where is_demo),
  1,
  'submit_check_in never sets is_demo'
);

delete from private.check_ins where is_demo;
delete from public.favorites where is_demo;

select is(
  (select count(*)::int from private.check_ins where user_id = 'd1111111-1111-1111-1111-111111111111'),
  2,
  'removing demo check-ins keeps the real ones'
);
select is(
  (select count(*)::int from public.favorites where user_id = 'd1111111-1111-1111-1111-111111111111'),
  2,
  'removing demo favorites keeps the real ones'
);

select * from finish();
rollback;
