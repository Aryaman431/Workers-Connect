/**
 * Saved lists + toggles.
 *
 * - `useSavedJobs()` — the signed-in worker's saved jobs (full job embeds).
 * - `useSavedWorkers()` — the signed-in employer's saved workers; skill
 *   colors from the cached catalogue feed worker avatars (theme default if
 *   the catalogue hasn't loaded).
 */

import { useCallback, useMemo } from 'react';

import { toAppError, type AppError } from '../lib/errors';
import type { SavedJob, Worker } from '../lib/types';
import {
  listSavedJobs,
  listSavedWorkers,
  toggleSavedJob,
  toggleSavedWorker,
} from '../services/saved.service';
import { composeSavedJobs, composeSavedWorkers } from '../services/search';
import { useAsync } from './useAsync';
import { useSkills } from './useSkills';

type AsyncState = { error: AppError | undefined; loading: boolean; stale: boolean; refetch: () => void };

export type UseSavedJobsResult = AsyncState & {
  jobs: SavedJob[];
  /** Saves/unsaves and refetches; resolves to the new saved state. */
  toggle: (jobId: string) => Promise<boolean>;
};

export function useSavedJobs(): UseSavedJobsResult {
  const { data: rows, error, loading, stale, refetch } = useAsync(() => listSavedJobs(), []);
  const jobs = useMemo(() => composeSavedJobs(rows ?? []), [rows]);

  const toggle = useCallback(
    async (jobId: string) => {
      try {
        const next = await toggleSavedJob(jobId);
        refetch();
        return next;
      } catch (cause) {
        throw toAppError(cause);
      }
    },
    [refetch]
  );

  return { jobs, error, loading, stale, refetch, toggle };
}

export type UseSavedWorkersResult = AsyncState & {
  workers: Worker[];
  /** Saves/unsaves and refetches; resolves to the new saved state. */
  toggle: (workerId: string) => Promise<boolean>;
};

export function useSavedWorkers(): UseSavedWorkersResult {
  const { skills } = useSkills();
  const skillColorById = useMemo(
    () => Object.fromEntries(skills.map((skill) => [skill.id, skill.color])) as Record<string, string>,
    [skills]
  );

  const { data: rows, error, loading, stale, refetch } = useAsync(() => listSavedWorkers(), []);
  const workers = useMemo(() => composeSavedWorkers(rows ?? [], skillColorById), [rows, skillColorById]);

  const toggle = useCallback(
    async (workerId: string) => {
      try {
        const next = await toggleSavedWorker(workerId);
        refetch();
        return next;
      } catch (cause) {
        throw toAppError(cause);
      }
    },
    [refetch]
  );

  return { workers, error, loading, stale, refetch, toggle };
}
