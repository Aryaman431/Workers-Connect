/**
 * Profile reads/writes for the signed-in user.
 *
 * `getMyProfile` selects `profiles` with the role-specific embeds
 * (`workers(*, worker_contacts(*), worker_skills(skill_id))`, `employers(*)`)
 * scoped to the current user's id. `updateMyProfile` patches the profiles row
 * plus, when present, the `workers`/`employers` row (upserted) and the
 * `worker_contacts` phone.
 */

import { AppError, toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import type {
  AvailabilityWindow,
  Language,
  MyProfile,
  ProfileRowWithEmbeds,
  Role,
} from '../lib/types';
import { requireUserId } from './auth.service';
import { mapMyProfile } from './mappers';

const PROFILE_SELECT = '*, workers(*, worker_contacts(*), worker_skills(skill_id)), employers(*)';

/** Partial profile update. Only the sections present are written. */
export type ProfilePatch = {
  fullName?: string;
  location?: string;
  avatarUrl?: string;
  language?: Language;
  /** Written to `worker_contacts` (workers only). */
  phone?: string;
  /** Merged/upserted into the `workers` row. */
  worker?: {
    yearsExperience?: number;
    bio?: string | null;
    preferredShift?: string | null;
    isAvailable?: boolean;
    availabilityWindow?: AvailabilityWindow;
  };
  /** Merged/upserted into the `employers` row. */
  employer?: {
    companyName?: string;
    companyDescription?: string | null;
    logoUrl?: string | null;
    website?: string | null;
  };
};

/**
 * The signed-in profile with role detail, or `null` when the row does not
 * exist yet (e.g. sign-up still confirming — the trigger creates it later).
 */
export async function getMyProfile(): Promise<MyProfile | null> {
  try {
    const userId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', userId)
      .maybeSingle();
    if (error) throw toAppError(error);
    return data ? mapMyProfile(data as unknown as ProfileRowWithEmbeds) : null;
  } catch (error) {
    throw toAppError(error);
  }
}

/** Applies a patch to profiles + (workers | employers) + worker_contacts. */
export async function updateMyProfile(patch: ProfilePatch): Promise<MyProfile | null> {
  try {
    const userId = await requireUserId();
    const sb = getSupabase();

    const profileUpdate: Record<string, unknown> = {};
    if (patch.fullName !== undefined) profileUpdate['full_name'] = patch.fullName;
    if (patch.location !== undefined) profileUpdate['location'] = patch.location;
    if (patch.avatarUrl !== undefined) profileUpdate['avatar_url'] = patch.avatarUrl;
    if (patch.language !== undefined) profileUpdate['language'] = patch.language;

    if (Object.keys(profileUpdate).length > 0) {
      const { error } = await sb.from('profiles').update(profileUpdate).eq('id', userId);
      if (error) throw toAppError(error);
    }

    if (patch.worker) {
      const { error } = await sb
        .from('workers')
        .upsert({ profile_id: userId, ...patch.worker }, { onConflict: 'profile_id' });
      if (error) throw toAppError(error);
    }

    if (patch.employer) {
      const { error } = await sb
        .from('employers')
        .upsert({ profile_id: userId, ...patch.employer }, { onConflict: 'profile_id' });
      if (error) throw toAppError(error);
    }

    if (patch.phone !== undefined) {
      const { error } = await sb
        .from('worker_contacts')
        .upsert({ profile_id: userId, phone: patch.phone }, { onConflict: 'profile_id' });
      if (error) throw toAppError(error);
    }

    return await getMyProfile();
  } catch (error) {
    throw toAppError(error);
  }
}

/** Upserts `is_available` + `availability_window` on the worker row. */
export async function setWorkerAvailability(
  isAvailable: boolean,
  availabilityWindow: AvailabilityWindow
): Promise<void> {
  try {
    const userId = await requireUserId();
    const { error } = await getSupabase()
      .from('workers')
      .upsert(
        { profile_id: userId, is_available: isAvailable, availability_window: availabilityWindow },
        { onConflict: 'profile_id' }
      );
    if (error) throw toAppError(error);
  } catch (error) {
    throw toAppError(error);
  }
}

/**
 * Sets the profile role once. Roles are immutable — the server rejects a
 * change to an already-set role; we also guard client-side with a `conflict`
 * AppError so the UI can explain it before any round trip.
 */
export async function setRole(role: Role): Promise<void> {
  try {
    const userId = await requireUserId();
    const sb = getSupabase();

    const { data, error } = await sb.from('profiles').select('role').eq('id', userId).maybeSingle();
    if (error) throw toAppError(error);

    const current = (data as { role: Role | null } | null)?.role ?? null;
    if (current === role) return;
    if (current !== null) {
      throw new AppError('conflict', 'Your role is already set and cannot be changed.');
    }

    const { error: updateError } = await sb.from('profiles').update({ role }).eq('id', userId);
    if (updateError) throw toAppError(updateError);
  } catch (error) {
    throw toAppError(error);
  }
}
