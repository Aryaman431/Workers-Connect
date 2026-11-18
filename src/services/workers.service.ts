/**
 * Worker directory queries (employer side).
 *
 * PostgREST embeds used (see `WORKER_SELECT`):
 * - `profiles!inner(full_name, avatar_url, location)` — M2O via the FK
 *   column target; `!inner` drops workers whose profile is missing or
 *   RLS-hidden, and gives us the name/avatar/location for cards and search.
 *   (This is the extra profiles embed beyond the spec's worker embeds —
 *   flagged as an assumption: worker search needs `profiles(full_name,
 *   avatar_url, location)`.)
 * - `worker_skills(skill_id)` — O2M (array).
 * - `worker_contacts(phone)` — O2O → object or null.
 *
 * Server-side pushes `availableOnly`, `minExperience`, `location` and the
 * name/location `query`. `skillIds` and `minScore` stay client-side in
 * `rankWorkers`: PostgREST cannot express "has ALL of these skills" in one
 * filter, and keeping scoring/filters in the pure engine is what keeps match
 * reasons consistent. Pages can therefore come back slightly short after the
 * client-side skill filter drops rows — `count`/`hasMore` still reflect the
 * server total, so paging terminates correctly.
 */

import { toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import type { WorkerRowWithEmbeds } from '../lib/types';
import type { WorkerFilters } from './matching';

const WORKER_SELECT =
  '*, profiles!inner(full_name, avatar_url, location), worker_skills(skill_id), worker_contacts(phone)';

export type WorkerRange = { from: number; to: number };

export type ListWorkersOptions = {
  filters?: WorkerFilters;
  /** Inclusive row range for paging (`from`/`to` as in PostgREST). */
  range?: WorkerRange;
};

export type WorkerListResult = { rows: WorkerRowWithEmbeds[]; count: number | null };

/**
 * Escapes LIKE metacharacters and wraps the pattern in PostgREST double
 * quotes so reserved characters in user text are treated literally.
 */
function ilikePattern(value: string): string {
  const cleaned = value.trim().replace(/"/g, '').replace(/[\\%_]/g, (char) => `\\${char}`);
  return `"%${cleaned}%"`;
}

/** Newest-first worker directory with profile/skill/contact embeds. */
export async function listWorkers(options?: ListWorkersOptions): Promise<WorkerListResult> {
  try {
    const filters = options?.filters;
    let query = getSupabase()
      .from('workers')
      .select(WORKER_SELECT, { count: 'exact' });

    if (filters?.availableOnly) {
      query = query.eq('is_available', true);
    }
    if (filters?.minExperience != null) {
      query = query.gte('years_experience', filters.minExperience);
    }
    if (filters?.location?.trim()) {
      query = query.ilike('profiles.location', ilikePattern(filters.location));
    }
    if (filters?.query?.trim()) {
      const pattern = ilikePattern(filters.query);
      // Mirrors client-side `workerPassesFilters`: name OR location.
      query = query.or(`profiles.full_name.ilike.${pattern},profiles.location.ilike.${pattern}`);
    }

    query = query.order('created_at', { ascending: false });
    if (options?.range) {
      query = query.range(options.range.from, options.range.to);
    }

    const { data, error, count } = await query;
    if (error) throw toAppError(error);
    return { rows: (data ?? []) as unknown as WorkerRowWithEmbeds[], count };
  } catch (error) {
    throw toAppError(error);
  }
}
