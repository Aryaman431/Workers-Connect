/**
 * Job CRUD.
 *
 * PostgREST embeds used (see `JOB_SELECT`):
 * - `employers:employer_id(company_name)` — M2O via the FK column target
 *   (supported embed path since PostgREST v10), aliased to `employers`.
 * - `job_skills(skill_id)` — O2M (array).
 * - `job_contacts(...)` — O2O (job_id is the PK) → object or null.
 *
 * `listOpenJobs` pushes only `status=open`, the title `ilike` for `query`,
 * ordering and paging to the server; the remaining JobFilters (location,
 * salary, employment type, scoring) are applied client-side by
 * `rankJobs`/`composeJobs` so filtering and match reasons stay consistent.
 */

import { toAppError } from '../lib/errors';
import { parseOrThrow, jobSchema, type JobInput } from '../lib/validation';
import { getSupabase } from '../lib/supabase';
import type { JobFilters } from './matching';
import type { JobRowWithEmbeds } from '../lib/types';
import { requireUserId } from './auth.service';

const JOB_SELECT =
  '*, employers:employer_id(company_name), job_skills(skill_id), job_contacts(contact_name,contact_title,contact_phone)';

export type JobRange = { from: number; to: number };

export type ListOpenJobsOptions = {
  filters?: JobFilters;
  /** Inclusive row range for paging (`from`/`to` as in PostgREST). */
  range?: JobRange;
};

export type JobListResult = { rows: JobRowWithEmbeds[]; count: number | null };

/**
 * Escapes LIKE metacharacters and wraps the pattern in PostgREST double
 * quotes so reserved characters in user text (parentheses, commas, ...) are
 * treated literally.
 */
