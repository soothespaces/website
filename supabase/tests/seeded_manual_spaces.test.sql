begin;

create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
set local search_path = public, extensions;

select plan(2);

insert into public.buildings (slug, name)
values ('test-seeded-manual-hall', 'Test Seeded Manual Hall')
on conflict do nothing;

-- One space the seed wrote from an official page, one an admin added.
insert into public.spaces (slug, building_slug, name, source, source_url, is_listed)
values
  ('test-official-lounge', 'test-seeded-manual-hall', 'Official Lounge', 'manual', 'https://uunions.umich.edu/spaces-places/', true),
  ('manual-test-added-lounge', 'test-seeded-manual-hall', 'Added Lounge', 'manual', null, true);

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"22222222-2222-2222-2222-222222222222","email":"tkaslan@umich.edu","role":"authenticated"}';

delete from public.spaces where slug = 'test-official-lounge';
delete from public.spaces where slug = 'manual-test-added-lounge';
reset role;

select is(
  (select count(*)::int from public.spaces where slug = 'test-official-lounge'),
  1,
  'an admin cannot delete a seeded manual space (no manual- slug)'
);

select is(
  (select count(*)::int from public.spaces where slug = 'manual-test-added-lounge'),
  0,
  'an admin can still delete a space added in the editor'
);

select * from finish();
rollback;
