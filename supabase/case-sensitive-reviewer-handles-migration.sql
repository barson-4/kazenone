-- Run once in Supabase Dashboard > SQL Editor for an existing kazenone database.
-- Reviewer handles now preserve case; matching is case-sensitive. Whitespace remains forbidden.

begin;

-- The previous generated key lowercased handles and its unique constraint prevented
-- registrations that differed only by case. Keep that legacy column unused and add exact keys.
alter table public.reviewer_profiles drop constraint if exists reviewer_profiles_handle_key_key;
alter table public.reviewer_profiles
  add column if not exists handle_exact_key text generated always as (btrim(handle)) stored;
create unique index if not exists reviewer_profiles_handle_exact_key_idx
  on public.reviewer_profiles (handle_exact_key);

alter table public.submissions
  add column if not exists reviewer_handle_exact_key text generated always as (btrim(reviewer_handle)) stored;
create index if not exists submissions_reviewer_handle_exact_key_idx
  on public.submissions (reviewer_handle_exact_key);

create or replace function public.normalize_reviewer_handle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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
  if not exists (
    select 1
    from public.reviewer_profiles as profile
    where profile.handle_exact_key = new.reviewer_handle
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

drop policy if exists "Reviewers can read submissions addressed to them" on public.submissions;
create policy "Reviewers can read submissions addressed to them"
  on public.submissions for select to authenticated
  using (exists (
    select 1 from public.reviewer_profiles as profile
    where profile.user_id = (select auth.uid())
      and profile.handle_exact_key = submissions.reviewer_handle_exact_key
  ));

drop policy if exists "Reviewers can mark their own submissions checked" on public.submissions;
create policy "Reviewers can mark their own submissions checked"
  on public.submissions for update to authenticated
  using (exists (
    select 1 from public.reviewer_profiles as profile
    where profile.user_id = (select auth.uid())
      and profile.handle_exact_key = submissions.reviewer_handle_exact_key
  ))
  with check (exists (
    select 1 from public.reviewer_profiles as profile
    where profile.user_id = (select auth.uid())
      and profile.handle_exact_key = submissions.reviewer_handle_exact_key
  ));

drop policy if exists "Reviewers can delete their own submissions" on public.submissions;
create policy "Reviewers can delete their own submissions"
  on public.submissions for delete to authenticated
  using (exists (
    select 1 from public.reviewer_profiles as profile
    where profile.user_id = (select auth.uid())
      and profile.handle_exact_key = submissions.reviewer_handle_exact_key
  ));

create or replace function public.delete_reviewer_submissions_before_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer_key text;
begin
  select profile.handle_exact_key into reviewer_key
  from public.reviewer_profiles as profile
  where profile.user_id = old.id;

  if reviewer_key is not null then
    delete from public.submissions
    where reviewer_handle_exact_key = reviewer_key;
  end if;
  return old;
end;
$$;

commit;
