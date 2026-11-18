/**
 * Single job detail: fetch + match outcome + apply/save actions.
 *
 * The match is computed with the pure engine against the signed-in worker's
 * profile (or `EMPTY_WORKER` while the profile loads) from the same row the
 * detail view renders, so the score always agrees with the feed's ranking.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { AppError, toAppError } from '../lib/errors';
import { getJob } from '../services/jobs.service';
import { apply as applyToJob } from '../services/applications.service';
import { isJobSaved, toggleSavedJob } from '../services/saved.service';
import { mapJobForMatch, mapJobRow } from '../services/mappers';
import { EMPTY_WORKER, matchJobForWorker, type MatchOutcome, type WorkerForMatch } from '../services/matching';
import type { Job } from '../lib/types';
import { useAsync } from './useAsync';
import { useProfile } from './useProfile';

export type UseJobResult = {
  job: Job | null;
  /** Score of the signed-in worker against this job (null until loaded). */
  match: MatchOutcome | null;
  loading: boolean;
  error: AppError | undefined;
  /** null = not checked yet (or not signed in). */
  saved: boolean | null;
  refetch: () => void;
  /** Applies with the current match snapshot; returns the application id. */
  apply: (coverNote?: string) => Promise<string>;
  /** Saves/unsaves the job; returns the new saved state. */
  toggleSave: () => Promise<boolean>;
};

export function useJob(id: string): UseJobResult {
  const { profile } = useProfile();
  const {
    data: row,
    error,
    loading,
    refetch,
  } = useAsync(() => getJob(id), [id], { enabled: Boolean(id) });

  const [saved, setSaved] = useState<boolean | null>(null);

  const job = useMemo<Job | null>(() => (row ? mapJobRow(row) : null), [row]);
  const matchInput = useMemo(() => (row ? mapJobForMatch(row) : null), [row]);

  const worker: WorkerForMatch = useMemo(() => {
    const detail = profile?.worker;
    if (!profile || !detail) return EMPTY_WORKER;
    return {
      profileId: profile.id,
      location: profile.location,
      yearsExperience: detail.yearsExperience,
      skillIds: detail.skillIds,
      isAvailable: detail.isAvailable,
      availabilityWindow: detail.availabilityWindow,
    };
  }, [profile]);

  const match = useMemo<MatchOutcome | null>(
    () => (matchInput ? matchJobForWorker(matchInput, worker) : null),
    [matchInput, worker]
  );

  // Saved-state probe once the job loads; a failure (signed out / RLS) just
  // leaves `saved` unknown rather than surfacing an error.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    isJobSaved(id)
      .then((value) => {
        if (!cancelled) setSaved(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [id]);

  const apply = useCallback(
    async (coverNote?: string) => {
      if (!match || !matchInput) {
        throw new AppError('not_found', 'The job is not loaded yet.');
      }
      try {
        return await applyToJob(id, coverNote, match);
      } catch (cause) {
        throw toAppError(cause);
      }
    },
    [id, match, matchInput]
  );

  const toggleSave = useCallback(async () => {
    try {
      const next = await toggleSavedJob(id);
      setSaved(next);
      return next;
    } catch (cause) {
      throw toAppError(cause);
    }
  }, [id]);

  return { job, match, loading, error, saved, refetch, apply, toggleSave };
}
