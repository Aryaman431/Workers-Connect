/**
 * Signed-in profile: fetch once on mount, plus mutation wrappers that
 * refresh the local copy after every successful write.
 */

import { useCallback, useEffect, useState } from 'react';

import { toAppError, type AppError } from '../lib/errors';
import type { AvailabilityWindow, MyProfile } from '../lib/types';
import {
  getMyProfile,
  setWorkerAvailability,
  updateMyProfile,
  type ProfilePatch,
} from '../services/profiles.service';

export type UseProfileResult = {
  profile: MyProfile | null;
  loading: boolean;
  error: AppError | undefined;
  /** Re-reads the profile from Supabase. */
  refresh: () => Promise<void>;
  /** Applies a patch and refreshes; returns the updated profile. */
  update: (patch: ProfilePatch) => Promise<MyProfile | null>;
  /** Upserts availability and refreshes. */
  setAvailability: (isAvailable: boolean, window: AvailabilityWindow) => Promise<void>;
};

export function useProfile(): UseProfileResult {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const next = await getMyProfile();
      setProfile(next);
      setError(undefined);
    } catch (cause) {
      setError(toAppError(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load. The state updates live in promise callbacks — the
  // `set-state-in-effect` lint forbids calling state-setting functions
  // (like `refresh`) directly from an effect (see useAsync module docs).
  // `refresh` remains the public refetch used by handlers/mutations.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      getMyProfile()
        .then((next) => {
          if (cancelled) return;
          setProfile(next);
          setError(undefined);
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          setError(toAppError(cause));
        })
        .finally(() => {
          if (cancelled) return;
          setLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback(
    async (patch: ProfilePatch) => {
      try {
        const next = await updateMyProfile(patch);
        setProfile(next);
        setError(undefined);
        return next;
      } catch (cause) {
        setError(toAppError(cause));
        throw cause;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const setAvailability = useCallback(
    async (isAvailable: boolean, window: AvailabilityWindow) => {
      try {
        await setWorkerAvailability(isAvailable, window);
        setError(undefined);
        await refresh();
      } catch (cause) {
        setError(toAppError(cause));
        throw cause;
      }
    },
    [refresh]
  );

  return { profile, loading, error, refresh, update, setAvailability };
}
