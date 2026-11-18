/**
 * Compose layer: raw embed rows → mappers → pure ranking.
 *
 * `composeJobs` maps each row to its `Job` (card shape) and its
 * `JobForMatch` (matching input), runs the hard filters + scoring through
 * `rankJobs`, then joins the outcomes back onto the UI objects by id — so
 * callers get display-ready jobs in ranked order with their match attached.
 *
 * `composeWorkers` does the same on the hiring side; pass `job = null` for
 * job-less mode (score reflects the `skillIds` filter only — see matching.ts).
 *
 * Both are pure and synchronous. Skill colors for worker avatars come from
 * `skillColorById` (build it from the cached skills catalogue) and fall back
 * to the theme default when omitted.
 */

import type {
  ApplicationRowWithJob,
  ApplicationRowWithWorker,
  Job,
  JobRowWithEmbeds,
  SavedJob,
  SavedJobRowWithJob,
  SavedWorkerRowWithWorker,
  Worker,
  WorkerRowWithEmbeds,
} from '../lib/types';
import {
  mapApplicationWithJob,
  mapApplicationWithWorker,
  mapJobForMatch,
  mapJobRow,
  mapSavedJobRow,
  mapSavedWorkerRow,
  mapWorkerForMatch,
  mapWorkerRow,
} from './mappers';
import {
  EMPTY_WORKER,
  rankJobs,
  rankWorkers,
  type JobFilters,
  type JobForMatch,
  type MatchOutcome,
  type WorkerFilters,
  type WorkerForMatch,
} from './matching';

export type RankedJob = Job & { match: MatchOutcome };
export type RankedWorker = Worker & { match: MatchOutcome };

/** Rows → ranked, match-annotated jobs (see module docs). */
export function composeJobs(
  rows: JobRowWithEmbeds[],
  worker: WorkerForMatch | null,
  filters?: JobFilters
): RankedJob[] {
  const jobsById = new Map<string, Job>();
  const matchInputs: JobForMatch[] = [];
  for (const row of rows) {
    jobsById.set(row.id, mapJobRow(row));
    matchInputs.push(mapJobForMatch(row));
  }

  const ranked = rankJobs(matchInputs, worker ?? EMPTY_WORKER, filters);

  const out: RankedJob[] = [];
  for (const entry of ranked) {
    const job = jobsById.get(entry.id);
    if (job) out.push({ ...job, match: entry.match });
  }
  return out;
}

/** Rows → ranked, match-annotated workers (see module docs). */
export function composeWorkers(
  rows: WorkerRowWithEmbeds[],
  job: JobForMatch | null,
  filters?: WorkerFilters,
  skillColorById?: Record<string, string>
): RankedWorker[] {
  const workersById = new Map<string, Worker>();
  const matchInputs: WorkerForMatch[] = [];
  for (const row of rows) {
    workersById.set(row.profile_id, mapWorkerRow(row, skillColorById));
    matchInputs.push(mapWorkerForMatch(row));
  }

  const ranked = rankWorkers(matchInputs, job, filters);

  const out: RankedWorker[] = [];
  for (const entry of ranked) {
    const worker = workersById.get(entry.profileId);
    if (worker) out.push({ ...worker, match: entry.match });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Non-ranked composition (saved lists, application screens)           */
/* ------------------------------------------------------------------ */

/** Saved-jobs rows → UI list (drops entries whose job is RLS-hidden). */
export function composeSavedJobs(rows: SavedJobRowWithJob[]): SavedJob[] {
  const out: SavedJob[] = [];
  for (const row of rows) {
    const saved = mapSavedJobRow(row);
    if (saved) out.push(saved);
  }
  return out;
}

/** Saved-workers rows → UI list (drops hidden workers). */
export function composeSavedWorkers(
  rows: SavedWorkerRowWithWorker[],
  skillColorById?: Record<string, string>
): Worker[] {
  const out: Worker[] = [];
  for (const row of rows) {
    const saved = mapSavedWorkerRow(row, skillColorById);
    if (saved) out.push(saved.worker);
  }
  return out;
}

/** `myList()` rows → applications with their embedded job. */
export function composeMyApplications(rows: ApplicationRowWithJob[]) {
  return rows.map(mapApplicationWithJob);
}

/** `listForJob()` rows → applications with their embedded applicant. */
export function composeJobApplications(rows: ApplicationRowWithWorker[]) {
  return rows.map(mapApplicationWithWorker);
}
