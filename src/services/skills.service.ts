/**
 * Skills catalogue + a worker's skill selection.
 *
 * `listSkills()` caches the catalogue at MODULE level — the
 * skills table is effectively static reference data, so it is fetched once
 * per app launch. `setWorkerSkillIds()` diffs the desired list against what
 * is stored and only writes the delta (deletes + inserts).
 */

import { toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import type { Skill, SkillRow } from '../lib/types';
import { mapSkillRow } from './mappers';

let cache: Skill[] | null = null;
let inFlight: Promise<Skill[]> | null = null;

/** Skills ordered by `sort_order`. Cached after the first successful fetch. */
export async function listSkills(): Promise<Skill[]> {
  if (cache) return cache;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const { data, error } = await getSupabase()
        .from('skills')
        .select('*')
        .order('sort_order', { ascending: true });
      if (error) throw toAppError(error);
      cache = ((data ?? []) as unknown as SkillRow[]).map(mapSkillRow);
      return cache;
    } catch (error) {
      throw toAppError(error);
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/** Warm cache read for synchronous callers (mappers need skill colors). */
export function getCachedSkills(): Skill[] | null {
  return cache;
}

/** Drops the cached catalogue (tests / future pull-to-refresh). */
export function clearSkillsCache(): void {
  cache = null;
  inFlight = null;
}

/** The skill ids currently attached to a worker row. */
export async function getWorkerSkillIds(workerId: string): Promise<string[]> {
  try {
    const { data, error } = await getSupabase()
      .from('worker_skills')
      .select('skill_id')
      .eq('worker_id', workerId);
    if (error) throw toAppError(error);
    return ((data ?? []) as { skill_id: string }[]).map((row) => row.skill_id);
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Replaces a worker's skills with `ids` by diffing against the current set:
 * rows no longer present are deleted, new rows inserted — unchanged rows are
 * left untouched.
 */
export async function setWorkerSkillIds(workerId: string, ids: string[]): Promise<string[]> {
  try {
    const desired = [...new Set(ids)];
    const current = await getWorkerSkillIds(workerId);

    const toDelete = current.filter((id) => !desired.includes(id));
    const toInsert = desired.filter((id) => !current.includes(id));

    const sb = getSupabase();

    if (toDelete.length > 0) {
      const { error } = await sb
        .from('worker_skills')
        .delete()
        .eq('worker_id', workerId)
        .in('skill_id', toDelete);
      if (error) throw toAppError(error);
    }

    if (toInsert.length > 0) {
      const { error } = await sb
        .from('worker_skills')
        .insert(toInsert.map((skillId) => ({ worker_id: workerId, skill_id: skillId })));
      if (error) throw toAppError(error);
    }

    return desired;
  } catch (error) {
    throw toAppError(error);
  }
}
