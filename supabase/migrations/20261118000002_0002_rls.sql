-- =============================================================================
-- Worker Connect — 0002: row level security
-- All helper functions are SECURITY DEFINER with search_path = public.
-- RLS is enabled on every table: no policy = deny. No anon policies anywhere
-- (the storage "public read" policy below is required by spec).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------
create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_employer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_profile_role() = 'employer';
$$;

create or replace function public.is_worker()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_profile_role() = 'worker';
$$;

create or replace function public.employer_owns_job(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.jobs j
    where j.id = p_job
      and j.employer_id = auth.uid()
  );
$$;

-- The applicant can see their own contact; an employer can see the contact of
-- a worker who applied to one of that employer's jobs.
create or replace function public.can_view_worker_contact(p_worker uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_worker = auth.uid()
      or (
        public.is_employer()
        and exists (
          select 1
          from public.applications a
          join public.jobs j on j.id = a.job_id
          where a.worker_id = p_worker
            and j.employer_id = auth.uid()
        )
      );
$$;

create or replace function public.can_view_job_contact(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.employer_owns_job(p_job) or public.is_worker();
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS on every table (default deny)
-- ---------------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.workers          enable row level security;
alter table public.worker_contacts  enable row level security;
alter table public.employers        enable row level security;
alter table public.skills           enable row level security;
alter table public.worker_skills    enable row level security;
alter table public.jobs             enable row level security;
alter table public.job_skills       enable row level security;
alter table public.job_contacts     enable row level security;
alter table public.applications     enable row level security;
alter table public.saved_jobs       enable row level security;
alter table public.saved_workers    enable row level security;
alter table public.notifications    enable row level security;
alter table public.reports          enable row level security;

-- ---------------------------------------------------------------------------
-- profiles: world-readable; users manage only their own row (no INSERT —
-- rows are created by the auth trigger in 0003)
-- ---------------------------------------------------------------------------
create policy "profiles_select_all"
  on public.profiles for select
  using (true);

create policy "profiles_update_own"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles_delete_own"
  on public.profiles for delete
  using (id = auth.uid());

-- ---------------------------------------------------------------------------
-- workers: self-service only
-- ---------------------------------------------------------------------------
create policy "workers_select_all"
  on public.workers for select
  using (true);

create policy "workers_insert_own"
  on public.workers for insert
  with check (profile_id = auth.uid());

create policy "workers_update_own"
  on public.workers for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- worker_contacts: owner plus employers the worker has applied to
-- ---------------------------------------------------------------------------
create policy "worker_contacts_select_viewable"
  on public.worker_contacts for select
  using (profile_id = auth.uid() or public.can_view_worker_contact(profile_id));

create policy "worker_contacts_insert_own"
  on public.worker_contacts for insert
  with check (profile_id = auth.uid());

create policy "worker_contacts_update_own"
  on public.worker_contacts for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- employers: self-service only; insert requires the profile role to be set
-- ---------------------------------------------------------------------------
create policy "employers_select_all"
  on public.employers for select
  using (true);

create policy "employers_insert_own_employer"
  on public.employers for insert
  with check (profile_id = auth.uid() and public.is_employer());

create policy "employers_update_own"
  on public.employers for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- skills: read-only for clients (writes revoked outright below)
-- ---------------------------------------------------------------------------
create policy "skills_select_all"
  on public.skills for select
  using (true);

revoke insert, update, delete on public.skills from anon, authenticated;

-- ---------------------------------------------------------------------------
-- worker_skills: owner manages own skill rows (separate policy per command)
-- ---------------------------------------------------------------------------
create policy "worker_skills_select_all"
  on public.worker_skills for select
  using (true);

create policy "worker_skills_insert_own"
  on public.worker_skills for insert
  with check (worker_id = auth.uid());

create policy "worker_skills_update_own"
  on public.worker_skills for update
  using (worker_id = auth.uid())
  with check (worker_id = auth.uid());

create policy "worker_skills_delete_own"
  on public.worker_skills for delete
  using (worker_id = auth.uid());

-- ---------------------------------------------------------------------------
-- jobs: open jobs are public; owners see their own (including closed);
-- applicants can still see jobs they applied to. No DELETE policy.
-- ---------------------------------------------------------------------------
create policy "jobs_select_visible"
  on public.jobs for select
  using (
    status = 'open'
    or employer_id = auth.uid()
    or exists (
      select 1 from public.applications a
      where a.job_id = jobs.id
        and a.worker_id = auth.uid()
    )
  );

create policy "jobs_insert_employer"
  on public.jobs for insert
  with check (employer_id = auth.uid() and public.is_employer());

create policy "jobs_update_own"
  on public.jobs for update
  using (employer_id = auth.uid())
  with check (employer_id = auth.uid());

-- ---------------------------------------------------------------------------
-- job_skills: readable by all; only the job's employer may write
-- ---------------------------------------------------------------------------
create policy "job_skills_select_all"
  on public.job_skills for select
  using (true);

create policy "job_skills_insert_employer"
  on public.job_skills for insert
  with check (
    exists (
      select 1 from public.jobs j
      where j.id = job_id
        and j.employer_id = auth.uid()
    )
  );

create policy "job_skills_delete_employer"
  on public.job_skills for delete
  using (
    exists (
      select 1 from public.jobs j
      where j.id = job_id
        and j.employer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- job_contacts: owner reads/writes; workers may read (to apply)
-- ---------------------------------------------------------------------------
create policy "job_contacts_select_viewable"
  on public.job_contacts for select
  using (public.employer_owns_job(job_id) or public.can_view_job_contact(job_id));

create policy "job_contacts_insert_employer"
  on public.job_contacts for insert
  with check (public.employer_owns_job(job_id) and public.is_employer());

create policy "job_contacts_update_employer"
  on public.job_contacts for update
  using (public.employer_owns_job(job_id))
  with check (public.employer_owns_job(job_id));

-- ---------------------------------------------------------------------------
-- applications: applicant + employer of the job; new applications only onto
-- open jobs. No DELETE policy (withdraw = status change).
-- ---------------------------------------------------------------------------
create policy "applications_select_parties"
  on public.applications for select
  using (worker_id = auth.uid() or public.employer_owns_job(job_id));

create policy "applications_insert_open_job"
  on public.applications for insert
  with check (
    worker_id = auth.uid()
    and public.is_worker()
    and exists (
      select 1 from public.jobs j
      where j.id = job_id
        and j.status = 'open'
    )
  );

create policy "applications_update_parties"
  on public.applications for update
  using (worker_id = auth.uid() or public.employer_owns_job(job_id))
  with check (worker_id = auth.uid() or public.employer_owns_job(job_id));

-- ---------------------------------------------------------------------------
-- saved_jobs: private to the worker
-- ---------------------------------------------------------------------------
create policy "saved_jobs_select_own"
  on public.saved_jobs for select
  using (worker_id = auth.uid());

create policy "saved_jobs_insert_own"
  on public.saved_jobs for insert
  with check (worker_id = auth.uid());

create policy "saved_jobs_delete_own"
  on public.saved_jobs for delete
  using (worker_id = auth.uid());

-- ---------------------------------------------------------------------------
-- saved_workers: private to the employer
-- ---------------------------------------------------------------------------
create policy "saved_workers_select_own"
  on public.saved_workers for select
  using (employer_id = auth.uid());

create policy "saved_workers_insert_own"
  on public.saved_workers for insert
  with check (employer_id = auth.uid());

create policy "saved_workers_delete_own"
  on public.saved_workers for delete
  using (employer_id = auth.uid());

-- ---------------------------------------------------------------------------
-- notifications: owner reads/updates/deletes; rows are inserted only by
-- security-definer triggers, so INSERT is revoked outright (no policy).
-- ---------------------------------------------------------------------------
create policy "notifications_select_own"
  on public.notifications for select
  using (profile_id = auth.uid());

create policy "notifications_update_own"
  on public.notifications for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

create policy "notifications_delete_own"
  on public.notifications for delete
  using (profile_id = auth.uid());

revoke insert on public.notifications from anon, authenticated;

-- ---------------------------------------------------------------------------
-- reports: reporters file and read their own reports (no update/delete)
-- ---------------------------------------------------------------------------
create policy "reports_insert_own"
  on public.reports for insert
  with check (reporter_id = auth.uid());

create policy "reports_select_own"
  on public.reports for select
  using (reporter_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage: public buckets for avatars / company logos, uploads scoped to the
-- caller's own folder.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true),
       ('company-logos', 'company-logos', true)
on conflict (id) do nothing;

create policy "storage_public_read_avatars_and_logos"
  on storage.objects for select
  using (bucket_id in ('avatars', 'company-logos'));

create policy "storage_insert_own_folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('avatars', 'company-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_update_own_folder"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('avatars', 'company-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('avatars', 'company-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "storage_delete_own_folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('avatars', 'company-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Realtime: stream notifications to connected clients (idempotent)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
