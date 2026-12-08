/**
 * Job applications: apply, list mine, list applicants for a job, change
 * status, withdraw.
 *
 * Embeds used:
 * - `myList`: `*, jobs:job_id(*, employers:employer_id(company_name),
 *   job_skills(skill_id))` — M2O via the `job_id` FK column target.
 * - `listForJob`: `*, worker:worker_id(profiles(full_name, avatar_url,
 *   location), years_experience, is_available, worker_skills(skill_id))` —
 *   two-level nesting: applications → workers (via the `worker_id` FK column)
 *   → profiles (via `workers.profile_id`, referenced by table name so the
 *   result key is predictably `profiles`).
 *
 * The match snapshot (`match_score` / `match_reasons`) is written at apply
 * time from the pure `matching` engine — no server-side scoring.
 */

import { AppError, toAppError } from '../lib/errors';
import { parseOrThrow, applicationSchema } from '../lib/validation';
import { getSupabase } from '../lib/supabase';
import type { ApplicationRowWithJob, ApplicationRowWithWorker, ApplicationStatus } from '../lib/types';
import type { MatchOutcome } from './matching';
import { requireUserId } from './auth.service';

const MY_APPLICATION_SELECT =
  '*, jobs:job_id(*, employers:employer_id(company_name), job_skills(skill_id))';

const FOR_JOB_SELECT =
  '*, worker:worker_id(profiles(full_name, avatar_url, location), years_experience, is_available, worker_skills(skill_id))';

/** Applies the signed-in worker to a job, snapshotting the match outcome. */
export async function apply(jobId: string, note: string | undefined, match: MatchOutcome): Promise<string> {
  const parsed = parseOrThrow(applicationSchema, { coverNote: note });
  try {
    const workerId = await requireUserId();
    const sb = getSupabase();

    const { data: activeExisting, error: checkError } = await sb
      .from('applications')
      .select('id')
      .eq('job_id', jobId)
      .eq('worker_id', workerId)
      .neq('status', 'withdrawn')
      .maybeSingle();
    if (checkError) throw toAppError(checkError);
    if (activeExisting) {
      throw new AppError('conflict', 'You have already applied to this job.');
    }

    const { data, error } = await sb
      .from('applications')
      .insert({
        job_id: jobId,
        worker_id: workerId,
        cover_note: parsed.coverNote ?? null,
        match_score: match.score,
        match_reasons: match.reasons,
      })
      .select('id')
      .single();
    if (error) throw toAppError(error);
    return (data as { id: string }).id;
  } catch (error) {
    throw toAppError(error);
  }
}

/** The signed-in worker's applications (newest first) with job embeds. */
export async function myList(): Promise<ApplicationRowWithJob[]> {
  try {
    const workerId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('applications')
      .select(MY_APPLICATION_SELECT)
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false });
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as ApplicationRowWithJob[];
  } catch (error) {
    throw toAppError(error);
  }
}

/** Active applicants for a job (newest first, excluding withdrawn rows). */
export async function listForJob(jobId: string): Promise<ApplicationRowWithWorker[]> {
  try {
    const { data, error } = await getSupabase()
      .from('applications')
      .select(FOR_JOB_SELECT)
      .eq('job_id', jobId)
      .neq('status', 'withdrawn')
      .order('created_at', { ascending: false });
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as ApplicationRowWithWorker[];
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Moves an application to a new status. RLS restricts the update to rows the
 * caller is allowed to touch (employer owns the job / worker owns the row).
 */
export async function setStatus(id: string, status: ApplicationStatus): Promise<void> {
  try {
    const { error } = await getSupabase()
      .from('applications')
      .update({ status })
      .eq('id', id);
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}

/** The worker retracts their own application. */
export async function withdraw(id: string): Promise<void> {
  await setStatus(id, 'withdrawn');
}