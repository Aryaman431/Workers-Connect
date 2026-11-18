/**
 * Supabase client for Worker Connect.
 *
 * Setup follows the Expo "Using Supabase" guide
 * (https://docs.expo.dev/guides/using-supabase.md):
 * - `expo-sqlite/localStorage/install` provides the `localStorage` that
 *   supabase-js uses to persist the auth session across app launches.
 * - `detectSessionInUrl` is `false` because Android/iOS have no URL to read
 *   a session from (Expo already provides the `URL` global, so no URL polyfill
 *   is needed).
 * - An AppState listener toggles the token auto-refresh loop: refresh only
 *   while the app is in the foreground.
 *
 * CONFIGURATION APPROACH (chosen to keep unit tests trivial):
 * The client is created LAZILY by `getSupabase()` instead of at module import.
 * Missing `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` therefore
 * never crashes at import time — importing this module is always safe, and
 * only the first *call* to `getSupabase()` throws a typed `ConfigError`
 * (also reachable directly via `assertSupabaseConfigured()`).
 * `isSupabaseConfigured` lets callers/tests branch without throwing.
 * In tests this whole module is replaced with `jest.mock('../lib/supabase')`,
 * so the accessor indirection costs nothing.
 */

import 'expo-sqlite/localStorage/install';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';

import { ConfigError } from './errors';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** True when both EXPO_PUBLIC_SUPABASE_* env vars are present. */
export const isSupabaseConfigured: boolean = Boolean(supabaseUrl && supabaseAnonKey);

/** Throws `ConfigError` (code `'config'`) when env vars are missing. */
export function assertSupabaseConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new ConfigError(
      'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env.'
    );
  }
}

let client: SupabaseClient | null = null;
let appStateSubscription: ReturnType<typeof AppState.addEventListener> | null = null;

/** Applies the Expo guide's foreground/background auto-refresh toggle. */
function wireAppState(target: SupabaseClient): void {
  const handleChange = (state: AppStateStatus): void => {
    if (state === 'active') {
      target.auth.startAutoRefresh();
    } else {
      target.auth.stopAutoRefresh();
    }
  };
  appStateSubscription?.remove();
  appStateSubscription = AppState.addEventListener('change', handleChange);
}

/**
 * Returns the shared Supabase client, creating it on first use.
 * Throws `ConfigError` when the env vars are missing.
 */
export function getSupabase(): SupabaseClient {
  assertSupabaseConfigured();
  if (!client) {
    client = createClient(supabaseUrl as string, supabaseAnonKey as string, {
      auth: {
        storage: localStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
    wireAppState(client);
  }
  return client;
}

/** Test-only escape hatch: drops the cached client and AppState listener. */
export function resetSupabaseClientForTests(): void {
  appStateSubscription?.remove();
  appStateSubscription = null;
  client = null;
}
