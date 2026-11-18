/**
 * Skills catalogue hook — `listSkills()` is cached at module level in
 * skills.service, so remounts resolve instantly after the first fetch.
 */

import { listSkills } from '../services/skills.service';
import type { Skill } from '../lib/types';
import { useAsync, type UseAsyncResult } from './useAsync';

export type UseSkillsResult = Omit<UseAsyncResult<Skill[]>, 'data'> & {
  skills: Skill[];
};

export function useSkills(): UseSkillsResult {
  const { data, error, loading, stale, refetch } = useAsync(() => listSkills(), []);
  return { skills: data ?? [], error, loading, stale, refetch };
}
