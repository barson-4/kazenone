-- Run once in Supabase Dashboard > SQL Editor for the kazenone project.

create table if not exists public.reviewer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  handle text not null check (char_length(btrim(handle)) between 1 and 80),
  handle_key text generated always as (lower(btrim(handle))) stored unique,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  reviewer_handle text not null check (char_length(btrim(reviewer_handle)) between 1 and 80),
  reviewer_handle_key text generated always as (lower(btrim(reviewer_handle))) stored,
  work text not null check (char_length(btrim(work)) between 1 and 100),
  submitter_name text not null check (char_length(btrim(submitter_name)) between 1 and 80),
  language text not null check (char_length(btrim(language)) between 1 and 80),
  contact text not null default '' check (char_length(contact) <= 160),
  note text not null default '' check (char_length(note) <= 1000),
  subtitle text not null check (char_length(btrim(subtitle)) between 1 and 50000),
  checked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists submissions_reviewer_handle_key_idx
  on public.submissions (reviewer_handle_key);
create index if not exists submissions_created_at_idx
  on public.submissions (created_at desc);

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

alter table public.reviewer_profiles enable row level security;
alter table public.submissions enable row level security;

revoke all on table public.reviewer_profiles from anon, authenticated;
revoke all on table public.submissions from anon, authenticated;
grant select on table public.reviewer_profiles to authenticated;
grant insert (user_id, handle) on table public.reviewer_profiles to authenticated;
grant insert (reviewer_handle, work, submitter_name, language, contact, note, subtitle)
  on table public.submissions to anon, authenticated;
grant select, delete on table public.submissions to authenticated;
grant update (checked) on table public.submissions to authenticated;

drop policy if exists "Reviewers can read their own profile" on public.reviewer_profiles;
create policy "Reviewers can read their own profile"
  on public.reviewer_profiles for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Reviewers can create their own profile" on public.reviewer_profiles;
create policy "Reviewers can create their own profile"
  on public.reviewer_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Anyone can submit captions" on public.submissions;
create policy "Anyone can submit captions"
  on public.submissions for insert to anon, authenticated
  with check (true);

drop policy if exists "Reviewers can read submissions addressed to them" on public.submissions;
create policy "Reviewers can read submissions addressed to them"
  on public.submissions for select to authenticated
  using (exists (
    select 1
    from public.reviewer_profiles profile
    where profile.user_id = (select auth.uid())
      and profile.handle_key = submissions.reviewer_handle_key
  ));

drop policy if exists "Reviewers can mark their own submissions checked" on public.submissions;
create policy "Reviewers can mark their own submissions checked"
  on public.submissions for update to authenticated
  using (exists (
    select 1
    from public.reviewer_profiles profile
    where profile.user_id = (select auth.uid())
      and profile.handle_key = submissions.reviewer_handle_key
  ))
  with check (exists (
    select 1
    from public.reviewer_profiles profile
    where profile.user_id = (select auth.uid())
      and profile.handle_key = submissions.reviewer_handle_key
  ));

drop policy if exists "Reviewers can delete their own submissions" on public.submissions;
create policy "Reviewers can delete their own submissions"
  on public.submissions for delete to authenticated
  using (exists (
    select 1
    from public.reviewer_profiles profile
    where profile.user_id = (select auth.uid())
      and profile.handle_key = submissions.reviewer_handle_key
  ));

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
drop trigger if exists on_auth_user_created_reviewer_profile on auth.users;
create trigger on_auth_user_created_reviewer_profile
  after insert on auth.users
  for each row execute procedure public.create_reviewer_profile();

create or replace function public.delete_reviewer_submissions_before_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer_key text;
begin
  select profile.handle_key into reviewer_key
  from public.reviewer_profiles as profile
  where profile.user_id = old.id;

  if reviewer_key is not null then
    delete from public.submissions
    where reviewer_handle_key = reviewer_key;
  end if;
  return old;
end;
$$;

revoke all on function public.delete_reviewer_submissions_before_auth_user_delete() from public, anon, authenticated;
drop trigger if exists on_auth_user_deleted_reviewer_submissions on auth.users;
create trigger on_auth_user_deleted_reviewer_submissions
  before delete on auth.users
  for each row execute procedure public.delete_reviewer_submissions_before_auth_user_delete();
