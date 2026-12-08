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
      const workerUpdate: Record<string, unknown> = { profile_id: userId };
      if (patch.worker.yearsExperience !== undefined) {
        workerUpdate['years_experience'] = patch.worker.yearsExperience;
      }
      if (patch.worker.bio !== undefined) workerUpdate['bio'] = patch.worker.bio;
      if (patch.worker.preferredShift !== undefined) {
        workerUpdate['preferred_shift'] = patch.worker.preferredShift;
      }
      if (patch.worker.isAvailable !== undefined) {
        workerUpdate['is_available'] = patch.worker.isAvailable;
      }
      if (patch.worker.availabilityWindow !== undefined) {
        workerUpdate['availability_window'] = patch.worker.availabilityWindow;
      }

      const { error } = await sb
        .from('workers')
        .upsert(workerUpdate, { onConflict: 'profile_id' });
      if (error) throw toAppError(error);
    }

    if (patch.employer) {
      const employerUpdate: Record<string, unknown> = { profile_id: userId };
      if (patch.employer.companyName !== undefined) {
        employerUpdate['company_name'] = patch.employer.companyName;
      }
      if (patch.employer.companyDescription !== undefined) {
        employerUpdate['company_description'] = patch.employer.companyDescription;
      }
      if (patch.employer.logoUrl !== undefined) {
        employerUpdate['logo_url'] = patch.employer.logoUrl;
      }
      if (patch.employer.website !== undefined) {
        employerUpdate['website'] = patch.employer.website;
      }

      const { error } = await sb
        .from('employers')
        .upsert(employerUpdate, { onConflict: 'profile_id' });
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

async function ensureRoleRow(userId: string, role: Role, fallbackName: string): Promise<void> {
  const sb = getSupabase();
  if (role === 'employer') {
    const { error } = await sb
      .from('employers')
      .upsert(
        { profile_id: userId, company_name: fallbackName },
        { onConflict: 'profile_id', ignoreDuplicates: true }
      );
    if (error) throw toAppError(error);
  } else {
    const { error } = await sb
      .from('workers')
      .upsert({ profile_id: userId }, { onConflict: 'profile_id', ignoreDuplicates: true });
    if (error) throw toAppError(error);
  }
}

/**
 * Sets the profile role once and ensures the matching `workers` or `employers`
 * child row exists so downstream foreign keys (such as `jobs.employer_id`) succeed.
 */
export async function setRole(role: Role): Promise<void> {
  try {
    const userId = await requireUserId();
    const sb = getSupabase();

    const { data, error } = await sb
      .from('profiles')
      .select('role, full_name')
      .eq('id', userId)
      .maybeSingle();
    if (error) throw toAppError(error);

    const { data: authData } = await sb.auth.getUser();
    const metaName = authData.user?.user_metadata?.['full_name'];
    const existingName = (data as { full_name?: string } | null)?.full_name;
    const fallbackName =
      typeof existingName === 'string' && existingName.trim().length > 0
        ? existingName.trim()
        : typeof metaName === 'string' && metaName.trim().length > 0
          ? metaName.trim()
          : (authData.user?.email?.split('@')[0] ?? 'User');

    if (!data) {
      const { error: insertError } = await sb
        .from('profiles')
        .upsert({ id: userId, role, full_name: fallbackName }, { onConflict: 'id' });
      if (insertError) throw toAppError(insertError);
      await ensureRoleRow(userId, role, fallbackName);
      return;
    }

    const current = (data as { role: Role | null }).role ?? null;
    if (current === role) {
      await ensureRoleRow(userId, role, fallbackName);
      return;
    }
    if (current !== null) {
      throw new AppError('conflict', 'Your role is already set and cannot be changed.');
    }

    const { error: updateError } = await sb.from('profiles').update({ role }).eq('id', userId);
    if (updateError) throw toAppError(updateError);
    await ensureRoleRow(userId, role, fallbackName);
  } catch (error) {
    throw toAppError(error);
  }
}