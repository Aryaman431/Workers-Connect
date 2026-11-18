/**
 * Shared domain (camelCase) and DB row (snake_case) types for the Supabase
 * data layer.
 *
 * Three families live here:
 *
 * 1. UI shapes consumed by existing components. `Opportunity` and `Worker`
 *    structurally extend the mock types from `src/data/mockData.ts` (mock
 *    values remain assignable to them) with one deliberate difference:
 *    `distanceKm` is OPTIONAL — Supabase data has no geolocation, so cards
 *    render without a distance when it is absent. `location` is widened from
 *    the mock's `'Deoghar'` literal to `string` for the same reason.
 * 2. Plain domain models (`Profile`, `Job`, `Application`, ...) returned by
 *    services/hooks.
 * 3. snake_case DB row types matching the migrations, plus the PostgREST
 *    embed shapes (`*RowWithEmbeds`) the services select.
 */

import type {
  IconLib,
  Opportunity as MockOpportunity,
  Skill,
  Worker as MockWorker,
} from '../data/mockData';
import type { MatchReason } from '../services/matching';

/* Re-export what still lives in mockData (mockData itself is untouched). */
export type { IconLib, Skill };

/* ------------------------------------------------------------------ */
/* Enumerations                                                        */
/* ------------------------------------------------------------------ */

export type Role = 'worker' | 'employer';
export type Language = 'en' | 'hi' | 'kn';
export type AvailabilityWindow = 'today' | 'week';
export type SalaryPeriod = 'month' | 'day';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'daily';
export type JobStatus = 'open' | 'closed';
export type ApplicationStatus = 'pending' | 'shortlisted' | 'rejected' | 'accepted' | 'withdrawn';
export type NotificationType =
  | 'application_received'
  | 'application_status'
  | 'job_closed'
  | 'job_updated';
export type NotificationEntityType = 'application' | 'job';

/* ------------------------------------------------------------------ */
/* UI shapes for existing components                                   */
/* ------------------------------------------------------------------ */

/**
 * Card shape rendered by `OpportunityCard`. Same as the mock `Opportunity`
 * minus a required `distanceKm` (now optional — Supabase rows carry no
 * distance) . Mock opportunities are assignable to this type.
 */
export type Opportunity = Omit<MockOpportunity, 'distanceKm'> & {
  distanceKm?: number;
};

/**
 * Shape rendered by `WorkerCard` / `EmployerWorkerCard`. Same as the mock
 * `Worker` except `location` is a plain `string` (mock literal `'Deoghar'`
 * widened) and `distanceKm` is optional.
 */
export type Worker = Omit<MockWorker, 'distanceKm' | 'location'> & {
  distanceKm?: number;
  location: string;
};

/* ------------------------------------------------------------------ */
/* Domain models                                                       */
/* ------------------------------------------------------------------ */

