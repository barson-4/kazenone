-- Run once in Supabase Dashboard > SQL Editor to update account deletion behavior.
-- Run registered-reviewer-required-migration.sql and
-- case-sensitive-reviewer-handles-migration.sql first.
-- Existing accounts stay in place. Submissions for previously retired handles are removed,
-- then those handles are released for registration again.

do $$
begin
  if to_regclass('public.retired_reviewer_handles') is not null then
    execute $query$
      delete from public.submissions
      where reviewer_handle_exact_key in (
        select handle_key from public.retired_reviewer_handles
      )
    $query$;
  end if;
end;
$$;

drop trigger if exists prevent_retired_reviewer_handle_reuse_before_insert on public.reviewer_profiles;
drop trigger if exists prevent_retired_reviewer_handle_reuse_before_update on public.reviewer_profiles;
drop function if exists public.prevent_retired_reviewer_handle_reuse();
drop table if exists public.retired_reviewer_handles;
revoke select on table public.reviewer_profiles from service_role;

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

revoke all on function public.delete_reviewer_submissions_before_auth_user_delete() from public, anon, authenticated;
drop trigger if exists on_auth_user_deleted_reviewer_submissions on auth.users;
create trigger on_auth_user_deleted_reviewer_submissions
  before delete on auth.users
  for each row execute procedure public.delete_reviewer_submissions_before_auth_user_delete();
