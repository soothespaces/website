// Prints SQL that loads simulated ("demo") check-ins and favorites, so the
// site doesn't look empty at the final demo. Every row it writes has
// is_demo = true. See docs/technical/demo-data.md.
//
//   node scripts/demo/generate.mjs > demo.sql            load (or reload)
//   node scripts/demo/generate.mjs --remove > remove.sql delete every demo row
//
// The output is the same on every run (seeded RNG, no clock). What it means is
// decided when the SQL runs, against the database it runs in:
//   - times are relative to now(), in Ann Arbor's time zone;
//   - spaces, rooms, opening hours and the team's accounts are looked up then;
//   - a check-in is kept only while its space is open (opening_hours).
// So the generator emits templates ("the 3rd most popular space, 4 days ago at
// about 3 PM, a noise answer 0.4 sd louder than usual") and the SQL turns them
// into rows using each space's own listed noise, light and features.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATION = join(HERE, "..", "..", "supabase", "migrations", "20261206120000_demo_data_flag.sql");

const SEED = 4972026;
/** Days of history, counting back from the day the SQL runs. */
const DAYS = 28;
/** Salt for the load-time order of spaces and rooms. */
const SALT = "soothe-demo-2026";

/**
 * The spaces a demo is likely to open, most popular first. They get the most
 * check-ins and a few from the last three hours. A slug that is missing,
 * unlisted or has no opening hours is skipped and the rest move up.
 */
const FEATURED = [
  "shapiro-floor-2",
  "shapiro-floor-1",
  "shapiro-reading-room",
  "hatcher-reference-reading-room",
  "art-architecture-and-engineering-library-floor-3",
  "shapiro-basement",
  "hatcher-north-floor-2",
  "taubman-health-sciences-library-study-space",
  "shapiro-floor-4",
  "clark-commons-seating-areas",
  "michigan-union-study",
  "ross-winter-garden",
];
/** How many of the featured ranks get check-ins from the last few hours. */
const RECENT_RANKS = 8;

/** Listed spaces with opening hours: this share is popular, the next is sparse, the rest stay empty. */
const POPULAR_SHARE = 0.7;
const SPARSE_SHARE = 0.15;
const POPULAR_TEMPLATES = 60;
const SPARSE_TEMPLATES = 80;
const ROOM_TEMPLATES = 24;

/**
 * The team. Accounts are found when the SQL runs; anyone who has never signed
 * in has no auth.users row and is skipped. Ranks are space ranks (0 = most
 * popular). `rooms` are room ranks. `twoVisits` are spaces with exactly two
 * check-ins, so a third one live in the demo offers "Add to your spots".
 */
const PEOPLE = [
  {
    persona: 1,
    label: "Tanner",
    email: "tkaslan@umich.edu",
    studies: 0.8,
    spots: [0, 1, 3, 5, 8, 12, 2],
    rooms: [0],
    favorites: ["space:0", "space:1", "space:3", "space:5", "building:0"],
    twoVisits: [6, 9],
  },
  {
    persona: 2,
    label: "Calvin",
    namePattern: "^calvin(\\s|$)",
    localPattern: "^calvin",
    studies: 0.65,
    spots: [0, 2, 4, 7, 10, 15],
    rooms: [1],
    favorites: ["space:0", "space:2", "space:4", "space:7", "space:10"],
    twoVisits: [],
  },
  {
    persona: 3,
    label: "Gjonpjer",
    namePattern: "^gjonpjer(\\s|$)",
    localPattern: "^gjonpjer",
    studies: 0.65,
    spots: [1, 0, 6, 11, 13, 18],
    rooms: [2],
    favorites: ["space:1", "space:0", "space:6", "space:11", "building:1", "space:13"],
    twoVisits: [],
  },
  {
    persona: 4,
    label: "Mark Zhu",
    namePattern: "^mark\\s+(\\S+\\s+)*zhu$",
    localPattern: "^mark[._]?zhu",
    studies: 0.65,
    spots: [2, 0, 3, 9, 14, 20, 16],
    rooms: [3],
    favorites: ["space:2", "space:0", "space:3", "space:9", "space:14", "space:20", "space:16"],
    twoVisits: [],
  },
];

