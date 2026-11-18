/**
 * Avatar / company-logo uploads to Supabase Storage.
 *
 * Buckets: `avatars` (keyed by user id) and `company-logos`. Images are
 * fetched as an ArrayBuffer before upload (the pattern from Supabase's
 * Expo guide — `fetch(uri)` resolves `file://`/content URIs handed over by
 * the image picker) and uploaded as JPEG. Upload failures surface as
 * `AppError('network')`; missing env config keeps its `config` code.
 */

import { AppError, isAppError, toAppError } from '../lib/errors';
import { getSupabase } from '../lib/supabase';
import { requireUserId } from './auth.service';

async function uploadImage(bucket: string, uri: string): Promise<string> {
  try {
    const userId = await requireUserId();
    const sb = getSupabase();
    const path = `${userId}/${Date.now()}.jpg`;

    const buffer = await fetch(uri).then((response) => response.arrayBuffer());

    const { error } = await sb.storage.from(bucket).upload(path, buffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) throw new AppError('network', `Upload failed: ${error.message}`, undefined, { cause: error });

    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    if (!data?.publicUrl) {
      throw new AppError('network', 'Upload succeeded but no public URL was returned.');
    }
    return data.publicUrl;
  } catch (error) {
    if (isAppError(error)) throw error;
    const mapped = toAppError(error);
    throw new AppError('network', mapped.message, undefined, { cause: error });
  }
}

/** Uploads the picked image to `avatars` and returns its public URL. */
export async function uploadAvatar(uri: string): Promise<string> {
  return uploadImage('avatars', uri);
}

/** Uploads the picked image to `company-logos` and returns its public URL. */
export async function uploadCompanyLogo(uri: string): Promise<string> {
  return uploadImage('company-logos', uri);
}
