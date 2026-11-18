/**
 * Application lists + status mutations.
 *
 * - `useMyApplications()` — the signed-in worker's applications (with the
 *   embedded job) plus `withdraw`/`setStatus` that refetch on success.
 * - `useJobApplications(jobId)` — applicants for one job (employer side)
 *   with `setStatus` to move candidates through the pipeline.
 */

import { useCallback, useMemo } from 'react';

import { toAppError, type AppError } from '../lib/errors';
import type { ApplicationStatus } from '../lib/types';
import {
  listForJob,
  myList,
  setStatus as setStatusService,
  withdraw as withdrawService,
} from '../services/applications.service';
import { composeJobApplications, composeMyApplications } from '../services/search';
import { useAsync } from './useAsync';

type AsyncState = { error: AppError | undefined; loading: boolean; stale: boolean; refetch: () => void };

/** Wraps a mutation so failures become AppErrors and success refetches. */
function useMutations(refetch: () => void) {
  const setStatus = useCallback(
    async (id: string, status: ApplicationStatus) => {
      try {
        await setStatusService(id, status);
        refetch();
      } catch (cause) {
        throw toAppError(cause);
      }
    },
    [refetch]
  );

  const withdraw = useCallback(
    async (id: string) => {
      try {
        await withdrawService(id);
        refetch();
      } catch (cause) {
        throw toAppError(cause);
      }
    },
    [refetch]
  );

  return { setStatus, withdraw };
}

export type UseMyApplicationsResult = AsyncState & {
  applications: ReturnType<typeof composeMyApplications>;
  setStatus: (id: string, status: ApplicationStatus) => Promise<void>;
  withdraw: (id: string) => Promise<void>;
};

export function useMyApplications(): UseMyApplicationsResult {
  const { data: rows, error, loading, stale, refetch } = useAsync(() => myList(), []);
  const applications = useMemo(() => composeMyApplications(rows ?? []), [rows]);
  const { setStatus, withdraw } = useMutations(refetch);

  return { applications, error, loading, stale, refetch, setStatus, withdraw };
}

export type UseJobApplicationsResult = AsyncState & {
  applications: ReturnType<typeof composeJobApplications>;
  setStatus: (id: string, status: ApplicationStatus) => Promise<void>;
};

export function useJobApplications(jobId: string): UseJobApplicationsResult {
  const { data: rows, error, loading, stale, refetch } = useAsync(
    () => listForJob(jobId),
    [jobId],
    { enabled: Boolean(jobId) }
  );
  const applications = useMemo(() => composeJobApplications(rows ?? []), [rows]);
  const { setStatus } = useMutations(refetch);

  return { applications, error, loading, stale, refetch, setStatus };
}
