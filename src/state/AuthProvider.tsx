/**
 * Session + profile bootstrap shared by every screen (and the parallel
 * employer screens).
 *
 * Lifecycle:
 * 1. `getSession()` resolves the persisted Supabase session.
 * 2. `onAuthStateChange` keeps `session` in sync (sign-in / sign-out /
 *    token refresh) and re-fetches the profile on every authenticated event.
 * 3. The profile is read via `profiles.service.getMyProfile()`. A missing
 *    row (`not_found` / null) simply means `profile = null` — e.g. sign-up
 *    still awaiting email confirmation, or the DB trigger hasn't run yet.
 *
 * `status` stays `'booting'` until the FIRST resolution (session + profile
 * fetch) finishes so the splash screen can wait for a definite answer.
 *
 * Lint note: `react-hooks/set-state-in-effect` forbids setState on the
 * synchronous path out of an effect, so every state update below lives in a
 * microtask / promise callback / event handler — the effect body only kicks
 * off the work (see useAsync module docs for the same pattern).
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Session } from '@supabase/supabase-js';

import { toAppError } from '../lib/errors';
import type { Profile, Role } from '../lib/types';
import { getSession, onAuthStateChange, signOut as signOutService } from '../services/auth.service';
import { getMyProfile } from '../services/profiles.service';

export type AuthStatus = 'booting' | 'ready';

export type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  profile: Profile | null;
  role: Role | null;
  pendingRole: Role | null;
  setPendingRole: (r: Role | null) => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Reads the signed-in profile; `not_found` (row not created yet) and any
 * other failure resolve to `null` rather than throwing so bootstrap always
 * completes and `status` can flip to `'ready'`.
 */
async function safeGetProfile(): Promise<Profile | null> {
  try {
    return await getMyProfile();
  } catch (cause) {
    const error = toAppError(cause);
    if (error.code === 'not_found') return null;
    // Network/config failures also degrade to null: the UI shows signed-out
    // affordances rather than dead-ending on the splash screen.
    if (error.code === 'auth' || error.code === 'network' || error.code === 'config') return null;
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [status, setStatus] = useState<AuthStatus>('booting');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pendingRole, setPendingRole] = useState<Role | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    const next = await safeGetProfile();
    if (mountedRef.current) setProfile(next);
  }, []);

  // Initial bootstrap: session first, then profile, then flip to 'ready'.
  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      getSession()
        .then(async (initial) => {
          if (cancelled) return;
          setSession(initial);
          const next = initial ? await safeGetProfile() : null;
          if (cancelled) return;
          setProfile(next);
          setStatus('ready');
        })
        .catch(() => {
          if (cancelled) return;
          setSession(null);
          setProfile(null);
          setStatus('ready');
        });
    });

    const unsubscribe = onAuthStateChange((event, next) => {
      if (!mountedRef.current) return;
      setSession(next);
      if (next) {
        // SIGNED_IN / TOKEN_REFRESHED / USER_UPDATED — (re)read the profile.
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
          void safeGetProfile().then((value) => {
            if (mountedRef.current) setProfile(value);
          });
        }
      } else if (event === 'SIGNED_OUT') {
        setProfile(null);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await signOutService();
    } finally {
      if (mountedRef.current) {
        setSession(null);
        setProfile(null);
      }
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      profile,
      role: profile?.role ?? null,
      pendingRole,
      setPendingRole,
      refreshProfile,
      signOut,
    }),
    [status, session, profile, pendingRole, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
