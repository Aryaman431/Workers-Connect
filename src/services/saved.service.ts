/**
 * Saved jobs (worker side) and saved workers (employer side).
 *
 * Toggles do an exists-check first (select → delete or upsert) so the call
 * returns the new saved state without throwing duplicate key errors. Embeds use
 * explicit FK targets so PostgREST resolves `profiles` unambiguously.
 */

import { toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import type { SavedJobRowWithJob, SavedWorkerRowWithWorker } from '../lib/types';
import { requireUserId } from './auth.service';

const SAVED_JOB_SELECT =
  '*, job:job_id(*, employers:employer_id(company_name), job_skills(skill_id), job_contacts(contact_name,contact_title,contact_phone))';

const SAVED_WORKER_SELECT =
  '*, worker:worker_id(*, profiles!workers_profile_id_fkey(full_name, avatar_url, location), worker_skills(skill_id), worker_contacts(phone))';

/** True when the signed-in worker already saved this job. */
export async function isJobSaved(jobId: string): Promise<boolean> {
  try {
    const workerId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('saved_jobs')
      .select('job_id')
      .eq('worker_id', workerId)
      .eq('job_id', jobId)
      .maybeSingle();
    if (error) throw toAppError(error);
    return data != null;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Saves the job if unsaved, unsaves if saved. Returns the new state. */
export async function toggleSavedJob(jobId: string): Promise<boolean> {
  try {
    const workerId = await requireUserId();
    const sb = getSupabase();

    const { data: existing, error: checkError } = await sb
      .from('saved_jobs')
      .select('job_id')
      .eq('worker_id', workerId)
      .eq('job_id', jobId)
      .maybeSingle();
    if (checkError) throw toAppError(checkError);

    if (existing) {
      const { error } = await sb
        .from('saved_jobs')
        .delete()
        .eq('worker_id', workerId)
        .eq('job_id', jobId);
      if (error) throw toAppError(error);
      return false;
    }

    const { error } = await sb
      .from('saved_jobs')
      .upsert(
        { worker_id: workerId, job_id: jobId },
        { onConflict: 'worker_id,job_id', ignoreDuplicates: true }
      );
    if (error) throw toAppError(error);
    return true;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Saved jobs for the signed-in worker, newest first, with full job embeds. */
export async function listSavedJobs(): Promise<SavedJobRowWithJob[]> {
  try {
    const workerId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('saved_jobs')
      .select(SAVED_JOB_SELECT)
      .eq('worker_id', workerId)
      .order('created_at', { ascending: false });
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as SavedJobRowWithJob[];
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Saves/unsaves a worker for the signed-in employer. Returns the new state
 * (`true` = now saved).
 */
export async function toggleSavedWorker(workerId: string): Promise<boolean> {
  try {
    const employerId = await requireUserId();
    const sb = getSupabase();

    const { data: existing, error: checkError } = await sb
      .from('saved_workers')
      .select('worker_id')
      .eq('employer_id', employerId)
      .eq('worker_id', workerId)
      .maybeSingle();
    if (checkError) throw toAppError(checkError);

    if (existing) {
      const { error } = await sb
        .from('saved_workers')
        .delete()
        .eq('employer_id', employerId)
        .eq('worker_id', workerId);
      if (error) throw toAppError(error);
      return false;
    }

    const { error } = await sb
      .from('saved_workers')
      .upsert(
        { employer_id: employerId, worker_id: workerId },
        { onConflict: 'employer_id,worker_id', ignoreDuplicates: true }
      );
    if (error) throw toAppError(error);
    return true;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Workers the signed-in employer saved, newest first, with worker embeds. */
export async function listSavedWorkers(): Promise<SavedWorkerRowWithWorker[]> {
  try {
    const employerId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('saved_workers')
      .select(SAVED_WORKER_SELECT)
      .eq('employer_id', employerId)
      .order('created_at', { ascending: false });
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as SavedWorkerRowWithWorker[];
  } catch (error) {
    throw toAppError(error);
  }
}