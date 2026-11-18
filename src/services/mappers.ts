/**
 * Row → UI mappers.
 *
 * Each mapper takes a snake_case DB row (as returned by the PostgREST
 * selects documented in the services) and produces the camelCase shapes the
 * existing components consume (`OpportunityCard`, `WorkerCard`,
 * `EmployerWorkerCard`, `SkillCard`) or the domain models from `lib/types`.
 *
 * `distanceKm` is never produced — Supabase rows carry no geolocation, so it
 * stays `undefined` and the (optionally patched) cards render without it.
 */

import { EMPLOYMENT_TYPE_LABELS } from '../lib/constants';
import { timeAgo } from '../lib/format';
import { colors } from '../theme';
import type {
  Application,
  ApplicationRow,
  ApplicationRowWithJob,
  ApplicationRowWithWorker,
  ApplicationWorker,
  Job,
  JobRow,
  JobRowWithEmbeds,
  Language,
  MyProfile,
  NotificationItem,
  NotificationRow,
  ProfileRowWithEmbeds,
  SavedJob,
  SavedJobRowWithJob,
  SavedWorker,
  SavedWorkerRowWithWorker,
  Skill,
  SkillRow,
  Worker,
  WorkerProfile,
  WorkerRowWithEmbeds,
} from '../lib/types';
import type { JobForMatch, WorkerForMatch } from './matching';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** PostgREST returns to-one embeds as objects; defend against arrays/null. */
function first<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function asList<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/* ------------------------------------------------------------------ */
/* Skills                                                              */
/* ------------------------------------------------------------------ */

export function mapSkillRow(row: SkillRow): Skill {
  return {
    id: row.id,
    label: row.label,
    icon: { lib: row.icon_lib, name: row.icon_name },
    color: row.color,
  };
}

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

/** `'1+ year'` / `'2+ years'`; 0 → `'No experience needed'`. */
function experienceLabel(minYears: number): string {
  if (minYears <= 0) return 'No experience needed';
  return `${minYears}+ ${minYears === 1 ? 'year' : 'years'}`;
}

/**
 * Full job row (+ optional `employers`, `job_skills`, `job_contacts` embeds)
 * → `Job` (an Opportunity-compatible card shape plus status/timestamps).
 */
