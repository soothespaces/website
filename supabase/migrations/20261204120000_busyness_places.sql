-- Public libraries and cafes in Ann Arbor. They are not U-M buildings.
-- A row carries a name, an address, and a pin. Typical Google busyness, when
-- a real curve exists, lands in building_popular_times later. This migration
-- does not invent hours, noise, features, photos, or popular times.

alter table public.buildings
  add column place_kind text not null default 'campus'
    check (place_kind in ('campus', 'busyness'));

comment on column public.buildings.place_kind is
  'campus: a U-M building. busyness: a public library or cafe. Only name, address, coordinates, and a typical Google curve are known.';

create function private.reject_busyness_space()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.buildings
    where slug = new.building_slug and place_kind = 'busyness'
  ) then
    raise exception 'busyness-only places are not study spaces'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function private.reject_busyness_space() from public, anon, authenticated;

create trigger spaces_reject_busyness_place
before insert or update of building_slug on public.spaces
for each row execute function private.reject_busyness_space();

-- Coordinates and street addresses from OpenStreetMap, 2026-12-04.
insert into public.buildings (slug, name, short_name, address, category, lat, lng, place_kind)
values
  ('aadl-downtown', 'Ann Arbor District Library Downtown', 'Downtown Library', '343 South Fifth Avenue, Ann Arbor', 'Public library', 42.2781734, -83.7457081, 'busyness'),
  ('aadl-malletts-creek', 'Ann Arbor District Library Malletts Creek', 'Malletts Creek Library', '3090 East Eisenhower Parkway, Ann Arbor', 'Public library', 42.2436529, -83.7180092, 'busyness'),
  ('aadl-pittsfield', 'Ann Arbor District Library Pittsfield', 'Pittsfield Library', '2359 Oak Valley Drive, Ann Arbor', 'Public library', 42.2525951, -83.7779958, 'busyness'),
  ('aadl-traverwood', 'Ann Arbor District Library Traverwood', 'Traverwood Library', '3333 Traverwood Drive, Ann Arbor', 'Public library', 42.3081798, -83.7141049, 'busyness'),
  ('aadl-westgate', 'Ann Arbor District Library Westgate', 'Westgate Library', '2503 Jackson Avenue, Ann Arbor', 'Public library', 42.2786508, -83.7827286, 'busyness'),
  ('starbucks-state-street', 'Starbucks', 'Starbucks on State Street', '222 South State Street, Ann Arbor', 'Cafe', 42.2794747, -83.7409739, 'busyness'),
  ('starbucks-ann-arbor-saline', 'Starbucks', 'Starbucks on Ann Arbor-Saline Road', '3141 Ann Arbor-Saline Road, Ann Arbor', 'Cafe', 42.2414024, -83.7680244, 'busyness'),
  ('starbucks-plymouth', 'Starbucks', 'Starbucks on Plymouth Road', '2793 Plymouth Road, Ann Arbor', 'Cafe', 42.302901, -83.7057173, 'busyness'),
  ('starbucks-waters', 'Starbucks', 'Starbucks on Waters Road', '2000 West Waters Road, Ann Arbor', 'Cafe', 42.2436499, -83.7696695, 'busyness'),
  ('starbucks-washtenaw', 'Starbucks', 'Starbucks on Washtenaw Avenue', '3601 Washtenaw Avenue, Ann Arbor', 'Cafe', 42.255706, -83.6880809, 'busyness'),
  ('starbucks-washtenaw-east', 'Starbucks', 'Starbucks on East Washtenaw Avenue', '4585 Washtenaw Avenue, Ann Arbor', 'Cafe', 42.2522924, -83.6691535, 'busyness'),
  ('starbucks-zeeb', 'Starbucks', 'Starbucks on Zeeb Road', '120 South Zeeb Road, Ann Arbor', 'Cafe', 42.2859716, -83.8393001, 'busyness'),
  ('sweetwaters-state', 'Sweetwaters Coffee & Tea', 'Sweetwaters on State Street', '530 South State Street, Ann Arbor', 'Cafe', 42.2751656, -83.7414418, 'busyness'),
  ('sweetwaters-kerrytown', 'Sweetwaters Coffee & Tea', 'Sweetwaters at Kerrytown', '407 North 4th Avenue, Ann Arbor', 'Cafe', 42.284453, -83.7460107, 'busyness'),
  ('sweetwaters-plymouth', 'Sweetwaters Coffee & Tea', 'Sweetwaters on Plymouth Road', '3393 Plymouth Road, Ann Arbor', 'Cafe', 42.3049518, -83.694649, 'busyness'),
  ('sweetwaters-westgate', 'Sweetwaters Coffee & Tea', 'Sweetwaters at Westgate', '2503 Jackson Avenue, Ann Arbor', 'Cafe', 42.2787343, -83.78293, 'busyness'),
  ('comet-coffee', 'Comet Coffee', 'Comet Coffee', '16 Nickels Arcade, Ann Arbor', 'Cafe', 42.2784432, -83.7412937, 'busyness'),
  ('roosroast-liberty', 'RoosRoast Coffee', 'RoosRoast Coffee', '117 East Liberty Street, Ann Arbor', 'Cafe', 42.2796815, -83.7477287, 'busyness'),
  ('vertex-coffee', 'Vertex Coffee Roasters', 'Vertex Coffee Roasters', '1335 South University Avenue, Ann Arbor', 'Cafe', 42.2751763, -83.7318235, 'busyness'),
  ('hyperion-coffee', 'Hyperion Coffee Co', 'Hyperion Coffee', '111 West Liberty Street, Ann Arbor', 'Cafe', 42.2795014, -83.749177, 'busyness'),
  ('lab-cafe', 'Lab Cafe', 'Lab Cafe', 'East Liberty Street, Ann Arbor', 'Cafe', 42.279515, -83.7426167, 'busyness');
