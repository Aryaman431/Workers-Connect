-- =============================================================================
-- Worker Connect — 0003: auth + integrity triggers
-- =============================================================================

-- ---------------------------------------------------------------------------
-- handle_new_user(): AFTER INSERT ON auth.users
-- Supabase already ships the `on_auth_user_created` trigger on auth.users
-- pointing at public.handle_new_user(); this migration replaces that function.
-- The trigger fires as part of the auth stack and does not require EXECUTE
-- privileges for anon/authenticated, so revoking them is safe.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role         text;
  v_full_name    text;
  v_phone        text;
  v_company_name text;
  v_location     text;
begin
  -- role: only 'worker'/'employer' are accepted, anything else -> null
  v_role := nullif(trim(coalesce(new.raw_user_meta_data ->> 'role', '')), '');
  if v_role is distinct from 'worker' and v_role is distinct from 'employer' then
    v_role := null;
  end if;

  -- full_name: fall back to 'New user', clamp to the 2..80 check
  v_full_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_full_name is null or char_length(v_full_name) < 2 then
    v_full_name := 'New user';
  end if;

  v_phone        := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');
  v_company_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'company_name', '')), '');
  v_location     := nullif(trim(coalesce(new.raw_user_meta_data ->> 'location', '')), '');

  insert into public.profiles (id, role, full_name, location)
  values (new.id, v_role, left(v_full_name, 80), left(v_location, 120));

  if v_role = 'worker' then
    insert into public.workers (profile_id)
    values (new.id);

    -- only persist a phone that satisfies the worker_contacts regex
    if v_phone is not null and v_phone ~ '^\+?[0-9][0-9 -]{6,17}$' then
      insert into public.worker_contacts (profile_id, phone)
      values (new.id, v_phone);
    end if;

  elsif v_role = 'employer' then
    -- only create the employers row when company_name satisfies its checks
    if v_company_name is not null then
      v_company_name := left(v_company_name, 100);
      if char_length(v_company_name) >= 2 then
        insert into public.employers (profile_id, company_name)
        values (new.id, v_company_name);
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon;

-- ---------------------------------------------------------------------------
-- enforce_profile_role_immutable(): the role may be chosen exactly once
-- (null -> 'worker'/'employer'), never changed afterwards.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_profile_role_immutable()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role then
    if old.role is null and new.role in ('worker', 'employer') then
      return new; -- first-time role assignment is allowed
    end if;
    raise exception 'profile role cannot be changed';
  end if;
  return new;
end;
$$;

create trigger enforce_profile_role_immutable
  before update on public.profiles
  for each row
  execute function public.enforce_profile_role_immutable();

-- ---------------------------------------------------------------------------
-- enforce_application_update(): column- and transition-level rules on top of
-- RLS (RLS decides WHO, this decides WHAT they may change).
--   worker   (old.worker_id = auth.uid()):
--     - status may only become 'withdrawn' (or stay unchanged)
--     - cover_note editable only while old.status = 'pending'
--     - job_id / worker_id / match_score must not change
--   employer (employer_owns_job(old.job_id)):
--     - status may only move pending|shortlisted|accepted ->
--       shortlisted|rejected|accepted (or stay unchanged)
--     - every other column must not change
--   anyone else: not authorized
-- Note: service-role updates (auth.uid() is null) fall through to the final
-- RAISE, so they cannot modify applications either.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_application_update()
returns trigger
language plpgsql
as $$
begin
  if old.worker_id = auth.uid() then
    -- worker branch
    if new.job_id is distinct from old.job_id
       or new.worker_id is distinct from old.worker_id
       or new.match_score is distinct from old.match_score then
      raise exception 'worker cannot change job, worker, or match score';
    end if;

    if new.cover_note is distinct from old.cover_note
       and old.status <> 'pending' then
      raise exception 'cover note can only be edited while the application is pending';
    end if;

    if new.status is distinct from old.status
       and new.status <> 'withdrawn' then
      raise exception 'a worker may only withdraw an application';
    end if;

    return new;

  elsif public.employer_owns_job(old.job_id) then
    -- employer branch: status only, nothing else
    if new.job_id is distinct from old.job_id
       or new.worker_id is distinct from old.worker_id
       or new.cover_note is distinct from old.cover_note
       or new.match_score is distinct from old.match_score
       or new.match_reasons is distinct from old.match_reasons
       or new.created_at is distinct from old.created_at then
      raise exception 'not authorized';
    end if;

    if new.status is distinct from old.status then
      if old.status not in ('pending', 'shortlisted', 'accepted')
         or new.status not in ('shortlisted', 'rejected', 'accepted') then
        raise exception 'not authorized';
      end if;
    end if;

    return new;
  end if;

  raise exception 'not authorized';
end;
$$;

create trigger enforce_application_update
  before update on public.applications
  for each row
  execute function public.enforce_application_update();
