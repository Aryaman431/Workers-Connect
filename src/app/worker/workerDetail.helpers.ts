import { toAppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

/** One worker's public profile (detail screen shape). */
export type WorkerDetail = {
  profileId: string;
  yearsExperience: number;
  isAvailable: boolean;
  availabilityWindow: 'today' | 'week';
  preferredShift: string | null;
  bio: string | null;
  fullName: string;
  location: string;
  avatarUrl: string | null;
  language: string | null;
  skillIds: string[];
  /** `null` when the `worker_contacts` row is hidden by RLS. */
  phone: string | null;
};

type Row = {
  profile_id: string;
  years_experience: number;
  is_available: boolean;
  availability_window: 'today' | 'week';
  preferred_shift: string | null;
  bio: string | null;
  worker_skills?: { skill_id: string }[] | null;
  worker_contacts?: { phone: string | null } | { phone: string | null }[] | null;
  profiles?:
    | { full_name: string | null; location: string | null; avatar_url: string | null; language: string | null }
    | { full_name: string | null; location: string | null; avatar_url: string | null; language: string | null }[]
    | null;
};

function first<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * A single worker by profile id (the workers PK IS `profile_id`), with skill
 * and contact embeds. Returns `null` when missing or RLS-hidden.
 */
export async function fetchWorkerDetail(profileId: string): Promise<WorkerDetail | null> {
  try {
    const { data, error } = await getSupabase()
      .from('workers')
      .select(
        '*, worker_skills(skill_id), worker_contacts(phone), profiles!workers_profile_id_fkey(full_name, location, avatar_url, language)'
      )
      .eq('profile_id', profileId)
      .maybeSingle();
    if (error) throw toAppError(error);
    if (!data) return null;

    const row = data as unknown as Row;
    const profile = first(row.profiles);
    const contact = first(row.worker_contacts);
    return {
      profileId: row.profile_id,
      yearsExperience: row.years_experience,
      isAvailable: row.is_available,
      availabilityWindow: row.availability_window,
      preferredShift: row.preferred_shift,
      bio: row.bio,
      fullName: profile?.full_name ?? '',
      location: profile?.location ?? '',
      avatarUrl: profile?.avatar_url ?? null,
      language: profile?.language ?? null,
      skillIds: (row.worker_skills ?? []).map((entry) => entry.skill_id),
      phone: contact?.phone ?? null,
    };
  } catch (error) {
    throw toAppError(error);
  }
}