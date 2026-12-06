-- "Delete account" on /settings. A signed-in user deletes their own account,
-- with no secret key in the app: this function runs as its owner and only
-- ever touches the caller's own rows (auth.uid()), so there is no argument to
-- point it at anyone else.
--
-- What happens to each table that refers to a user:
--
--   auth.users                 the row is deleted. Supabase's own auth tables
--                              (identities, sessions, refresh tokens, MFA,
--                              one-time tokens) cascade from it, so every
--                              session ends and the next Google sign-in creates
--                              a brand-new user with a new id.
--   public.user_settings       deleted (also on delete cascade).
--   public.favorites           deleted (also on delete cascade), demo rows from
--                              scripts/demo included.
--   private.check_ins          kept, with user_id set to null (also the
--                              foreign key's on delete set null). ADR 0007 and
--                              0011: the anonymous public totals stay the same
--                              and nothing links the rows to the person any
--                              more, so "Your spots" starts empty on re-signup.
--   private.admins             untouched. It is keyed by email, so an admin who
--                              deletes their account and signs in again with the
--                              same @umich.edu address is still an admin.
--   floor_alignments.aligned_by, photos.uploaded_by,
--   space_locations.created_by untouched. They are admin emails stamped on
--                              team content, with no foreign key to auth.users,
--                              so the floors, photos and space edits stay.
--
-- favorites and user_settings are deleted explicitly, and check-ins unlinked
-- explicitly, so the outcome doesn't depend on each foreign key's on delete
-- rule staying as it is.

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  requesting_user uuid := auth.uid();
begin
  if requesting_user is null then
    raise exception 'Sign in to delete your account'
      using errcode = '42501';
  end if;

  delete from public.favorites
  where favorites.user_id = requesting_user;

  delete from public.user_settings
  where user_settings.user_id = requesting_user;

  update private.check_ins
  set user_id = null
  where check_ins.user_id = requesting_user;

  -- Deleting an account that is already gone is not an error, so retrying
  -- after a dropped response still succeeds.
  delete from auth.users
  where users.id = requesting_user;
end;
$$;

comment on function public.delete_my_account() is
  'Deletes the caller''s account, settings and favorites; keeps their check-ins with no user.';

revoke execute on function public.delete_my_account()
  from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;
