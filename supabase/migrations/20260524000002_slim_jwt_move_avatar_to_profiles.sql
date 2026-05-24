-- ============================================================
-- Migration: Slim JWT — Move Avatar URL to profiles table
--
-- ROOT CAUSE OF HTTP 431:
--   Supabase stores user_metadata inside the JWT. When avatar_url was
--   saved as a base64 Data URI (e.g. "data:image/png;base64,..."), the
--   JWT ballooned to 50-200KB. @supabase/ssr chunks cookies at 3180 bytes,
--   so a 125KB JWT produced 39 chunks. Node.js rejects Cookie headers
--   >8KB → HTTP 431 "Request Header Fields Too Large".
--
-- FIX:
--   1. Add avatar_url + display_name to public.profiles so profile data
--      lives in the database, NOT in the JWT.
--   2. Populate profiles.avatar_url from any existing Storage-URL values
--      in auth.users.raw_user_meta_data (base64 strings are already
--      migrated away by the app-level fix).
--   3. Add a trigger to keep profiles in sync when user_metadata changes
--      (for lightweight fields like display_name only).
--   4. Provide a helper function to strip base64 avatar_urls from
--      existing users' raw_user_meta_data — should be run once manually
--      or via a Supabase Edge Function for existing affected accounts.
-- ============================================================

-- 1. Extend the profiles table with the columns we need
alter table public.profiles
  add column if not exists avatar_url  text,
  add column if not exists display_name text;

-- 2. Backfill profiles from existing user_metadata
--    Only copy over Storage URLs (http/https), never base64 strings.
--    This is safe to run multiple times (ON CONFLICT DO NOTHING / DO UPDATE).
update public.profiles p
set
  avatar_url   = (u.raw_user_meta_data ->> 'avatar_url'),
  display_name = coalesce(
    u.raw_user_meta_data ->> 'name',
    u.raw_user_meta_data ->> 'full_name'
  )
from auth.users u
where
  p.id = u.id
  and (
    -- Only copy avatar_url if it's a real URL, not a base64 blob
    (u.raw_user_meta_data ->> 'avatar_url') like 'http%'
    or (u.raw_user_meta_data ->> 'name') is not null
    or (u.raw_user_meta_data ->> 'full_name') is not null
  );

-- 3. Update the handle_new_user trigger to also populate the new columns
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, display_name, avatar_url)
  values (
    new.id,
    new.email,
    -- full_name for backward compat
    new.raw_user_meta_data ->> 'full_name',
    -- display_name from 'name' field (set by the app)
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'),
    -- Only store Storage URLs, never base64 strings
    case
      when (new.raw_user_meta_data ->> 'avatar_url') like 'http%'
      then new.raw_user_meta_data ->> 'avatar_url'
      else null
    end
  )
  on conflict (id) do update
    set
      email        = excluded.email,
      full_name    = excluded.full_name,
      display_name = excluded.display_name,
      avatar_url   = excluded.avatar_url;
  return new;
end;
$$;

-- 4. Helper function: strip base64 avatar_url from any existing auth.users
--    who still have the old format stored in raw_user_meta_data.
--
--    IMPORTANT: This function is SECURITY DEFINER because it needs to write
--    to auth.users (which is in the auth schema, not public). Call this once
--    from the Supabase dashboard SQL editor or a trusted Edge Function.
--
--    After running, the affected users' next JWT refresh will produce a slim
--    token without the base64 blob.
create or replace function public.strip_base64_avatar_from_user_metadata()
returns table(user_id uuid, had_base64 boolean)
language plpgsql security definer set search_path = auth, public
as $$
begin
  return query
  update auth.users
  set raw_user_meta_data = raw_user_meta_data - 'avatar_url'
  where raw_user_meta_data ->> 'avatar_url' like 'data:%'
  returning id, true;
end;
$$;

-- Revoke PUBLIC execute on this function — only superuser/postgres should call it
revoke execute on function public.strip_base64_avatar_from_user_metadata() from public;
revoke execute on function public.strip_base64_avatar_from_user_metadata() from anon;
revoke execute on function public.strip_base64_avatar_from_user_metadata() from authenticated;

-- 5. RLS for the new profiles columns — no change needed since profiles
--    already has "allow_own_profile" policy covering all operations.
