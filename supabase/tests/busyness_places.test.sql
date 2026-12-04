begin;

create schema if not exists extensions;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to anon, authenticated;
set local search_path = public, extensions;

select plan(5);

select is(
  (select count(*)::int from public.buildings where place_kind = 'busyness'),
  15,
  'public libraries and nearby cafes are loaded'
);

select is(
  (select count(*)::int from public.buildings
    where place_kind = 'busyness'
      and official_id is null
      and footprint is null
      and floors is null
      and lat is not null
      and lng is not null
      and address is not null),
  15,
  'busyness places are pins with an address and no campus footprint'
);

select is(
  (select count(*)::int from public.spaces s
    join public.buildings b on b.slug = s.building_slug
    where b.place_kind = 'busyness'),
  0,
  'busyness places are not study spaces'
);

select is(
  (
    (select count(*) from public.opening_hours h
      join public.buildings b on b.slug = h.building_slug
      where b.place_kind = 'busyness')
    + (select count(*) from public.google_places g
      join public.buildings b on b.slug = g.building_slug
      where b.place_kind = 'busyness')
    + (select count(*) from public.building_popular_times t
      join public.buildings b on b.slug = t.building_slug
      where b.place_kind = 'busyness')
  )::int,
  0,
  'no hours or invented Google curve is stored'
);

select throws_ok(
  $$insert into public.spaces (slug, building_slug, name, source)
    values ('nope-cafe-space', 'comet-coffee', 'A corner table', 'manual')$$,
  '23514',
  null,
  'a busyness place cannot have a study space'
);

select * from finish();
rollback;