export function mapJobRow(row: JobRowWithEmbeds): Job {
  const skillIds = asList(row.job_skills).map((entry) => entry.skill_id);
  const contact = first(row.job_contacts);
  const employer = first(row.employers);
  const workingHours = row.working_hours;
  const shiftName = row.shift_name;

  return {
    id: row.id,
    employerId: row.employer_id,
    factory: employer?.company_name ?? '',
    role: row.title,
    title: row.title,
    description: row.description,
    skillId: skillIds[0] ?? '',
    hiring: row.status === 'open',
    location: row.location,
    skillIds,
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    salaryPeriod: row.salary_period,
    employmentType: EMPLOYMENT_TYPE_LABELS[row.employment_type] ?? row.employment_type,
    experience: experienceLabel(row.min_experience_years),
    workingHours: workingHours != null ? `${workingHours} hours a day` : '',
    // The schema has no clock-time range — surface the shift name in both
    // display slots until screens decide otherwise.
    shift: shiftName ?? '',
    shiftName: shiftName ?? '',
    vacancies: row.vacancies,
    postedAgo: timeAgo(row.created_at),
    responsibilities: row.responsibilities ?? [],
    contact: {
      name: contact?.contact_name ?? '',
      // The UI's contact shape calls the designation `role` (mock shape).
      role: contact?.contact_title ?? '',
      phone: contact?.contact_phone ?? '',
    },
    status: row.status,
    closedAt: row.closed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Row → the pure matching input (`JobForMatch`); keeps the raw enum. */
export function mapJobForMatch(row: JobRow): JobForMatch {
  return {
    id: row.id,
    location: row.location,
    minExperienceYears: row.min_experience_years,
    skillIds: asList((row as JobRowWithEmbeds).job_skills).map((entry) => entry.skill_id),
    salaryMax: row.salary_max,
    salaryMin: row.salary_min,
    employmentType: row.employment_type,
    createdAt: row.created_at,
    status: row.status,
    title: row.title,
    description: row.description,
  };
}

/* ------------------------------------------------------------------ */
/* Workers                                                             */
/* ------------------------------------------------------------------ */

/**
 * Worker row (+ optional `profiles`, `worker_skills`, `worker_contacts`
 * embeds) → `Worker` for `WorkerCard` / `EmployerWorkerCard`.
 *
 * @param skillColorById colors by skill id (from the skills catalogue) used
 *        to derive `avatarColor` from the worker's first skill; falls back to
 *        the theme default when absent or unresolved.
 */
export function mapWorkerRow(row: WorkerRowWithEmbeds, skillColorById?: Record<string, string>): Worker {
  const profile = first(row.profiles);
  const skillIds = asList(row.worker_skills).map((entry) => entry.skill_id);
  const phone = first(row.worker_contacts)?.phone ?? '';
  const firstSkillColor = skillIds.length > 0 ? skillColorById?.[skillIds[0]] : undefined;

  return {
    id: row.profile_id,
    name: profile?.full_name ?? '',
    skills: skillIds,
    yearsExperience: row.years_experience,
    // distanceKm intentionally omitted — no geolocation in Supabase data.
    location: profile?.location ?? '',
    available: row.is_available,
    avatarColor: firstSkillColor ?? colors.primary,
    preferredWork: row.preferred_shift ?? '',
    phone,
    profileComplete: Boolean(phone) && skillIds.length > 0 && row.years_experience > 0,
    availableToday: row.availability_window === 'today' ? 'Today' : 'Next week',
  };
}

/** Row → the pure matching input (`WorkerForMatch`). */
export function mapWorkerForMatch(row: WorkerRowWithEmbeds): WorkerForMatch {
  const profile = first(row.profiles);
  return {
    profileId: row.profile_id,
    location: profile?.location ?? '',
    yearsExperience: row.years_experience,
    skillIds: asList(row.worker_skills).map((entry) => entry.skill_id),
    isAvailable: row.is_available,
    availabilityWindow: row.availability_window,
    name: profile?.full_name ?? undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Profiles                                                            */
/* ------------------------------------------------------------------ */

function mapWorkerProfile(
  worker: NonNullable<ProfileRowWithEmbeds['workers']>
): WorkerProfile {
  const contact = first(worker.worker_contacts);
  return {
    profileId: worker.profile_id,
    yearsExperience: worker.years_experience,
    isAvailable: worker.is_available,
    availabilityWindow: worker.availability_window,
    preferredShift: worker.preferred_shift,
    bio: worker.bio,
    phone: contact?.phone ?? '',
    skillIds: asList(worker.worker_skills).map((entry) => entry.skill_id),
  };
}

/** `profiles` row with `workers(*, worker_contacts(*))` / `employers(*)`. */
export function mapMyProfile(row: ProfileRowWithEmbeds): MyProfile {
  const worker = row.workers ?? null;
  const employer = first(row.employers);
  return {
    id: row.id,
    role: row.role,
    fullName: row.full_name ?? '',
    avatarUrl: row.avatar_url,
    location: row.location ?? '',
    language: (row.language ?? 'en') as Language,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    worker: worker ? mapWorkerProfile(worker) : null,
    employer: employer
      ? {
          profileId: employer.profile_id,
          companyName: employer.company_name,
          companyDescription: employer.company_description,
          logoUrl: employer.logo_url,
          website: employer.website,
        }
      : null,
  };
}

/* ------------------------------------------------------------------ */
/* Applications                                                        */
/* ------------------------------------------------------------------ */

export function mapApplicationRow(row: ApplicationRow): Application {
  return {
    id: row.id,
    jobId: row.job_id,
    workerId: row.worker_id,
    status: row.status,
    coverNote: row.cover_note,
    matchScore: row.match_score,
    matchReasons: row.match_reasons ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** `myList()` row (embeds the job under `jobs`) → `Application` + `job`. */
export function mapApplicationWithJob(row: ApplicationRowWithJob): Application {
  const job = first(row.jobs);
  return { ...mapApplicationRow(row), job: job ? mapJobRow(job) : null };
}

/** `listForJob()` row (embeds the applicant under `worker`) → + `worker`. */
export function mapApplicationWithWorker(row: ApplicationRowWithWorker): Application {
  const workerRow = row.worker;
  const profile = workerRow ? first(workerRow.profiles) : null;
  const worker: ApplicationWorker | null = workerRow
    ? {
        fullName: profile?.full_name ?? '',
        location: profile?.location ?? '',
        avatarUrl: profile?.avatar_url ?? null,
        yearsExperience: workerRow.years_experience,
        isAvailable: workerRow.is_available,
        skillIds: asList(workerRow.worker_skills).map((entry) => entry.skill_id),
      }
    : null;
  return { ...mapApplicationRow(row), worker };
}

/* ------------------------------------------------------------------ */
/* Saved lists                                                         */
/* ------------------------------------------------------------------ */

/** `listSavedJobs()` row → `SavedJob`, or `null` when the job is hidden. */
export function mapSavedJobRow(row: SavedJobRowWithJob): SavedJob | null {
  const job = first(row.job);
  if (!job) return null;
  return { jobId: row.job_id, createdAt: row.created_at, job: mapJobRow(job) };
}

/** `listSavedWorkers()` row → `SavedWorker`, or `null` when hidden. */
export function mapSavedWorkerRow(
  row: SavedWorkerRowWithWorker,
  skillColorById?: Record<string, string>
): SavedWorker | null {
  const workerRow = row.worker;
  if (!workerRow) return null;
  return {
    employerId: row.employer_id,
    workerId: row.worker_id,
    createdAt: row.created_at,
    worker: mapWorkerRow(workerRow, skillColorById),
  };
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export function mapNotificationRow(row: NotificationRow): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    entityType: row.entity_type,
    entityId: row.entity_id,
    params: row.params,
    readAt: row.read_at,
    createdAt: row.created_at,
    unread: row.read_at == null,
  };
}
