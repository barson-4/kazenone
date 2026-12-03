-- Run once in Supabase Dashboard > SQL Editor for an existing kazenone database.
-- Handles are normalized to lowercase and whitespace is rejected.

create or replace function public.normalize_reviewer_handle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.handle := lower(new.handle);
  if new.handle ~ '[[:space:]]' then
    raise exception using errcode = 'P0001', message = 'REVIEWER_HANDLE_INVALID';
  end if;
  return new;
end;
$$;

revoke all on function public.normalize_reviewer_handle() from public, anon, authenticated;
drop trigger if exists reviewer_profiles_normalize_handle on public.reviewer_profiles;
create trigger reviewer_profiles_normalize_handle
  before insert or update of handle on public.reviewer_profiles
  for each row execute procedure public.normalize_reviewer_handle();

-- Keep existing valid handles usable; the unique handle_key index prevents collisions.
update public.reviewer_profiles
set handle = lower(handle)
where handle !~ '[[:space:]]' and handle <> lower(handle);

create or replace function public.require_registered_reviewer_handle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reviewer_handle ~ '[[:space:]]' then
    raise exception using
      errcode = 'P0001',
      message = 'REVIEWER_HANDLE_INVALID';
  end if;
  new.reviewer_handle := lower(new.reviewer_handle);
  if not exists (
    select 1
    from public.reviewer_profiles as profile
    where profile.handle_key = new.reviewer_handle
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'REVIEWER_HANDLE_NOT_FOUND';
  end if;
  return new;
end;
$$;

revoke all on function public.require_registered_reviewer_handle() from public, anon, authenticated;
drop trigger if exists submissions_require_registered_reviewer_handle on public.submissions;
create trigger submissions_require_registered_reviewer_handle
  before insert or update of reviewer_handle on public.submissions
  for each row execute procedure public.require_registered_reviewer_handle();
