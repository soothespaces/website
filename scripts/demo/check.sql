-- Read-only. Run after loading or removing demo data (docs/technical/demo-data.md):
--   psql "$DATABASE_URL" -f scripts/demo/check.sql
-- Prints demo and real row counts, then what the public aggregate functions
-- return for the demo-path spaces. Names no accounts.

select
  'check_ins' as table_name,
  count(*) filter (where is_demo) as demo,
  count(*) filter (where not is_demo) as real,
  count(*) filter (where is_demo and visited_at > now() - interval '3 hours') as demo_last_3_hours
from private.check_ins
union all
select
  'favorites',
  count(*) filter (where is_demo),
  count(*) filter (where not is_demo),
  null
from public.favorites;

-- Listed spaces by how much check-in data they have (the UI needs 3 agreeing
-- answers before it shows a value "From check-ins").
select
  case
    when coalesce(o.check_in_count, 0) = 0 then '0 (empty state)'
    when o.check_in_count < 3 then '1-2'
    when o.check_in_count < 10 then '3-9'
    else '10+'
  end as check_ins_per_space,
  count(*) as listed_spaces
from public.spaces as s
left join public.check_in_overview('space') as o on o.target_id = s.id
where s.is_listed
group by 1
order by 1;

select
  s.slug,
  o.check_in_count,
  o.typical_noise,
  o.typical_light,
  o.ease_of_focus_median,
  o.last_at,
  public.check_in_summary('space', s.id) -> 'noise' as noise,
  public.check_in_summary('space', s.id) -> 'light' as light,
  public.check_in_summary('space', s.id) -> 'busyness' as busyness
from public.spaces as s
join public.check_in_overview('space') as o on o.target_id = s.id
where s.slug in (
  'shapiro-floor-2',
  'shapiro-floor-1',
  'shapiro-reading-room',
  'hatcher-reference-reading-room',
  'art-architecture-and-engineering-library-floor-3',
  'taubman-health-sciences-library-study-space'
)
order by o.check_in_count desc;
