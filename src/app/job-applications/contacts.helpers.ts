import { toAppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

/**
 * Applicant contact phones for one job.
 *
 * Single two-hop embed (applications → workers → worker_contacts); RLS only
 * returns the contact rows the employer is allowed to see (i.e. workers who
 * applied to their job), so missing entries simply hide the phone.
 */
export async function fetchApplicantPhones(jobId: string): Promise<Record<string, string>> {
  try {
    const { data, error } = await getSupabase()
      .from('applications')
      .select('worker_id, worker:worker_id(worker_contacts(phone))')
      .eq('job_id', jobId);
    if (error) throw toAppError(error);

    const out: Record<string, string> = {};
    for (const row of (data ?? []) as {
      worker_id: string;
      worker?: { worker_contacts?: { phone: string | null } | { phone: string | null }[] | null } | null;
    }[]) {
      const embed = Array.isArray(row.worker?.worker_contacts)
        ? row.worker.worker_contacts[0]
        : row.worker?.worker_contacts;
      if (embed?.phone) out[row.worker_id] = embed.phone;
    }
    return out;
  } catch (error) {
    throw toAppError(error);
  }
}
