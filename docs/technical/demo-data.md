# Demo Data

Status: added 2026-12-06 for the final demo (Dec 11). Remove it after the demo.

Production had one check-in and one favorite, so everything built on check-ins
looked empty. The roadmap planned "busyness patterns seeded with simulated data
for the demo". `scripts/demo/generate.mjs` writes that simulated activity:
check-ins and favorites only. There is no free text anywhere in the schema, and
the generator adds none.

## Everything is flagged

`private.check_ins.is_demo` and `public.favorites.is_demo` (migration
`20261206120000_demo_data_flag.sql`) are `false` by default and `true` on every
row the generator writes. Nothing in the app sets them: `submit_check_in()` lists
its columns, and a trigger forces the flag on favorites back to its old value
(false on insert) when a client writes. Removing all demo data is one statement
per table:

```sql
delete from private.check_ins where is_demo;
delete from public.favorites where is_demo;
```

The public aggregates (`check_in_summary()`, `check_in_overview()`) count demo
rows like real ones. That is the point of loading them, and also why the demo
should say the activity is seeded (below).

## What is generated

The script prints SQL. Its output never changes (seeded RNG, no clock); what it
means is decided when the SQL runs, against that database:

- **Times are relative to `now()`** in Ann Arbor time: the last 28 days, plus a
  few check-ins from the last three hours on the demo-path spaces. Load it close
  to the demo so "right now" is fresh.
- **Only while a space is open.** Each check-in is kept only if it falls inside
  the space's opening hours for that date, resolved like
  `src/lib/data/opening-hours.ts` (a space's own rows replace its building's; the
  narrowest period wins). Spaces with no hours get no check-ins.
- **Busier when students study.** Afternoon and evening peaks, Sunday to Thursday
  busiest, Friday and Saturday light, Thanksgiving break (Nov 25–29) nearly empty,
  and the last week before finals the busiest.
- **Which spaces.** Listed spaces with opening hours are ranked: the demo-path
  spaces first (`FEATURED` in the script: Shapiro, Hatcher, the Duderstadt AAEL,
  Taubman and others), then a fixed shuffle. The top 70% get steady traffic
  (roughly 10 to 60 check-ins each), the next 15% get one to four, and the rest
  stay empty, so empty states still show.
- **Each space keeps its character.** Answers come from the space's own listing:
  noise centres on its `noise_level` with a small per-space lean, so quiet floors
  stay mostly quiet and some answers disagree. Light follows `light_level`, else
  daylight in the day where the space lists natural light. Busyness follows the
  hour, and ease of focus follows noise and busyness. Natural light and the
  features people tick are only ever ones the space already lists, so check-ins
  can't add a tag (such as wheelchair access) that the listing doesn't have.
- **Rooms.** Up to 24 rooms on listed floor plans (`room_zones`) get a few
  check-ins each. If there are none, the load says so and skips them.
- **The team.** Tanner (by email) and teammates Calvin, Gjonpjer and Mark Zhu (by
  name or uniqname) are looked up in `auth.users` when the SQL runs. Anyone who
  has never signed in is skipped, and the load prints who matched. Each match
  gets a personal history at a handful of regular spots (about 10 to 20 check-ins,
  none in the last two hours, so the hourly limit never blocks a live check-in),
  and 4 to 7 favorites that overlap on the most popular spaces, after their real
  ones. Tanner also gets exactly two check-ins at two spaces he hasn't saved: a
  third check-in there in the demo offers "Add to your spots".
- **Everyone else** is stored with `user_id` null, which is what check-ins from a
  deleted account look like. The aggregates count them; nobody's own history
  shows them. That keeps the team's "Your spots" believable instead of giving
  four people hundreds of check-ins each.

At most one check-in per person, place and hour, as the app allows.

## What it fills in, and what it can't

The thresholds the UI uses (as of this change):

| Where | Needs |
|---|---|
| What it's like, floor-plan noise colours | 3 or more check-ins giving the same answer, and no tie (`CHECK_IN_CONSENSUS_MIN`). Natural light needs 3 "yes"; it never removes a listed tag. The floor plan asks for a summary only when a space has 3 or more check-ins. |
| "Quietest floor" note | Two or more floors of a building with check-ins, and one strictly quieter |
| Your spots, Your rotation | Any favorites |
| My spots month card, Places you've checked in | Any of your own check-ins (counts are all-time; the RPC has no per-visit dates) |
| "Add to your spots" toast | Your third check-in at a space you haven't saved |
| Aggregate window | 90 days by default (`since`); `last_at` is rounded to 15 minutes |

Two things check-ins don't feed today, so this data doesn't change them:
building busyness charts and "Usually fairly busy" come from Google's popular
times (`building_popular_times`), and Home's Recommended ranks on the listing
alone.

## Loading and removing

Production data only goes in through the **Load production data** workflow
(Actions tab):

- `demo_data` applies the idempotent `is_demo` migration, deletes earlier demo
  rows, loads fresh ones in one transaction, and prints who matched and the
  counts. Then it prints what the aggregate functions return for a few demo-path
  spaces (`scripts/demo/check.sql`). Reloading is safe: the load checksums the
  real (not demo) check-ins and favorites before and after, and rolls back if
  they differ.
- `demo_data_remove` deletes every `is_demo` row and prints how many.

Run `demo_data` the evening before the demo or that morning (times are relative
to the load), and again after any teammate signs in for the first time so they
get a history. Remove it after the demo.

To try it locally: `npx supabase db reset`, then
`node scripts/demo/generate.mjs | psql "$LOCAL_DB_URL"`. Locally there are no
accounts, so add `auth.users` rows first if you want personal histories.

## Say it's seeded

The check-ins are simulated. Real students may see "From check-ins" values that
came from this data. In the demo, say so plainly ("the activity here is seeded
for the demo; real check-ins work the same way"), and run `demo_data_remove`
afterwards.
