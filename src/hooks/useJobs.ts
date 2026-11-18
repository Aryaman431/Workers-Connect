/**
 * Open-jobs feed with filter-driven refetch and offset paging.
 *
 * Rows come from `listOpenJobs` (server: status + title query + order +
 * range); ranking happens client-side: rows are mapped and scored against
 * the signed-in worker's profile via `composeJobs` → `rankJobs`. If the
 * profile isn't loaded yet (or the user is an employer / signed out), the
 * list still renders — matched with `EMPTY_WORKER`, so scores are baseline
 * rather than zero, but ordering stays deterministic.
 *
 * Re-serialising `filters` drives refetches, so passing a fresh object each
 * render is safe (identity changes, content doesn't → no refetch).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { toAppError, type AppError } from '../lib/errors';
import type { JobRowWithEmbeds } from '../lib/types';
import { listOpenJobs } from '../services/jobs.service';
import { EMPTY_WORKER, type JobFilters, type WorkerForMatch } from '../services/matching';
import { composeJobs, type RankedJob } from '../services/search';
import { useProfile } from './useProfile';

export type UseJobsOptions = {
  filters?: JobFilters;
  /** Rows per page (default 10). */
  pageSize?: number;
  enabled?: boolean;
};

export type UseJobsResult = {
  jobs: RankedJob[];
  /** First page in flight. */
  loading: boolean;
  /** A `loadMore()` page is appending. */
  loadingMore: boolean;
  error: AppError | undefined;
  hasMore: boolean;
  /** Drops everything and reloads page 1. */
  refetch: () => void;
  /** Fetches the next page (no-op when exhausted or busy). */
  loadMore: () => void;
};

export function useJobs(options?: UseJobsOptions): UseJobsResult {
  const pageSize = options?.pageSize ?? 10;
  const enabled = options?.enabled ?? true;
  const filters = options?.filters;
  const filtersKey = JSON.stringify(filters ?? {});

  const { profile } = useProfile();

  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  });

  const [rows, setRows] = useState<JobRowWithEmbeds[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<AppError | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);

  /* Page 1 (or a filter change) — resets and refetches.
   * State updates live in the microtask/promise callbacks: the
   * `set-state-in-effect` lint forbids them on the effect's synchronous
   * path (see useAsync module docs). */
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
      setLoading(true);
      setError(undefined);
      setRows([]);
      setPage(0);
      setHasMore(false);

      listOpenJobs({
        filters: filtersRef.current,
        range: { from: 0, to: pageSize - 1 },
      })
        .then((result) => {
          if (cancelled) return;
          setRows(result.rows);
          setCount(result.count);
          setHasMore(
            result.count != null ? result.rows.length < result.count : result.rows.length === pageSize
          );
          setLoading(false);
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          setError(toAppError(cause));
          setLoading(false);
        });
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, pageSize, filtersKey, reloadKey]);

  const loadMore = useCallback(() => {
    if (!enabled || loading || loadingMore) return;
    if (count != null && rows.length >= count) return;

    const nextPage = page + 1;
    setLoadingMore(true);

    const from = nextPage * pageSize;
    listOpenJobs({
      filters: filtersRef.current,
      range: { from, to: from + pageSize - 1 },
    })
      .then((result) => {
        setRows((prev) => {
          const seen = new Set(prev.map((row) => row.id));
          const fresh = result.rows.filter((row) => !seen.has(row.id));
          return [...prev, ...fresh];
        });
        setPage(nextPage);
        setCount(result.count);
        setHasMore(
          result.count != null
            ? from + result.rows.length < result.count
            : result.rows.length === pageSize
        );
        setLoadingMore(false);
      })
      .catch((cause: unknown) => {
        setError(toAppError(cause));
        setLoadingMore(false);
      });
  }, [enabled, loading, loadingMore, count, rows.length, page, pageSize]);

  const refetch = useCallback(() => setReloadKey((value) => value + 1), []);

  /* Match inputs: the signed-in worker (or the empty baseline). */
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

  const jobs = useMemo(
    () => composeJobs(rows, worker, filters),
    [rows, worker, filters]
  );

  return { jobs, loading: loading && enabled, loadingMore, error, hasMore, refetch, loadMore };
}
