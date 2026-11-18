/**
 * Deterministic job ↔ worker matching.
 *
 * PURE module: no Supabase, no React, no I/O — safe to unit test and to
 * reason about in isolation. There is no AI/ML/scoring service anywhere:
 * the weights table below IS the algorithm.
 *
 * ## Weights (fixed, sum = 100)
 *
 * | reason       | weight | rule                                                        |
 * |--------------|--------|-------------------------------------------------------------|
 * | skills       | 40     | `round(40 × |intersection| / |job.skillIds|)`; a job with 0  |
 * |              |        | required skills awards the full 40 ('No skills required')    |
 * | experience   | 25     | `yearsExperience >= minExperienceYears ? 25 : 0` (equal passes) |
 * | location     | 20     | exact lower(trim) equality → 20; equal first comma-segment → 10; else 0 |
 * | availability | 15     | `isAvailable ? 15 : 0`                                       |
 *
 * - `reasons` ALWAYS contains all 4 entries in the fixed order
 *   skills → experience → location → availability, each with a human detail
 *   string. `ok` is `earned > 0` (the criterion contributed).
 * - Hard filters (see `JobFilters`/`WorkerFilters`) run BEFORE scoring and
 *   never alter the reasons; `minScore` runs after scoring.
 * - Ranking sorts by score desc, then `createdAt` desc (stable input order
 *   breaks remaining ties, so identical input always yields identical output).
 *
 * ## Filters
 *
 * - `JobFilters.skillIds` / `WorkerFilters.skillIds`: the job must require
 *   (resp. the worker must have) EVERY listed skill (AND semantics).
 * - `location`: case-insensitive substring match against the row's location.
 * - `minSalary`: keeps jobs whose `salaryMax >= minSalary`.
 * - `employmentType`: exact match on the raw DB enum (`'full_time'`, ...).
 * - `query`: case-insensitive substring over title/description/location
 *   (jobs) or name/location (workers) — the matched fields are optional on
 *   the `*ForMatch` inputs, so rows without them only search location.
 * - `excludeJobIds`: drops those job ids outright. `excludeApplied` is the
 *   semantic flag a caller sets when those ids are the user's applications;
 *   exclusion is driven by the id list and is skipped only when
 *   `excludeApplied === false`.
 * - `minScore`: applied to the computed score after matching.
 *
 * ## Job-less mode
 *
 * `rankWorkers(workers, null, filters)` scores on the `skillIds` FILTER only
 * (the job criteria don't exist): skills reason = filter hits (full 40 when
 * no skill filter is set), while experience/location/availability earn 0 with
 * neutral details. Hard filters still apply.
 */

export type MatchReasonCode = 'skills' | 'experience' | 'location' | 'availability';

export type MatchReason = {
  code: MatchReasonCode;
  ok: boolean;
  earned: number;
  weight: number;
  detail: string;
};

export type MatchOutcome = {
  score: number;
  reasons: MatchReason[];
  matchedSkillIds: string[];
  requiredSkillIds: string[];
};

export type JobForMatch = {
  id: string;
  location: string;
  minExperienceYears: number;
  skillIds: string[];
  salaryMax: number;
  salaryMin: number;
  employmentType: string;
  createdAt: string;
  status: 'open' | 'closed';
  /** Optional: powers the `query` hard filter when present. */
  title?: string;
  description?: string;
};

export type WorkerForMatch = {
  profileId: string;
  location: string;
  yearsExperience: number;
  skillIds: string[];
  isAvailable: boolean;
  availabilityWindow: 'today' | 'week';
  /** Optional: powers the `query` hard filter when present. */
  name?: string;
};

export type JobFilters = {
  skillIds?: string[];
  location?: string;
  minSalary?: number;
  employmentType?: string;
  query?: string;
  minScore?: number;
  /** See module docs: informational flag; ids come from `excludeJobIds`. */
  excludeApplied?: boolean;
  /** Job ids to drop (e.g. jobs the worker already applied to). */
  excludeJobIds?: string[];
};

export type WorkerFilters = {
  skillIds?: string[];
  location?: string;
  minExperience?: number;
  availableOnly?: boolean;
  query?: string;
  minScore?: number;
};

export const MATCH_WEIGHTS = {
  skills: 40,
  experience: 25,
  location: 20,
  availability: 15,
} as const;

