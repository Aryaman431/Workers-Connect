/**
 * Worker search (employer side): filter-driven, paged, ranked directory.
 *
 * Rows come from `listWorkers` (server: availability, experience, location,
 * name/location query + order + range); `composeWorkers` maps them and runs
 * `rankWorkers` client-side — against `job` when a job context is selected,
 * or `null` for job-less mode (score = skill-filter hits only). Skill-id
 * filters and `minScore` are intentionally applied here rather than on the
 * server (see workers.service.ts module docs).
 *
 * Re-serialising `filters` drives refetches, so a fresh object each render
 * is safe (identity changes, content doesn't → no refetch).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { toAppError, type AppError } from '../lib/errors';
import type { WorkerRowWithEmbeds } from '../lib/types';
import type { WorkerFilters, JobForMatch } from '../services/matching';
import { composeWorkers, type RankedWorker } from '../services/search';
import { listWorkers } from '../services/workers.service';
import { useSkills } from './useSkills';

export type UseWorkerSearchOptions = {
  /** Score against this job; omitted/null = job-less ranking. */
  job?: JobForMatch | null;
  filters?: WorkerFilters;
  /** Rows per page (default 10). */
  pageSize?: number;
  enabled?: boolean;
};

export type UseWorkerSearchResult = {
  workers: RankedWorker[];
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

export function useWorkerSearch(options?: UseWorkerSearchOptions): UseWorkerSearchResult {
  const pageSize = options?.pageSize ?? 10;
  const enabled = options?.enabled ?? true;
  const job = options?.job ?? null;
  const filters = options?.filters;
  const filtersKey = JSON.stringify(filters ?? {});

  const { skills } = useSkills();
  const skillColorById = useMemo(
    () => Object.fromEntries(skills.map((skill) => [skill.id, skill.color])) as Record<string, string>,
    [skills]
  );

  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  });

  const [rows, setRows] = useState<WorkerRowWithEmbeds[]>([]);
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

      listWorkers({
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
    listWorkers({
      filters: filtersRef.current,
      range: { from, to: from + pageSize - 1 },
    })
      .then((result) => {
        setRows((prev) => {
          const seen = new Set(prev.map((row) => row.profile_id));
          const fresh = result.rows.filter((row) => !seen.has(row.profile_id));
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

  const workers = useMemo(
    () => composeWorkers(rows, job, filters, skillColorById),
    [rows, job, filters, skillColorById]
  );

  return { workers, loading: loading && enabled, loadingMore, error, hasMore, refetch, loadMore };
}