function titleIlikePattern(query: string): string {
  const cleaned = query.trim().replace(/"/g, '').replace(/[\\%_]/g, (char) => `\\${char}`);
  return `"%${cleaned}%"`;
}

/** Open jobs, newest first, with company/skills/contact embeds. */
export async function listOpenJobs(options?: ListOpenJobsOptions): Promise<JobListResult> {
  try {
    const filters = options?.filters;
    let query = getSupabase()
      .from('jobs')
      .select(JOB_SELECT, { count: 'exact' })
      .eq('status', 'open');

    if (filters?.query?.trim()) {
      query = query.ilike('title', titleIlikePattern(filters.query));
    }

    query = query.order('created_at', { ascending: false });
    if (options?.range) {
      query = query.range(options.range.from, options.range.to);
    }

    const { data, error, count } = await query;
    if (error) throw toAppError(error);
    return { rows: (data ?? []) as unknown as JobRowWithEmbeds[], count };
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * A single job with the same embeds. Returns `null` when the id does not
 * exist or RLS hides it (no error — the detail screen renders "not found").
 */
export async function getJob(id: string): Promise<JobRowWithEmbeds | null> {
  try {
    const { data, error } = await getSupabase()
      .from('jobs')
      .select(JOB_SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error) throw toAppError(error);
    return (data as unknown as JobRowWithEmbeds | null) ?? null;
  } catch (error) {
    throw toAppError(error);
  }
}

type JobContactPayload = {
  job_id: string;
  contact_name: string;
  contact_phone: string;
  contact_title: string | null;
};

function contactPayload(
  jobId: string,
  contact: { name: string; phone: string; title?: string }
): JobContactPayload {
  return {
    job_id: jobId,
    contact_name: contact.name,
    contact_phone: contact.phone,
    contact_title: contact.title ?? null,
  };
}

/**
 * Inserts a job + its skills + its contact, validated by `jobSchema`.
 * Returns the new job id. If the follow-up inserts fail, the job row is
 * deleted best-effort so a partial job is never left visible.
 */
export async function createJob(input: JobInput): Promise<string> {
  const parsed = parseOrThrow(jobSchema, input);
  try {
    const employerId = await requireUserId();
    const sb = getSupabase();

    const { data, error } = await sb
      .from('jobs')
      .insert({
        employer_id: employerId,
        title: parsed.title,
        description: parsed.description,
        location: parsed.location,
        salary_min: parsed.salaryMin,
        salary_max: parsed.salaryMax,
        salary_period: parsed.salaryPeriod,
        employment_type: parsed.employmentType,
        min_experience_years: parsed.minExperienceYears,
        vacancies: parsed.vacancies,
        working_hours: parsed.workingHours ?? null,
        shift_name: parsed.shiftName ?? null,
        responsibilities: parsed.responsibilities,
        status: 'open',
      })
      .select('id')
      .single();
    if (error) throw toAppError(error);

    const jobId = (data as { id: string }).id;

    try {
      const { error: skillsError } = await sb
        .from('job_skills')
        .insert(parsed.skillIds.map((skillId) => ({ job_id: jobId, skill_id: skillId })));
      if (skillsError) throw toAppError(skillsError);

      const { error: contactError } = await sb
        .from('job_contacts')
        .upsert(
          contactPayload(jobId, {
            name: parsed.contactName,
            phone: parsed.contactPhone,
            title: parsed.contactTitle,
          }),
          { onConflict: 'job_id' }
        );
      if (contactError) throw toAppError(contactError);
    } catch (followUpError) {
      // Best-effort rollback (RLS may also block it — never mask the cause).
      await sb.from('jobs').delete().eq('id', jobId).then(
        () => undefined,
        () => undefined
      );
      throw toAppError(followUpError);
    }

    return jobId;
  } catch (error) {
    throw toAppError(error);
  }
}

export type JobUpdatePatch = Partial<
  Omit<JobInput, 'skillIds' | 'contactName' | 'contactPhone' | 'contactTitle'>
>;

export type JobContactUpdate = { name: string; phone: string; title?: string };

/**
 * Updates job columns, and — when provided — replaces the skill set
 * (delete + insert) and upserts the contact. `patch` fields are written as
 * given; forms should validate with `jobSchema` before calling.
 */
export async function updateJob(
  id: string,
  patch: JobUpdatePatch,
  skillIds?: string[],
  contact?: JobContactUpdate
): Promise<void> {
  try {
    const sb = getSupabase();

    const payload: Record<string, unknown> = {};
    if (patch.title !== undefined) payload['title'] = patch.title;
    if (patch.description !== undefined) payload['description'] = patch.description;
    if (patch.location !== undefined) payload['location'] = patch.location;
    if (patch.salaryMin !== undefined) payload['salary_min'] = patch.salaryMin;
    if (patch.salaryMax !== undefined) payload['salary_max'] = patch.salaryMax;
    if (patch.salaryPeriod !== undefined) payload['salary_period'] = patch.salaryPeriod;
    if (patch.employmentType !== undefined) payload['employment_type'] = patch.employmentType;
    if (patch.minExperienceYears !== undefined) payload['min_experience_years'] = patch.minExperienceYears;
    if (patch.vacancies !== undefined) payload['vacancies'] = patch.vacancies;
    if (patch.workingHours !== undefined) payload['working_hours'] = patch.workingHours;
    if (patch.shiftName !== undefined) payload['shift_name'] = patch.shiftName;
    if (patch.responsibilities !== undefined) payload['responsibilities'] = patch.responsibilities;

    if (Object.keys(payload).length > 0) {
      const { error } = await sb.from('jobs').update(payload).eq('id', id);
      if (error) throw toAppError(error);
    }

    if (skillIds) {
      const unique = [...new Set(skillIds)];
      const { error: deleteError } = await sb.from('job_skills').delete().eq('job_id', id);
      if (deleteError) throw toAppError(deleteError);
      if (unique.length > 0) {
        const { error: insertError } = await sb
          .from('job_skills')
          .insert(unique.map((skillId) => ({ job_id: id, skill_id: skillId })));
        if (insertError) throw toAppError(insertError);
      }
    }

    if (contact) {
      const { error } = await sb
        .from('job_contacts')
        .upsert(contactPayload(id, contact), { onConflict: 'job_id' });
      if (error) throw toAppError(error);
    }
  } catch (error) {
    throw toAppError(error);
  }
}

/** Closes a job: `status = closed` + `closed_at = now()`. */
export async function closeJob(id: string): Promise<void> {
  try {
    const { error } = await getSupabase()
      .from('jobs')
      .update({ status: 'closed', closed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}
