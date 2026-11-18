/**
 * Own-jobs list for the employer Jobs tab.
 *
 * `jobs.service.listOpenJobs` only returns `status=open` rows for everyone;
 * this helper scopes the same embeds to the signed-in employer's own jobs
 * (RLS also enforces ownership on the server).
 */

import { toAppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import type { JobRowWithEmbeds } from '../../lib/types';
import { requireUserId } from '../../services/auth.service';

const MY_JOB_SELECT = '*, job_skills(skill_id), job_contacts(contact_name,contact_title,contact_phone)';

/** The signed-in employer's jobs, newest first (open and closed). */
export async function listMyJobs(): Promise<JobRowWithEmbeds[]> {
  try {
    const employerId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('jobs')
      .select(MY_JOB_SELECT)
      .eq('employer_id', employerId)
      .order('created_at', { ascending: false });
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as JobRowWithEmbeds[];
  } catch (error) {
    throw toAppError(error);
  }
}
