-- =============================================================================
-- Worker Connect — 0004: notification triggers
-- notify() is the single insert helper; every trigger below is SECURITY
-- DEFINER so it can write to public.notifications (which has no INSERT
-- policy for clients).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- notify(): insert one notification row, return its id
-- ---------------------------------------------------------------------------
create or replace function public.notify(
  p_profile     uuid,
  p_type        text,
  p_entity_type text,
  p_entity_id   uuid,
  p_params      jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.notifications (profile_id, type, entity_type, entity_id, params)
  values (
    p_profile,
    p_type,
    p_entity_type,
    p_entity_id,
    coalesce(p_params, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- The helper is only meant to be reached from the security-definer triggers
-- below; clients have no INSERT policy on notifications and must not be able
-- to call this directly either.
revoke execute on function public.notify(uuid, text, text, uuid, jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- notify_application_insert(): new application -> the job's employer
-- ---------------------------------------------------------------------------
create or replace function public.notify_application_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employer    uuid;
  v_job_title   text;
  v_worker_name text;
begin
  select j.employer_id, j.title
    into v_employer, v_job_title
  from public.jobs j
  where j.id = new.job_id;

  select p.full_name
    into v_worker_name
  from public.workers w
  join public.profiles p on p.id = w.profile_id
  where w.profile_id = new.worker_id;

  if v_employer is not null then
    perform public.notify(
      v_employer,
      'application_received',
      'application',
      new.id,
      jsonb_build_object(
        'job_title', v_job_title,
        'worker_name', coalesce(v_worker_name, ''),
        'application_id', new.id
      )
    );
  end if;

  return new;
end;
$$;

create trigger notify_application_insert
  after insert on public.applications
  for each row
  execute function public.notify_application_insert();

-- ---------------------------------------------------------------------------
-- notify_application_status(): status change -> the applicant
-- ---------------------------------------------------------------------------
create or replace function public.notify_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_title text;
begin
  select j.title
    into v_job_title
  from public.jobs j
  where j.id = new.job_id;

  perform public.notify(
    new.worker_id,
    'application_status',
    'application',
    new.id,
    jsonb_build_object(
      'job_title', v_job_title,
      'status', new.status
    )
  );

  return new;
end;
$$;

create trigger notify_application_status
  after update on public.applications
  for each row
  when (old.status is distinct from new.status)
  execute function public.notify_application_status();

-- ---------------------------------------------------------------------------
-- notify_job_closed(): job closed -> every applicant
-- ---------------------------------------------------------------------------
create or replace function public.notify_job_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (profile_id, type, entity_type, entity_id, params)
  select distinct a.worker_id,
         'job_closed',
         'job',
         new.id,
         jsonb_build_object('job_title', new.title)
  from public.applications a
  where a.job_id = new.id;

  return new;
end;
$$;

create trigger notify_job_closed
  after update on public.jobs
  for each row
  when (old.status = 'open' and new.status = 'closed')
  execute function public.notify_job_closed();

-- ---------------------------------------------------------------------------
-- notify_job_updated(): an open job's headline fields changed -> applicants
-- ---------------------------------------------------------------------------
create or replace function public.notify_job_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed jsonb;
begin
  select coalesce(jsonb_agg(changed_key), '[]'::jsonb)
    into v_changed
  from (
    select unnest(array[
      case when new.title       is distinct from old.title       then 'title'       end,
      case when new.salary_min  is distinct from old.salary_min  then 'salary_min'  end,
      case when new.salary_max  is distinct from old.salary_max  then 'salary_max'  end,
      case when new.vacancies   is distinct from old.vacancies   then 'vacancies'   end
    ]) as changed_key
  ) keys
  where changed_key is not null;

  insert into public.notifications (profile_id, type, entity_type, entity_id, params)
  select distinct a.worker_id,
         'job_updated',
         'job',
         new.id,
         jsonb_build_object('job_title', new.title, 'changed', v_changed)
  from public.applications a
  where a.job_id = new.id;

  return new;
end;
$$;

create trigger notify_job_updated
  after update on public.jobs
  for each row
  when (
    new.status = 'open'
    and (
      new.title       is distinct from old.title
      or new.salary_min is distinct from old.salary_min
      or new.salary_max is distinct from old.salary_max
      or new.vacancies  is distinct from old.vacancies
    )
  )
  execute function public.notify_job_updated();