/** Relative chance of a check-in starting in each local hour. Unlisted hours are 0. */
const WEEKDAY_HOURS = {
  0: 2, 1: 1, 7: 1, 8: 3, 9: 5, 10: 7, 11: 8, 12: 8, 13: 9, 14: 11, 15: 12, 16: 12,
  17: 9, 18: 8, 19: 10, 20: 11, 21: 10, 22: 7, 23: 4,
};
const WEEKEND_HOURS = {
  0: 1, 9: 1, 10: 3, 11: 5, 12: 7, 13: 9, 14: 10, 15: 10, 16: 9, 17: 7, 18: 5, 19: 6,
  20: 6, 21: 5, 22: 3, 23: 2,
};

/** How often each question is answered. Only Where is required. */
const ANSWER_RATES = { noise: 0.88, light: 0.65, naturalLight: 0.45, busyness: 0.8, ease: 0.7, features: 0.35 };
const ANSWER_BITS = { noise: 1, light: 2, naturalLight: 4, busyness: 8, ease: 16, features: 32 };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(SEED);

function gaussian() {
  const u = 1 - random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function poisson(lambda) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = random();
  while (p > limit) {
    k += 1;
    p *= random();
  }
  return k;
}

function weighted(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return Number(key);
  }
  return Number(entries.at(-1)[0]);
}

function minuteOfDay(hours) {
  return weighted(hours) * 60 + Math.floor(random() * 60);
}

function answered(all = false) {
  let mask = 0;
  for (const [key, rate] of Object.entries(ANSWER_RATES)) {
    if (all ? key === "noise" || key === "busyness" || random() < rate : random() < rate) mask |= ANSWER_BITS[key];
  }
  return mask;
}

const round3 = (value) => Math.round(value * 1000) / 1000;

const candidates = [];

function candidate(tier, rank, persona, timing, extra = {}) {
  candidates.push({
    cid: candidates.length + 1,
    tier,
    rank,
    persona,
    dayOffset: timing.dayOffset ?? null,
    minuteWeekday: timing.minuteWeekday ?? null,
    minuteWeekend: timing.minuteWeekend ?? null,
    minutesAgo: timing.minutesAgo ?? null,
    keep: round3(random()),
    cap: extra.cap ?? null,
    answered: extra.answered ?? answered(),
    zNoise: round3(gaussian()),
    zLight: round3(gaussian()),
    zBusy: round3(gaussian()),
    zEase: round3(gaussian()),
  });
}

function dayTiming(dayOffset) {
  return { dayOffset, minuteWeekday: minuteOfDay(WEEKDAY_HOURS), minuteWeekend: minuteOfDay(WEEKEND_HOURS) };
}

// The crowd: signed-in students the demo has no account for. Stored with
// user_id null, like check-ins from deleted accounts. They count in the
// public aggregates and never appear in anyone's own history.
for (let rank = 0; rank < POPULAR_TEMPLATES; rank++) {
  // About 2 a day for the most popular space, levelling off near 0.55.
  const lambda = 0.55 + 1.6 * Math.exp(-rank / 10);
  for (let day = 0; day < DAYS; day++) {
    const count = poisson(lambda);
    for (let i = 0; i < count; i++) candidate("popular", rank, 0, dayTiming(day));
  }
}
for (let rank = 0; rank < SPARSE_TEMPLATES; rank++) {
  const count = 1 + Math.floor(random() * 4);
  for (let i = 0; i < count; i++) candidate("sparse", rank, 0, dayTiming(Math.floor(random() * DAYS)));
}
for (let rank = 0; rank < ROOM_TEMPLATES; rank++) {
  const count = 2 + Math.floor(random() * 5);
  for (let i = 0; i < count; i++) candidate("room", rank, 0, dayTiming(Math.floor(random() * DAYS)));
}
for (let rank = 0; rank < RECENT_RANKS; rank++) {
  const count = 2 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    candidate("recent", rank, 0, { minutesAgo: 10 + Math.floor(random() * 160) }, { answered: answered(true) });
  }
}

