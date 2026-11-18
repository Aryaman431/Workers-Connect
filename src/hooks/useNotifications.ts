/**
 * Notification inbox: realtime INSERT subscription with an automatic
 * polling fallback.
 *
 * - Primary path: `subscribeToNotifications(profileId, onInsert)` on mount.
 *   Every insert is mapped and prepended; `markRead`/`markAllRead` optimistically
 *   flip local state, then reconcile with the server on success.
 * - Fallback: if the realtime channel errors (no realtime key, network,
 *   `CHANNEL_ERROR`/`TIMED_OUT`), the hook switches to polling every
 *   `pollMs` (default 60s) and refetches on every app foreground.
 * - If no profile is loaded yet, the hook is idle (empty list, no error).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { AppState } from 'react-native';

import { toAppError, type AppError } from '../lib/errors';
import type { NotificationItem } from '../lib/types';
import { mapNotificationRow } from '../services/mappers';
import {
  list as listNotifications,
  markAllRead as markAllReadService,
  markRead as markReadService,
  subscribeToNotifications,
} from '../services/notifications.service';
import { useProfile } from './useProfile';

export type UseNotificationsResult = {
  notifications: NotificationItem[];
  loading: boolean;
  error: AppError | undefined;
  /** True while realtime is down and the hook has fallen back to polling. */
  polling: boolean;
  refetch: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const DEFAULT_POLL_MS = 60_000;

export function useNotifications(pollMs = DEFAULT_POLL_MS): UseNotificationsResult {
  const { profile } = useProfile();
  const profileId = profile?.id ?? null;

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | undefined>(undefined);
  const [polling, setPolling] = useState(false);

  const mountedRef = useRef(true);
  const loadedOnceRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Always fetch the current inbox when the profile appears (also the
  // reconcile step after realtime/poll inserts). `loading` only reflects the
  // *first* load so poll ticks don't flash spinners over existing rows.
  const refetch = useCallback(async () => {
    if (!profileId) return;
    if (!loadedOnceRef.current && mountedRef.current) setLoading(true);
    try {
      const rows = await listNotifications();
      if (!mountedRef.current) return;
      loadedOnceRef.current = true;
      setNotifications(rows.map(mapNotificationRow));
      setError(undefined);
    } catch (cause) {
      if (mountedRef.current) setError(toAppError(cause));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [profileId]);

  const enterPolling = useCallback(() => {
    if (!mountedRef.current) return;
    setPolling(true);
    void refetch();
  }, [refetch]);

  // Realtime subscription; any channel failure flips us to polling.
  // The initial refetch runs inside a microtask — `set-state-in-effect`
  // forbids calling state-setting functions (`refetch`) straight from the
  // effect (see useAsync module docs).
  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
      setPolling(false);
      void refetch();
    });

    const unsubscribe = subscribeToNotifications(
      profileId,
      (row) => {
        if (!mountedRef.current) return;
        const item = mapNotificationRow(row);
        setNotifications((prev) => {
          if (prev.some((existing) => existing.id === item.id)) return prev;
          return [item, ...prev];
        });
      },
      enterPolling
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [profileId, refetch, enterPolling]);

  // Polling fallback while realtime is down.
  useEffect(() => {
    if (!profileId || !polling) return;
    const id = setInterval(() => {
      void refetch();
    }, pollMs);
    return () => clearInterval(id);
  }, [profileId, polling, pollMs, refetch]);

  // Refresh whenever the app returns to the foreground (covers both modes).
  useEffect(() => {
    if (!profileId) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [profileId, refetch]);

  const markRead = useCallback(
    async (id: string) => {
      const previous = notifications;
      if (mountedRef.current) {
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? { ...item, read: true } : item))
        );
      }
      try {
        await markReadService(id);
      } catch (cause) {
        if (mountedRef.current) {
          setNotifications(previous);
          setError(toAppError(cause));
        }
        throw toAppError(cause);
      }
    },
    [notifications]
  );

  const markAllRead = useCallback(async () => {
    const previous = notifications;
    if (mountedRef.current) {
      setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    }
    try {
      await markAllReadService();
    } catch (cause) {
      if (mountedRef.current) {
        setNotifications(previous);
        setError(toAppError(cause));
      }
      throw toAppError(cause);
    }
  }, [notifications]);

  return { notifications, loading, error, polling, refetch, markRead, markAllRead };
}
