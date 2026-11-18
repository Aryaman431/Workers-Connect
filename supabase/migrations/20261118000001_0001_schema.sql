-- =============================================================================
-- Worker Connect — 0001: core schema
-- Text + CHECK constraints only (no enum types).
-- Mutable tables carry created_at/updated_at timestamptz not null default now()
-- (per-column lists below; join tables and notifications carry only the
-- timestamps called for by their column lists).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- set_updated_at(): shared BEFORE UPDATE trigger function
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: identity + role (role is nullable until the user picks one)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text check (role in ('worker', 'employer')),
  full_name   text not null check (char_length(full_name) between 2 and 80),
  avatar_url  text,
  location    text check (location is null or char_length(location) <= 120),
  language    text not null default 'en' check (language in ('en', 'hi', 'kn')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- workers: worker-specific profile data
-- ---------------------------------------------------------------------------
create table if not exists public.workers (
  profile_id           uuid primary key references public.profiles (id) on delete cascade,
  years_experience     smallint not null default 0 check (years_experience between 0 and 50),
  is_available         boolean not null default true,
  availability_window  text not null default 'today' check (availability_window in ('today', 'week')),
  preferred_shift      text check (preferred_shift is null or char_length(preferred_shift) <= 40),
  bio                  text check (bio is null or char_length(bio) <= 500),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- worker_contacts: phone number shown to interested employers
-- ---------------------------------------------------------------------------
create table if not exists public.worker_contacts (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  phone       text not null check (phone ~ '^\+?[0-9][0-9 -]{6,17}$'),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- employers: employer-specific profile data
-- ---------------------------------------------------------------------------
create table if not exists public.employers (
  profile_id            uuid primary key references public.profiles (id) on delete cascade,
  company_name          text not null check (char_length(company_name) between 2 and 100),
  company_description   text check (company_description is null or char_length(company_description) <= 1000),
  logo_url              text,
  website               text check (website is null or char_length(website) <= 200),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- skills: fixed catalogue (see 0005_seed.sql), no timestamps
-- ---------------------------------------------------------------------------
create table if not exists public.skills (
  id          text primary key check (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  label       text not null unique check (char_length(label) <= 40),
  icon_lib    text check (icon_lib is null or icon_lib in ('Ionicons', 'MaterialCommunityIcons')),
  icon_name   text check (icon_name is null or char_length(icon_name) <= 50),
  color       text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order  smallint not null default 0
);

-- ---------------------------------------------------------------------------
-- worker_skills: skills a worker has
-- ---------------------------------------------------------------------------
create table if not exists public.worker_skills (
  worker_id   uuid not null references public.workers (profile_id) on delete cascade,
  skill_id    text not null references public.skills (id) on delete restrict,
  created_at  timestamptz not null default now(),
  primary key (worker_id, skill_id)
);

create index if not exists worker_skills_skill_id_idx
  on public.worker_skills (skill_id);

-- ---------------------------------------------------------------------------
-- jobs: postings created by employers
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id                    uuid primary key default gen_random_uuid(),
  employer_id           uuid not null references public.employers (profile_id) on delete cascade,
  title                 text not null check (char_length(title) between 3 and 90),
  description           text not null check (char_length(description) between 20 and 4000),
  location              text not null check (char_length(location) between 2 and 120),
  salary_min            integer not null check (salary_min between 1 and 10000000),
  salary_max            integer,
  salary_period         text not null default 'month' check (salary_period in ('month', 'day')),
  employment_type       text not null default 'full_time'
                          check (employment_type in ('full_time', 'part_time', 'contract', 'daily')),
  min_experience_years  smallint not null default 0 check (min_experience_years between 0 and 50),
  vacancies             smallint not null default 1 check (vacancies between 1 and 1000),
  working_hours         text check (working_hours is null or char_length(working_hours) <= 60),
  shift_name            text check (shift_name is null or char_length(shift_name) <= 60),
  responsibilities      text[] not null default '{}',
  status                text not null default 'open' check (status in ('open', 'closed')),
  closed_at             timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint jobs_salary_range check (salary_max is null or salary_max >= salary_min)
);

create index if not exists jobs_status_created_at_idx
  on public.jobs (status, created_at desc);
create index if not exists jobs_employer_created_at_idx
  on public.jobs (employer_id, created_at desc);
create index if not exists jobs_location_lower_idx
  on public.jobs (lower(location));
create index if not exists jobs_salary_max_idx
  on public.jobs (salary_max);

-- ---------------------------------------------------------------------------
-- job_skills: skills required by a job
-- ---------------------------------------------------------------------------
create table if not exists public.job_skills (
  job_id    uuid not null references public.jobs (id) on delete cascade,
  skill_id  text not null references public.skills (id) on delete restrict,
  primary key (job_id, skill_id)
);

create index if not exists job_skills_skill_id_idx
  on public.job_skills (skill_id);

-- ---------------------------------------------------------------------------
-- job_contacts: hiring contact shown with a job
-- ---------------------------------------------------------------------------
create table if not exists public.job_contacts (
  job_id         uuid primary key references public.jobs (id) on delete cascade,
  contact_name   text not null check (char_length(contact_name) between 2 and 80),
  contact_title  text check (contact_title is null or char_length(contact_title) <= 80),
  contact_phone  text not null check (contact_phone ~ '^\+?[0-9][0-9 -]{6,17}$'),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- applications: worker -> job applications
-- ---------------------------------------------------------------------------
create table if not exists public.applications (
  id             uuid primary key default gen_random_uuid(),
  job_id         uuid not null references public.jobs (id) on delete cascade,
  worker_id      uuid not null references public.workers (profile_id) on delete cascade,
  status         text not null default 'pending'
                   check (status in ('pending', 'shortlisted', 'rejected', 'accepted', 'withdrawn')),
  cover_note     text check (cover_note is null or char_length(cover_note) <= 500),
  match_score    smallint check (match_score is null or match_score between 0 and 100),
  match_reasons  jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- At most one live application per (job, worker); withdrawn/rejected rows may
-- co-exist with a newer application.
create unique index if not exists uq_applications_active
  on public.applications (job_id, worker_id)
  where status in ('pending', 'shortlisted', 'accepted');

create index if not exists applications_job_status_updated_at_idx
  on public.applications (job_id, status, updated_at desc);
create index if not exists applications_worker_created_at_idx
  on public.applications (worker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- saved_jobs: worker bookmarks
-- ---------------------------------------------------------------------------
create table if not exists public.saved_jobs (
  worker_id   uuid not null references public.workers (profile_id) on delete cascade,
  job_id      uuid not null references public.jobs (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (worker_id, job_id)
);

create index if not exists saved_jobs_job_id_idx
  on public.saved_jobs (job_id);

-- ---------------------------------------------------------------------------
-- saved_workers: employer bookmarks
-- ---------------------------------------------------------------------------
create table if not exists public.saved_workers (
  employer_id  uuid not null references public.employers (profile_id) on delete cascade,
  worker_id    uuid not null references public.workers (profile_id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (employer_id, worker_id)
);

-- ---------------------------------------------------------------------------
-- notifications: in-app inbox (inserted only by security-definer triggers)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  type         text not null
                 check (type in ('application_received', 'application_status', 'job_closed', 'job_updated')),
  entity_type  text check (entity_type in ('application', 'job')),
  entity_id    uuid not null,
  params       jsonb not null default '{}',
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists notifications_profile_created_at_idx
  on public.notifications (profile_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications (profile_id)
  where read_at is null;

-- ---------------------------------------------------------------------------
-- reports: abuse/quality reports filed by users
-- (updated_at required by the BEFORE UPDATE trigger in this migration)
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid not null references public.profiles (id) on delete cascade,
  target_type  text check (target_type in ('job', 'worker', 'employer')),
  target_id    uuid,
  reason       text check (reason in ('spam', 'fraud', 'inappropriate')),
  details      text check (details is null or char_length(details) <= 1000),
  status       text not null default 'open'
                 check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

create index if not exists reports_target_idx
  on public.reports (target_type, target_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger workers_set_updated_at
  before update on public.workers
  for each row execute function public.set_updated_at();

create trigger employers_set_updated_at
  before update on public.employers
  for each row execute function public.set_updated_at();

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create trigger job_contacts_set_updated_at
  before update on public.job_contacts
  for each row execute function public.set_updated_at();

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();