// The team: a few regular spots each, at most one check-in per spot per day.
for (const person of PEOPLE) {
  const weights = Object.fromEntries(person.spots.map((rank, i) => [rank, 1 / Math.pow(i + 1, 0.7)]));
  for (let day = 0; day < DAYS; day++) {
    if (random() >= person.studies) continue;
    const first = weighted(weights);
    candidate("mine", first, person.persona, dayTiming(day));
    if (random() < 0.25) {
      const second = weighted(weights);
      if (second !== first) candidate("mine", second, person.persona, dayTiming(day));
    }
    if (random() < 0.08) {
      for (const room of person.rooms) candidate("mine_room", room, person.persona, dayTiming(day));
    }
  }
  for (const rank of person.twoVisits) {
    // Five tries on different days; the SQL keeps the two latest that fall in opening hours.
    const days = new Set();
    while (days.size < 5) days.add(2 + Math.floor(random() * (DAYS - 4)));
    for (const day of [...days].sort((a, b) => a - b)) candidate("two_visit", rank, person.persona, dayTiming(day), { cap: 2 });
  }
}

const quote = (value) => (value == null ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const num = (value) => (value == null ? "null" : String(value));

function valuesRows(rows, columns) {
  return rows.map((row) => `  (${columns.map((column) => column(row)).join(", ")})`).join(",\n");
}

function hourLoad() {
  const max = Math.max(...Object.values(WEEKDAY_HOURS));
  return Array.from({ length: 24 }, (_, hour) => [hour, round3((WEEKDAY_HOURS[hour] ?? 0) / max)]);
}

/** Count and checksum (md5 of every row) of the real, not demo, rows per table. */
const REAL_ROWS_SQL = `select 'check_ins'::text as table_name, count(*) as row_count,
  md5(coalesce(string_agg(ci::text, ',' order by ci.id), '')) as checksum
from private.check_ins as ci where not ci.is_demo
union all
select 'favorites', count(*), md5(coalesce(string_agg(f::text, ',' order by f.id), ''))
from public.favorites as f where not f.is_demo`;

const REMOVE_SQL = `-- Generated by scripts/demo/generate.mjs --remove. Deletes every demo row.
begin;

do $$
declare
  check_ins_removed bigint := 0;
  favorites_removed bigint := 0;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'private' and table_name = 'check_ins' and column_name = 'is_demo'
  ) then
    delete from private.check_ins where is_demo;
    get diagnostics check_ins_removed = row_count;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'favorites' and column_name = 'is_demo'
  ) then
    delete from public.favorites where is_demo;
    get diagnostics favorites_removed = row_count;
  end if;
  raise notice 'Removed % demo check-ins and % demo favorites.', check_ins_removed, favorites_removed;
end;
$$;

commit;
`;

async function loadSql() {
  const migration = (await readFile(MIGRATION, "utf8")).trim();
  const tierCounts = candidates.reduce((counts, row) => ({ ...counts, [row.tier]: (counts[row.tier] ?? 0) + 1 }), {});
  const favoritePlan = PEOPLE.flatMap((person) =>
    person.favorites.map((target, ord) => {
      const [kind, rank] = target.split(":");
      return { persona: person.persona, ord, kind, rank: Number(rank) };
    }),
  );

  return `-- Generated by scripts/demo/generate.mjs (seed ${SEED}). Don't edit by hand.
-- Simulated check-ins and favorites for the final demo, all with is_demo = true.
-- Reloading replaces the previous demo rows. Remove them with --remove.
-- Templates: ${Object.entries(tierCounts)
    .map(([tier, count]) => `${count} ${tier}`)
    .join(", ")}.
begin;

-- The is_demo columns, the same idempotent file as the migration, so this
-- works before and after the migration deploys.
${migration}

-- Real rows, to prove at the end that the load didn't change them.
create temp table demo_real_before on commit drop as
${REAL_ROWS_SQL};

do $$
declare
  real record;
begin
  for real in select * from demo_real_before order by table_name loop
    raise notice 'Real % before loading: % (checksum %).', real.table_name, real.row_count, real.checksum;
  end loop;
end;
$$;

delete from private.check_ins where is_demo;
delete from public.favorites where is_demo;

create temp table demo_clock on commit drop as
select now() as now_ts, (now() at time zone 'America/Detroit')::date as today;

-- Opening intervals per space (and per building, for rooms) over the window,
-- resolved like src/lib/data/opening-hours.ts: a space's own rows replace its
-- building's; the narrowest period wins, then the later valid_from.
create temp table demo_open on commit drop as
with subjects as (
  select 'space:' || s.id as subject, s.id as space_id, s.building_slug
  from public.spaces as s
  where s.is_listed
  union
  select 'building:' || fp.building_slug, null::uuid, fp.building_slug
  from public.floor_plans as fp
  where fp.is_listed
),
days as (
  select (clock.today - k)::date as day
  from demo_clock as clock, generate_series(0, ${DAYS + 2}) as k
),
covering as (
  select
    subjects.subject,
    days.day,
    oh.opens,
    oh.closes,
    oh.valid_from,
    oh.valid_until,
    oh.space_id is not null as own
  from subjects
  cross join days
  join public.opening_hours as oh
    on oh.weekday = extract(dow from days.day)
    and days.day between oh.valid_from and oh.valid_until
    and (
      oh.space_id = subjects.space_id
      or (oh.space_id is null and oh.building_slug = subjects.building_slug)
    )
),
pooled as (
  select covering.*, bool_or(own) over (partition by subject, day) as has_own
  from covering
),
winning as (
  select
    pooled.*,
    rank() over (
      partition by subject, day
      order by valid_until - valid_from, valid_from desc
    ) as pick
  from pooled
  where own = has_own
)
select
  subject,
  (day + opens) at time zone 'America/Detroit' as starts,
  (day + closes + case when closes <= opens then interval '1 day' else interval '0' end)
    at time zone 'America/Detroit' as ends
from winning
where pick = 1
  and opens is not null;

-- Listed spaces that open at some point in the window, demo spaces first,
-- then a fixed shuffle. Rank 0 is the most popular.
create temp table demo_spaces on commit drop as
with featured (slug, ord) as (
  values
${FEATURED.map((slug, i) => `    (${quote(slug)}, ${i})`).join(",\n")}
)
select
  (row_number() over (order by featured.ord nulls last, md5(${quote(SALT)} || s.slug)) - 1)::int as rank,
  s.id,
  s.slug,
  s.name,
  s.building_slug,
  s.noise_level,
  s.light_level,
  s.features,
  'space:' || s.id as subject,
  -- Each space's own lean, so two "quiet" spaces don't read the same.
  (get_byte(decode(md5('noise:' || s.slug), 'hex'), 0) / 255.0 - 0.5) * 0.4 as noise_shift,
  (get_byte(decode(md5('light:' || s.slug), 'hex'), 0) / 255.0 - 0.5) * 0.4 as light_shift
from public.spaces as s
left join featured on featured.slug = s.slug
where s.is_listed
  and exists (select 1 from demo_open where demo_open.subject = 'space:' || s.id);

create temp table demo_tiers on commit drop as
select
  count(*)::int as eligible,
  least(${POPULAR_TEMPLATES}, ceil(count(*) * ${POPULAR_SHARE}))::int as popular_n,
  least(${SPARSE_TEMPLATES}, ceil(count(*) * ${SPARSE_SHARE}))::int as sparse_n
from demo_spaces;

-- Rooms on listed floor plans, rooms that belong to a study space first.
create temp table demo_rooms on commit drop as
select ranked.*
from (
  select
    (row_number() over (order by s.id is null, md5(${quote(SALT)} || rz.id::text)) - 1)::int as rank,
    rz.id,
    s.noise_level,
    s.light_level,
    coalesce(s.features, '{}') as features,
    case
      when s.id is not null then 'space:' || s.id
      else 'building:' || fp.building_slug
    end as subject
  from public.room_zones as rz
  join public.floor_plans as fp
    on fp.id = rz.floor_plan_id
    and fp.is_listed
  left join public.spaces as s
    on s.id = rz.space_id
    and s.is_listed
) as ranked
where ranked.rank < ${ROOM_TEMPLATES};

-- The team, matched to accounts by email, or by name or uniqname for
-- teammates. Notices name the person, never the account.
create temp table demo_people (
  persona smallint primary key,
  label text not null,
  email text,
  name_pattern text,
  local_pattern text,
  user_id uuid,
  matches int not null default 0
) on commit drop;

insert into demo_people (persona, label, email, name_pattern, local_pattern)
values
${valuesRows(PEOPLE, [(p) => num(p.persona), (p) => quote(p.label), (p) => quote(p.email), (p) => quote(p.namePattern), (p) => quote(p.localPattern)])};

with accounts as (
  select
    u.id,
    u.created_at,
    lower(u.email) as email,
    lower(split_part(u.email, '@', 1)) as local_part,
    lower(trim(coalesce(u.raw_user_meta_data ->> 'full_name', ''))) as full_name,
    lower(trim(coalesce(u.raw_user_meta_data ->> 'name', ''))) as name
  from auth.users as u
  where lower(u.email) like '%@umich.edu'
),
matched as (
  select
    people.persona,
    accounts.id,
    count(*) over (partition by people.persona) as matches,
    row_number() over (partition by people.persona order by accounts.created_at, accounts.id) as nth
  from demo_people as people
  join accounts
    on (people.email is not null and accounts.email = people.email)
    or (
      people.email is null
      and accounts.email not in (select email from demo_people where email is not null)
      and (
        accounts.full_name ~ people.name_pattern
        or accounts.name ~ people.name_pattern
        or accounts.local_part ~ people.local_pattern
      )
    )
)
update demo_people
set user_id = matched.id, matches = matched.matches
from matched
where matched.persona = demo_people.persona
  and matched.nth = 1;

do $$
declare
  person record;
begin
  for person in select * from demo_people order by persona loop
    if person.user_id is null then
      raise notice '% has no account yet (never signed in): skipped.', person.label;
    elsif person.matches > 1 then
      raise notice '% matched % accounts; using the oldest.', person.label, person.matches;
    else
      raise notice '% matched an account.', person.label;
    end if;
  end loop;
end;
$$;

-- tier: popular / sparse = the crowd on a space, by tier rank; recent = the
-- crowd in the last few hours; room = the crowd on a room; mine / two_visit /
-- mine_room = a teammate. day_offset counts back from today (Ann Arbor), and
-- the minute of the day depends on whether that day is a weekend. keep is
-- compared with the day's weight; z_* are standard normal nudges; answered is
-- a bitmask: 1 noise, 2 light, 4 natural light, 8 busyness, 16 ease, 32 features.
create temp table demo_candidates (
  cid int primary key,
  tier text not null,
  rank int not null,
  persona smallint not null,
  day_offset smallint,
  minute_weekday smallint,
  minute_weekend smallint,
  minutes_ago smallint,
  keep real not null,
  cap smallint,
  answered smallint not null,
  z_noise real not null,
  z_light real not null,
  z_busy real not null,
  z_ease real not null
) on commit drop;

insert into demo_candidates values
${valuesRows(candidates, [
  (c) => num(c.cid),
  (c) => quote(c.tier),
  (c) => num(c.rank),
  (c) => num(c.persona),
  (c) => num(c.dayOffset),
  (c) => num(c.minuteWeekday),
  (c) => num(c.minuteWeekend),
  (c) => num(c.minutesAgo),
  (c) => num(c.keep),
  (c) => num(c.cap),
  (c) => num(c.answered),
  (c) => num(c.zNoise),
  (c) => num(c.zLight),
  (c) => num(c.zBusy),
  (c) => num(c.zEase),
])};

-- How busy each local hour usually is, 0 to 1.
create temp table demo_hour_load (hour int primary key, load real not null) on commit drop;
insert into demo_hour_load values
${hourLoad()
  .map(([hour, load]) => `  (${hour}, ${load})`)
  .join(",\n")};

create temp table demo_rows on commit drop as
with resolved as (
  select
    c.*,
    case when c.tier in ('room', 'mine_room') then 'room' else 'space' end as target_kind,
    sp.id as space_id,
    rm.id as room_zone_id,
    coalesce(sp.subject, rm.subject) as subject,
    coalesce(sp.noise_level, rm.noise_level) as prior_noise,
    coalesce(sp.light_level, rm.light_level) as prior_light,
    coalesce(sp.features, rm.features, '{}') as prior_features,
    coalesce(sp.noise_shift, 0) as noise_shift,
    coalesce(sp.light_shift, 0) as light_shift,
    coalesce(sp.rank, 20 + rm.rank) as popularity_rank,
    people.user_id
  from demo_candidates as c
  cross join demo_tiers as tiers
  left join demo_spaces as sp
    on c.tier not in ('room', 'mine_room')
    and sp.rank = case c.tier
      when 'popular' then case when c.rank < tiers.popular_n then c.rank end
      when 'sparse' then case when c.rank < tiers.sparse_n then tiers.popular_n + c.rank end
      else c.rank
    end
  left join demo_rooms as rm
    on c.tier in ('room', 'mine_room')
    and rm.rank = c.rank
  left join demo_people as people
    on people.persona = c.persona
  where coalesce(sp.id, rm.id) is not null
    and (c.persona = 0 or people.user_id is not null)
),
timed as (
  select
    resolved.*,
    case
      when resolved.minutes_ago is not null
        then clock.now_ts - make_interval(mins => resolved.minutes_ago)
      else (
        (clock.today - resolved.day_offset)
        + make_interval(mins => case
            when extract(dow from clock.today - resolved.day_offset) in (0, 6) then resolved.minute_weekend
            else resolved.minute_weekday
          end)
      ) at time zone 'America/Detroit'
    end as visited_at
  from resolved
  cross join demo_clock as clock
),
weighed as (
  select
    timed.*,
    timed.visited_at at time zone 'America/Detroit' as local_at,
    -- Sunday to Saturday: Sunday is a study day, Friday and Saturday aren't.
    (array[0.8, 1, 1, 1, 0.95, 0.7, 0.5])[extract(dow from timed.visited_at at time zone 'America/Detroit')::int + 1]
    * case
        -- Thanksgiving break: most students are away.
        when (timed.visited_at at time zone 'America/Detroit')::date between date '2026-11-25' and date '2026-11-29' then 0.3
        -- The last week of classes before finals is the busiest.
        when (timed.visited_at at time zone 'America/Detroit')::date > clock.today - 7 then 1.0
        else 0.8
      end as day_weight
  from timed
  cross join demo_clock as clock
),
kept as (
  select weighed.*
  from weighed
  cross join demo_clock as clock
  where weighed.visited_at > clock.now_ts - interval '${DAYS + 1} days'
    -- The team's own rows are at least 2 hours old, so the hourly limit
    -- never stops a live check-in in the demo.
    and weighed.visited_at <= clock.now_ts - case when weighed.persona = 0 then interval '5 minutes' else interval '2 hours' end
    and (weighed.minutes_ago is not null or weighed.cap is not null or weighed.keep < weighed.day_weight)
    and exists (
      select 1
      from demo_open as o
      where o.subject = weighed.subject
        and weighed.visited_at >= o.starts + interval '10 minutes'
        and weighed.visited_at <= o.ends - interval '10 minutes'
    )
),
numbered as (
  select
    kept.*,
    -- At most one check-in per person, place and hour (the app's limit).
    row_number() over (
      partition by kept.persona, kept.target_kind, coalesce(kept.space_id, kept.room_zone_id),
        case when kept.persona = 0 then kept.cid::text else date_trunc('hour', kept.visited_at)::text end
      order by kept.visited_at
    ) as in_hour,
    row_number() over (
      partition by kept.persona, kept.target_kind, coalesce(kept.space_id, kept.room_zone_id), kept.cap is not null
      order by kept.visited_at desc
    ) as latest
  from kept
),
latent as (
  select
    numbered.*,
    hour_load.load,
    -- 0 empty ... 4 packed
    0.2 + 2.6 * hour_load.load * numbered.day_weight
      + 0.6 * exp(-numbered.popularity_rank / 8.0)
      + 0.7 * numbered.z_busy as busy
  from numbered
  join demo_hour_load as hour_load
    on hour_load.hour = extract(hour from numbered.local_at)
  where numbered.in_hour = 1
    and (numbered.cap is null or numbered.latest <= numbered.cap)
),
latent_noise as (
  select
    latent.*,
    -- 0 quiet ... 3 loud, centred on the listed level.
    case latent.prior_noise
      when 'quiet' then 0.3
      when 'low_noise' then 1.1
      when 'conversational' then 2.0
      when 'loud' then 2.8
      else 1.3
    end
    + latent.noise_shift
    + 0.15 * (latent.busy - 2)
    + 0.5 * latent.z_noise as noise_value,
    -- 0 dim ... 2 bright: the listed level, else daylight in the day.
    case latent.prior_light
      when 'dim' then 0.1
      when 'moderate' then 1.0
      when 'bright' then 1.9
      else case
        when 'natural_light' = any(latent.prior_features)
          then case when extract(hour from latent.local_at) between 8 and 15 then 1.75 else 1.15 end
        else 1.0
      end
    end
    + latent.light_shift
    + 0.45 * latent.z_light as light_value
  from latent
)
select
  cid,
  persona,
  user_id,
  target_kind,
  space_id,
  room_zone_id,
  visited_at,
  case when answered & 1 > 0 then
    (array['quiet', 'low_noise', 'conversational', 'loud'])[1 + least(3, greatest(0, round(noise_value)))::int]::public.noise_level
  end as noise,
  case when answered & 2 > 0 then
    (array['dim', 'moderate', 'bright'])[1 + least(2, greatest(0, round(light_value)))::int]::public.light_level
  end as light,
  -- Daylight only where the listing has it, so check-ins never add the tag.
  case when answered & 4 > 0 then
    'natural_light' = any(prior_features) and z_light > -1.6
  end as natural_light,
  case when answered & 8 > 0 then
    (array['empty', 'some_seats', 'half_full', 'mostly_full', 'packed'])[1 + least(4, greatest(0, round(busy)))::int]::public.busyness_level
  end as busyness,
  case when answered & 16 > 0 then
    least(5, greatest(1, round(4.5 - 0.5 * noise_value - 0.25 * greatest(busy - 1, 0) + 0.6 * z_ease)))::smallint
  end as ease_of_focus,
  -- Only features the space already lists, never new ones.
  case when answered & 32 > 0 then
    array(
      select feature
      from unnest(prior_features) as feature
      where feature <> 'bookable'
        and get_byte(decode(md5(cid || ':' || feature), 'hex'), 0) < case feature
          when 'outlets' then 140
          when 'whiteboards' then 110
          when 'natural_light' then 100
          else 60
        end
    )
  else '{}'::public.space_feature[]
  end as features
from latent_noise;

insert into private.check_ins (
  user_id,
  space_id,
  room_zone_id,
  visited_at,
  created_at,
  noise,
  light,
  natural_light,
  busyness,
  ease_of_focus,
  features,
  is_demo
)
select
  user_id,
  space_id,
  room_zone_id,
  visited_at,
  visited_at,
  noise,
  light,
  natural_light,
  busyness,
  ease_of_focus,
  features,
  true
from demo_rows
order by visited_at, cid;

-- Favorites go after the person's real ones and never replace them.
create temp table demo_favorite_plan (
  persona smallint not null,
  ord int not null,
  kind text not null,
  rank int not null
) on commit drop;

insert into demo_favorite_plan values
${valuesRows(favoritePlan, [(f) => num(f.persona), (f) => num(f.ord), (f) => quote(f.kind), (f) => num(f.rank)])};

insert into public.favorites (user_id, space_id, building_slug, position, created_at, is_demo)
select
  people.user_id,
  case when plan.kind = 'space' then sp.id end,
  case when plan.kind = 'building' then sp.building_slug end,
  coalesce(
    (select max(f.position) + 1 from public.favorites as f where f.user_id = people.user_id),
    0
  ) + plan.ord,
  clock.now_ts - make_interval(days => 24 - 3 * plan.ord),
  true
from demo_favorite_plan as plan
join demo_people as people
  on people.persona = plan.persona
  and people.user_id is not null
join demo_spaces as sp
  on sp.rank = plan.rank
cross join demo_clock as clock
order by plan.persona, plan.ord
on conflict do nothing;

do $$
declare
  tiers record;
  totals record;
  person record;
  spot record;
begin
  select * into tiers from demo_tiers;
  select
    count(*) as all_rows,
    count(*) filter (where space_id is not null) as on_spaces,
    count(*) filter (where room_zone_id is not null) as on_rooms,
    count(*) filter (where user_id is null) as anonymous,
    count(*) filter (where visited_at > now() - interval '3 hours') as last_three_hours,
    count(distinct space_id) as spaces,
    count(distinct room_zone_id) as rooms
  into totals
  from private.check_ins
  where is_demo;

  raise notice 'Listed spaces with opening hours in the window: % (% popular, % sparse, the rest left empty).',
    tiers.eligible, least(tiers.popular_n, tiers.eligible), greatest(0, least(tiers.sparse_n, tiers.eligible - tiers.popular_n));
  raise notice 'Demo check-ins: % (% on % spaces, % on % rooms, % without an account, % in the last 3 hours).',
    totals.all_rows, totals.on_spaces, totals.spaces, totals.on_rooms, totals.rooms, totals.anonymous, totals.last_three_hours;
  if (select count(*) from demo_rooms) = 0 then
    raise notice 'No rooms on listed floor plans (room_zones), so no room check-ins.';
  end if;

  for person in
    select
      people.label,
      (select count(*) from private.check_ins as ci where ci.is_demo and ci.user_id = people.user_id) as check_ins,
      (select count(*) from public.favorites as f where f.is_demo and f.user_id = people.user_id) as favorites
    from demo_people as people
    where people.user_id is not null
    order by people.persona
  loop
    raise notice '%: % demo check-ins, % demo favorites.', person.label, person.check_ins, person.favorites;
  end loop;

  for spot in
    select people.label, sp.name
    from demo_people as people
    join private.check_ins as ci on ci.user_id = people.user_id
    join demo_spaces as sp on sp.id = ci.space_id
    where people.user_id is not null
      and not exists (
        select 1 from public.favorites as f
        where f.user_id = people.user_id and f.space_id = sp.id
      )
    group by people.label, people.persona, sp.name
    having count(*) = 2
    order by people.persona, sp.name
  loop
    raise notice '% has 2 check-ins at %: a third offers "Add to your spots".', spot.label, spot.name;
  end loop;
end;
$$;

do $$
begin
  if exists (
    (select * from demo_real_before except (${REAL_ROWS_SQL}))
    union all
    ((${REAL_ROWS_SQL}) except select * from demo_real_before)
  ) then
    raise exception 'Real check-ins or favorites changed during the demo load; rolling back.';
  end if;
  raise notice 'Real check-ins and favorites are unchanged.';
end;
$$;

commit;
`;
}

if (process.argv.includes("--remove")) {
  process.stdout.write(REMOVE_SQL);
} else {
  process.stdout.write(await loadSql());
}
