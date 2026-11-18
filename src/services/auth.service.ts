/**
 * Supabase auth: sign-up / sign-in / sign-out / session access.
 *
 * `signUp` passes `role`, `full_name`, `phone`, `company_name` and `location`
 * as auth metadata — the `handle_new_user` trigger reads it to create the
 * `profiles` (+ `workers`/`employers`) rows.
 */

import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

import { AppError, toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import { parseOrThrow, signInSchema, signUpSchema, type SignInInput, type SignUpInput } from '../lib/validation';
import type { Role } from '../lib/types';

export type SignUpResult = { user: User | null; session: Session | null };

/** Validates + creates an auth user. Metadata drives the new-user trigger. */
export async function signUp(input: SignUpInput): Promise<SignUpResult> {
  const parsed = parseOrThrow(signUpSchema, input);
  try {
    const { data, error } = await getSupabase().auth.signUp({
      email: parsed.email,
      password: parsed.password,
      options: {
        data: {
          role: parsed.role satisfies Role,
          full_name: parsed.fullName,
          phone: parsed.phone ?? null,
          company_name: parsed.companyName ?? null,
          location: parsed.location ?? null,
        },
      },
    });
    if (error) throw toAppError(error);
    return { user: data.user, session: data.session };
  } catch (error) {
    throw toAppError(error);
  }
}

export async function signIn(input: SignInInput): Promise<Session | null> {
  const parsed = parseOrThrow(signInSchema, input);
  try {
    const { data, error } = await getSupabase().auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password,
    });
    if (error) throw toAppError(error);
    return data.session;
  } catch (error) {
    throw toAppError(error);
  }
}

export async function signOut(): Promise<void> {
  try {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}

/** Current session (null when signed out). */
export async function getSession(): Promise<Session | null> {
  try {
    const { data, error } = await getSupabase().auth.getSession();
    if (error) throw toAppError(error);
    return data.session;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Subscribes to auth state changes; returns the unsubscribe function. */
export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void): () => void {
  try {
    const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
      callback(event, session);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * The signed-in user's id, or an `auth` AppError when nobody is signed in.
 * Shared by every service that writes on behalf of the current user.
 */
export async function requireUserId(): Promise<string> {
  try {
    const { data, error } = await getSupabase().auth.getUser();
    if (error) throw toAppError(error);
    if (!data.user) throw new AppError('auth', 'You need to sign in first.');
    return data.user.id;
  } catch (error) {
    throw toAppError(error);
  }
}
