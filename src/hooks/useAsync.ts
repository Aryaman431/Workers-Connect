/**
 * Generic async-data hook used by every data hook in this folder.
 *
 * ```ts
 * const { data, error, loading, refetch, stale } = useAsync(fn, [id], opts);
 * ```
 *
 * Behaviour:
 * - `fn` is kept in a ref, so an inline lambda never re-triggers a fetch;
 *   only changes to `deps` (plus `enabled` flips and `refetch`) do.
 * - Every run is guarded by a sequence number: results from superseded runs
 *   (deps changed, poll tick, unmount) are dropped instead of clobbering
 *   newer state, and effect cleanup bumps the counter so in-flight requests
 *   are neutralised.
 * - `loading` = first load in flight (no data yet); `stale` = a refresh in
 *   flight while previous data is still shown; `error` clears when a new run
 *   starts and never discards existing `data`.
 * - `opts.pollMs` repeats the fetch on an interval (cleared on cleanup);
 *   `opts.enabled === false` skips fetching entirely (and reports
 *   `loading`/`stale` as false without touching state).
 *
 * Lint note: `react-hooks/set-state-in-effect` forbids setState on the
 * synchronous path out of an effect, so `run` performs its state updates
 * inside a `queueMicrotask` callback / promise handlers — the effect itself
 * only calls `run`, whose body contains no direct setState.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { toAppError, type AppError } from '../lib/errors';

export type UseAsyncOptions = {
  /** When false the fetch never runs (default: true). */
  enabled?: boolean;
  /** Poll interval in ms; omitted/0 disables polling. */
  pollMs?: number;
};

export type UseAsyncResult<T> = {
  data: T | undefined;
  error: AppError | undefined;
  loading: boolean;
  /** True while a refresh runs over existing data. */
  stale: boolean;
  refetch: () => void;
};

export function useAsync<T>(
  fn: () => Promise<T>,
  deps: unknown[],
  opts?: UseAsyncOptions
): UseAsyncResult<T> {
  const enabled = opts?.enabled ?? true;
  const pollMs = opts?.pollMs;

  const fnRef = useRef(fn);
  const seqRef = useRef(0);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: AppError; loading: boolean; stale: boolean }>(() => ({
    loading: enabled,
    stale: false,
  }));

  // Keep the latest fn without making it a fetch dependency (inline lambdas
  // would otherwise re-fetch on every render).
  useEffect(() => {
    fnRef.current = fn;
  });

  const run = useCallback(() => {
    const seq = ++seqRef.current;
    queueMicrotask(() => {
      if (seq !== seqRef.current) return; // superseded before it started
      setState((prev) => ({
        ...prev,
        error: undefined,
        loading: prev.data === undefined,
        stale: prev.data !== undefined,
      }));

      fnRef.current().then(
        (data) => {
          if (seq !== seqRef.current) return; // superseded — drop the result
          setState({ data, error: undefined, loading: false, stale: false });
        },
        (cause: unknown) => {
          if (seq !== seqRef.current) return;
          const error = toAppError(cause);
          setState((prev) => ({ ...prev, error, loading: false, stale: false }));
        }
      );
    });
  }, []);

  // Refetch whenever deps/enabled change or a manual/poll tick fires.
  useEffect(() => {
    if (!enabled) return;
    const startedSeq = seqRef.current;
    run();
    return () => {
      // Invalidate this run: bump past the seq `run` assigned (+1).
      if (seqRef.current === startedSeq + 1) seqRef.current = startedSeq + 2;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` IS the dependency list by design
  }, [...deps, enabled, tick, run]);

  useEffect(() => {
    if (!enabled || !pollMs || pollMs <= 0) return;
    const id = setInterval(() => setTick((value) => value + 1), pollMs);
    return () => clearInterval(id);
  }, [enabled, pollMs]);

  const refetch = useCallback(() => setTick((value) => value + 1), []);

  return {
    data: state.data,
    error: state.error,
    loading: state.loading && enabled,
    stale: state.stale && enabled,
    refetch,
  };
}
