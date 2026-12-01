-- Run once in Supabase Dashboard > SQL Editor before enabling Google OAuth.
-- Existing reviewer accounts and submissions are not deleted or changed.

grant insert (user_id, handle) on table public.reviewer_profiles to authenticated;

drop policy if exists "Reviewers can create their own profile" on public.reviewer_profiles;
create policy "Reviewers can create their own profile"
  on public.reviewer_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));

create or replace function public.create_reviewer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  submitted_handle text := btrim(new.raw_user_meta_data ->> 'handle');
begin
  if submitted_handle is null or submitted_handle = '' then
    -- Google OAuth users choose their public reviewer handle after their first login.
    return new;
  end if;
  if char_length(submitted_handle) not between 1 and 80 then
    raise exception 'A valid reviewer handle is required';
  end if;

  insert into public.reviewer_profiles (user_id, handle)
  values (new.id, submitted_handle);
  return new;
end;
$$;

revoke all on function public.create_reviewer_profile() from public, anon, authenticated;