/** Placeholder worker used when the signed-in profile isn't loaded yet. */
export const EMPTY_WORKER: WorkerForMatch = {
  profileId: '',
  location: '',
  yearsExperience: 0,
  skillIds: [],
  isAvailable: false,
  availabilityWindow: 'week',
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** First comma segment, trimmed — 'Deoghar, Jharkhand' → 'Deoghar'. */
function firstSegment(location: string): string {
  return location.split(',')[0].trim();
}

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function contains(haystack: string[] | undefined, needle: string): boolean {
  const target = norm(needle);
  return (haystack ?? []).some((entry) => norm(entry) === target);
}

function textMatch(haystack: (string | undefined)[], query: string): boolean {
  const needle = norm(query);
  if (!needle) return true;
  return haystack.some((entry) => entry != null && norm(entry).includes(needle));
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

/**
 * Scores `worker` against `job`. The four reasons are always returned in the
 * fixed order skills → experience → location → availability.
 */
export function matchJobForWorker(job: JobForMatch, worker: WorkerForMatch): MatchOutcome {
  const requiredSkillIds = job.skillIds ?? [];
  const workerSkills = new Set(worker.skillIds ?? []);
  const matchedSkillIds = requiredSkillIds.filter((id) => workerSkills.has(id));

  /* skills — 40 */
  let skillsEarned: number;
  let skillsDetail: string;
  if (requiredSkillIds.length === 0) {
    skillsEarned = MATCH_WEIGHTS.skills;
    skillsDetail = 'No skills required';
  } else {
    skillsEarned = Math.round(
      (MATCH_WEIGHTS.skills * matchedSkillIds.length) / requiredSkillIds.length
    );
    skillsDetail = `${matchedSkillIds.length} of ${requiredSkillIds.length} skills matched`;
  }

  /* experience — 25 */
  const experienceMet = worker.yearsExperience >= job.minExperienceYears;
  const experienceEarned = experienceMet ? MATCH_WEIGHTS.experience : 0;
  const experienceDetail = experienceMet
    ? `${worker.yearsExperience} yrs meets ${job.minExperienceYears}+ required`
    : `${worker.yearsExperience} yrs does not meet ${job.minExperienceYears}+ required`;

  /* location — 20 (exact) / 10 (same first segment) / 0 */
  const workerLocation = worker.location ?? '';
  const jobLocation = job.location ?? '';
  const workerNorm = norm(workerLocation);
  const jobNorm = norm(jobLocation);
  const workerSegment = firstSegment(workerLocation);
  const jobSegment = firstSegment(jobLocation);

  let locationEarned: number;
  let locationDetail: string;
  if (jobNorm !== '' && workerNorm === jobNorm) {
    locationEarned = MATCH_WEIGHTS.location;
    locationDetail = `Same city (${jobSegment})`;
  } else if (jobSegment !== '' && norm(workerSegment) === norm(jobSegment)) {
    locationEarned = 10;
    locationDetail = `Same district (${jobSegment})`;
  } else {
    locationEarned = 0;
    locationDetail = `Different area: you in ${workerSegment || 'unknown'}, job in ${jobSegment || 'unknown'}`;
  }

  /* availability — 15 */
  const availabilityEarned = worker.isAvailable ? MATCH_WEIGHTS.availability : 0;
  const availabilityDetail = worker.isAvailable ? 'Available now' : 'Not available';

  const reasons: MatchReason[] = [
    { code: 'skills', ok: skillsEarned > 0, earned: skillsEarned, weight: MATCH_WEIGHTS.skills, detail: skillsDetail },
    {
      code: 'experience',
      ok: experienceEarned > 0,
      earned: experienceEarned,
      weight: MATCH_WEIGHTS.experience,
      detail: experienceDetail,
    },
    { code: 'location', ok: locationEarned > 0, earned: locationEarned, weight: MATCH_WEIGHTS.location, detail: locationDetail },
    {
      code: 'availability',
      ok: availabilityEarned > 0,
      earned: availabilityEarned,
      weight: MATCH_WEIGHTS.availability,
      detail: availabilityDetail,
    },
  ];

  const score = reasons.reduce((sum, reason) => sum + reason.earned, 0);
  return { score, reasons, matchedSkillIds, requiredSkillIds };
}

/** Same engine with the arguments flipped (hiring side evaluating a worker). */
export function matchWorkerForJob(worker: WorkerForMatch, job: JobForMatch): MatchOutcome {
  return matchJobForWorker(job, worker);
}

/**
 * Job-less scoring used by worker search when no job context is selected:
 * only the `skillIds` FILTER contributes (filter hits × 40, full marks when
 * no filter is set); the job-dependent criteria return 0 with neutral details.
 */
function matchWorkerWithoutJob(worker: WorkerForMatch, filters: WorkerFilters): MatchOutcome {
  const filterSkills = filters.skillIds ?? [];
  const workerSkills = new Set(worker.skillIds ?? []);
  const matchedSkillIds = filterSkills.filter((id) => workerSkills.has(id));

  let skillsEarned: number;
  let skillsDetail: string;
  if (filterSkills.length === 0) {
    skillsEarned = MATCH_WEIGHTS.skills;
    skillsDetail = 'No skills required';
  } else {
    skillsEarned = Math.round((MATCH_WEIGHTS.skills * matchedSkillIds.length) / filterSkills.length);
    skillsDetail = `${matchedSkillIds.length} of ${filterSkills.length} skills matched`;
  }

  const reasons: MatchReason[] = [
    { code: 'skills', ok: skillsEarned > 0, earned: skillsEarned, weight: MATCH_WEIGHTS.skills, detail: skillsDetail },
    {
      code: 'experience',
      ok: false,
      earned: 0,
      weight: MATCH_WEIGHTS.experience,
      detail: 'No job selected — experience not evaluated',
    },
    {
      code: 'location',
      ok: false,
      earned: 0,
      weight: MATCH_WEIGHTS.location,
      detail: 'No job selected — location not evaluated',
    },
    {
      code: 'availability',
      ok: false,
      earned: 0,
      weight: MATCH_WEIGHTS.availability,
      detail: 'No job selected — availability not evaluated',
    },
  ];

  const score = reasons.reduce((sum, reason) => sum + reason.earned, 0);
  return { score, reasons, matchedSkillIds, requiredSkillIds: filterSkills };
}

/* ------------------------------------------------------------------ */
/* Hard filters (applied BEFORE scoring — never touch `reasons`)       */
/* ------------------------------------------------------------------ */

function jobPassesFilters(job: JobForMatch, filters: JobFilters): boolean {
  if (filters.skillIds?.length && !filters.skillIds.every((id) => contains(job.skillIds, id))) {
    return false;
  }
  if (filters.location?.trim() && !norm(job.location ?? '').includes(norm(filters.location))) {
    return false;
  }
  if (filters.minSalary != null && job.salaryMax < filters.minSalary) {
    return false;
  }
  if (filters.employmentType && job.employmentType !== filters.employmentType) {
    return false;
  }
  if (filters.query?.trim()) {
    const haystack = [job.title, job.description, job.location];
    if (!textMatch(haystack, filters.query)) return false;
  }
  if (filters.excludeApplied !== false && filters.excludeJobIds?.includes(job.id)) {
    return false;
  }
  return true;
}

function workerPassesFilters(worker: WorkerForMatch, filters: WorkerFilters): boolean {
  if (filters.skillIds?.length && !filters.skillIds.every((id) => contains(worker.skillIds, id))) {
    return false;
  }
  if (filters.location?.trim() && !norm(worker.location ?? '').includes(norm(filters.location))) {
    return false;
  }
  if (filters.minExperience != null && worker.yearsExperience < filters.minExperience) {
    return false;
  }
  if (filters.availableOnly && !worker.isAvailable) {
    return false;
  }
  if (filters.query?.trim()) {
    const haystack = [worker.name, worker.location];
    if (!textMatch(haystack, filters.query)) return false;
  }
  return true;
}

/** score desc, then createdAt desc (stable sort keeps ties deterministic). */
function byScoreThenNewest(
  a: { match: MatchOutcome; createdAt: string },
  b: { match: MatchOutcome; createdAt: string }
): number {
  if (b.match.score !== a.match.score) return b.match.score - a.match.score;
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

export function rankJobs(
  jobs: JobForMatch[],
  worker: WorkerForMatch,
  filters?: JobFilters
): (JobForMatch & { match: MatchOutcome })[] {
  const f = filters ?? {};
  const scored: (JobForMatch & { match: MatchOutcome })[] = [];
  for (const job of jobs) {
    if (!jobPassesFilters(job, f)) continue; // hard filters run before scoring
    const match = matchJobForWorker(job, worker);
    if (f.minScore != null && match.score < f.minScore) continue;
    scored.push({ ...job, match });
  }
  scored.sort(byScoreThenNewest);
  return scored;
}

/**
 * Ranks workers against `job`. Passing `null` runs job-less mode (see module
 * docs): scores reflect the `skillIds` filter only.
 */
export function rankWorkers(
  workers: WorkerForMatch[],
  job: JobForMatch | null,
  filters?: WorkerFilters
): (WorkerForMatch & { match: MatchOutcome })[] {
  const f = filters ?? {};
  const scored: (WorkerForMatch & { match: MatchOutcome })[] = [];
  for (const worker of workers) {
    if (!workerPassesFilters(worker, f)) continue; // hard filters run before scoring
    const match = job ? matchWorkerForJob(worker, job) : matchWorkerWithoutJob(worker, f);
    if (f.minScore != null && match.score < f.minScore) continue;
    scored.push({ ...worker, match });
  }
  // Workers have no createdAt in WorkerForMatch — score desc only; the stable
  // sort keeps equal-score ties in input order (deterministic).
  scored.sort((a, b) => b.match.score - a.match.score);
  return scored;
}