/** Full job model — an Opportunity-compatible card shape plus DB extras. */
export type Job = Opportunity & {
  employerId: string;
  /** Raw job title (same text the card shows as `role`). */
  title: string;
  status: JobStatus;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type JobContact = {
  name: string;
  title: string | null;
  phone: string;
};

export type Profile = {
  id: string;
  role: Role | null;
  fullName: string;
  avatarUrl: string | null;
  location: string;
  language: Language;
  createdAt: string;
  updatedAt: string;
};

export type WorkerProfile = {
  profileId: string;
  yearsExperience: number;
  isAvailable: boolean;
  availabilityWindow: AvailabilityWindow;
  preferredShift: string | null;
  bio: string | null;
  phone: string;
  /** From the `worker_skills` embed — needed to match against jobs. */
  skillIds: string[];
};

export type EmployerProfile = {
  profileId: string;
  companyName: string;
  companyDescription: string | null;
  logoUrl: string | null;
  website: string | null;
};

/** Signed-in user's profile with its role-specific detail (if any). */
export type MyProfile = Profile & {
  worker: WorkerProfile | null;
  employer: EmployerProfile | null;
};

export type Application = {
  id: string;
  jobId: string;
  workerId: string;
  status: ApplicationStatus;
  coverNote: string | null;
  matchScore: number | null;
  matchReasons: MatchReason[] | null;
  createdAt: string;
  updatedAt: string;
  /** Present on `myList()` (embeds the job). */
  job?: Job | null;
  /** Present on `listForJob()` (embeds the applicant's worker profile). */
  worker?: ApplicationWorker | null;
};

/** Applicant summary embedded on applications listed for a job. */
export type ApplicationWorker = {
  fullName: string;
  location: string;
  avatarUrl: string | null;
  yearsExperience: number;
  isAvailable: boolean;
  skillIds: string[];
};

export type SavedJob = {
  jobId: string;
  createdAt: string;
  job: Job;
};

export type SavedWorker = {
  employerId: string;
  workerId: string;
  createdAt: string;
  worker: Worker;
};

export type NotificationItem = {
  id: string;
  type: NotificationType;
  entityType: NotificationEntityType;
  entityId: string;
  params: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
  /** Derived client-side from `readAt`. */
  unread: boolean;
};

export type ReportInput = {
  targetType: string;
  targetId: string;
  reason: string;
  details?: string;
};

/* ------------------------------------------------------------------ */
/* DB row types (snake_case — one per table in the migrations)         */
/* ------------------------------------------------------------------ */

export type ProfileRow = {
  id: string;
  role: Role | null;
  full_name: string | null;
  avatar_url: string | null;
  location: string | null;
  language: Language | null;
  created_at: string;
  updated_at: string;
};

export type WorkerRow = {
  profile_id: string;
  years_experience: number;
  is_available: boolean;
  availability_window: AvailabilityWindow;
  preferred_shift: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkerContactRow = {
  profile_id: string;
  phone: string | null;
};

export type EmployerRow = {
  profile_id: string;
  company_name: string;
  company_description: string | null;
  logo_url: string | null;
  website: string | null;
  created_at: string;
  updated_at: string;
};

export type SkillRow = {
  id: string;
  label: string;
  icon_lib: IconLib;
  icon_name: string;
  color: string;
  sort_order: number;
};

export type WorkerSkillRow = {
  worker_id: string;
  skill_id: string;
  created_at?: string;
};

export type JobRow = {
  id: string;
  employer_id: string;
  title: string;
  description: string;
  location: string;
  salary_min: number;
  salary_max: number;
  salary_period: SalaryPeriod;
  employment_type: EmploymentType;
  min_experience_years: number;
  vacancies: number;
  working_hours: number | null;
  shift_name: string | null;
  responsibilities: string[] | null;
  status: JobStatus;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type JobSkillRow = {
  job_id: string;
  skill_id: string;
  created_at?: string;
};

export type JobContactRow = {
  job_id: string;
  contact_name: string;
  contact_title: string | null;
  contact_phone: string;
};

export type ApplicationRow = {
  id: string;
  job_id: string;
  worker_id: string;
  status: ApplicationStatus;
  cover_note: string | null;
  match_score: number | null;
  match_reasons: MatchReason[] | null;
  created_at: string;
  updated_at: string;
};

export type SavedJobRow = {
  worker_id: string;
  job_id: string;
  created_at: string;
};

export type SavedWorkerRow = {
  employer_id: string;
  worker_id: string;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  profile_id: string;
  type: NotificationType;
  entity_type: NotificationEntityType;
  entity_id: string;
  params: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

export type ReportRow = {
  id: string;
  reporter_id: string;
  target_type: string;
  target_id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
};

/* ------------------------------------------------------------------ */
/* PostgREST embed shapes (what the service `select()` strings return) */
/* ------------------------------------------------------------------ */

/**
 * To-one embeds (PostgREST returns an object) are typed as `T | null`;
 * to-many embeds (arrays) as `T[]`. `| T[]` is added defensively on to-one
 * embeds because a relationship that PostgREST cannot prove to-one comes
 * back as an array — mappers normalise either shape.
 */

/** `select=*, employers:employer_id(company_name), job_skills(skill_id), job_contacts(...)` */
export type JobRowWithEmbeds = JobRow & {
  employers?: { company_name: string } | { company_name: string }[] | null;
  job_skills?: { skill_id: string }[] | null;
  job_contacts?: JobContactRow | JobContactRow[] | null;
};

/** `select=*, profiles(full_name, avatar_url, location), worker_skills(skill_id), worker_contacts(phone)` */
export type WorkerRowWithEmbeds = WorkerRow & {
  profiles?:
    | { full_name: string | null; avatar_url: string | null; location: string | null }
    | { full_name: string | null; avatar_url: string | null; location: string | null }[]
    | null;
  worker_skills?: { skill_id: string }[] | null;
  worker_contacts?: { phone: string | null } | { phone: string | null }[] | null;
};

/**
 * `select=*, workers(*, worker_contacts(*), worker_skills(skill_id)),
 * employers(*)` (from profiles). The `worker_skills` embed feeds
 * `WorkerProfile.skillIds` so matching can score skills client-side.
 */
export type ProfileRowWithEmbeds = ProfileRow & {
  workers?:
    | (WorkerRow & {
        worker_contacts?: { phone: string | null } | { phone: string | null }[] | null;
        worker_skills?: { skill_id: string }[] | null;
      })
    | null;
  employers?: EmployerRow | EmployerRow[] | null;
};

/** `select=*, jobs:job_id(*, employers:employer_id(company_name), job_skills(skill_id))` */
export type ApplicationRowWithJob = ApplicationRow & {
  jobs?: JobRowWithEmbeds | JobRowWithEmbeds[] | null;
};

/**
 * `select=*, worker:worker_id(profiles(full_name, location, avatar_url),
 * years_experience, is_available, worker_skills(skill_id))`
 */
export type ApplicationRowWithWorker = ApplicationRow & {
  worker?:
    | {
        profile_id?: unknown;
        profiles?:
          | { full_name: string | null; avatar_url: string | null; location: string | null }
          | { full_name: string | null; avatar_url: string | null; location: string | null }[]
          | null;
        years_experience: number;
        is_available: boolean;
        worker_skills?: { skill_id: string }[] | null;
      }
    | null;
};

/** `select=*, job:job_id(*, employers:employer_id(company_name), job_skills(skill_id), job_contacts(...))` */
export type SavedJobRowWithJob = SavedJobRow & {
  job?: JobRowWithEmbeds | JobRowWithEmbeds[] | null;
};

/** `select=*, worker:worker_id(profiles(...), worker_skills(skill_id), worker_contacts(phone))` */
export type SavedWorkerRowWithWorker = SavedWorkerRow & {
  worker?: WorkerRowWithEmbeds | null;
};
