/**
 * Notification rows: list, mark read, and a realtime INSERT subscription.
 *
 * The unread badge count is derived client-side from `read_at` on the
 * fetched list (no separate count query).
 */

import { toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import type { NotificationRow } from '../lib/types';
import { requireUserId } from './auth.service';

/** Newest-first page of the signed-in user's notifications. */
export async function list(limit = 50): Promise<NotificationRow[]> {
  try {
    const profileId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('notifications')
      .select('*')
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw toAppError(error);
    return (data ?? []) as unknown as NotificationRow[];
  } catch (error) {
    throw toAppError(error);
  }
}

export async function markRead(id: string): Promise<void> {
  try {
    const { error } = await getSupabase()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Marks every unread notification of the signed-in user as read. */
export async function markAllRead(): Promise<void> {
  try {
    const profileId = await requireUserId();
    const { error } = await getSupabase()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .is('read_at', null);
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Subscribes to INSERTs on `notifications` for `profileId`.
 * Returns an unsubscribe function. Throws synchronously when Supabase is not
 * configured — callers (useNotifications) catch that and fall back to polling.
 * `onError` fires for async channel failures (CHANNEL_ERROR / TIMED_OUT).
 */
export function subscribeToNotifications(
  profileId: string,
  onInsert: (row: NotificationRow) => void,
  onError?: () => void
): () => void {
  const sb = getSupabase(); // throws ConfigError when unconfigured
  const channel = sb.channel(`notifications:${profileId}`);

  channel.on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'notifications', filter: `profile_id=eq.${profileId}` },
    (payload) => {
      onInsert(payload.new as unknown as NotificationRow);
    }
  );

  channel.subscribe((status) => {
    // String-compare so we don't need realtime-js's enum import (values are
    // plain strings at runtime).
    const value = String(status);
    if (value === 'CHANNEL_ERROR' || value === 'TIMED_OUT') {
      onError?.();
    }
  });

  return () => {
    void sb.removeChannel(channel);
  };
}
