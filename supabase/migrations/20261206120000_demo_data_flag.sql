-- Seeded demo activity is flagged, so it can be told apart from real
-- check-ins and favorites and removed in one statement per table:
--
--   delete from private.check_ins where is_demo;
--   delete from public.favorites where is_demo;
--
-- scripts/demo/generate.mjs writes the rows (docs/technical/demo-data.md).
-- Nothing the app does sets is_demo: submit_check_in() lists its columns, and
-- the trigger below keeps clients from setting it on favorites.
--
-- Idempotent on purpose: the "demo_data" part of the Load production data
-- workflow runs this same file before loading, so applying it again on merge
-- changes nothing.

alter table private.check_ins
  add column if not exists is_demo boolean not null default false;

alter table public.favorites
  add column if not exists is_demo boolean not null default false;

comment on column private.check_ins.is_demo is
  'True for simulated check-ins from scripts/demo. Never set by the app.';
comment on column public.favorites.is_demo is
  'True for favorites added by scripts/demo. Clients cannot set it.';

-- Clients write favorites directly (owner-only RLS). They may not mark a row
-- as demo data or unmark one: an insert is always real, and an update keeps
-- the old flag. The loader connects as postgres and is not affected.
create or replace function private.keep_favorite_demo_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.is_demo := false;
    else
      new.is_demo := old.is_demo;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.keep_favorite_demo_flag()
  from public, anon, authenticated;

create or replace trigger favorites_keep_demo_flag
before insert or update on public.favorites
for each row
execute function private.keep_favorite_demo_flag();
