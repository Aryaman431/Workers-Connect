/**
 * Reporting abuse (profiles / jobs / applications).
 */

import { toAppError } from '../lib/errors';
import { parseOrThrow, reportSchema, type ReportFormInput } from '../lib/validation';
import { getSupabase } from '../lib/supabase';
import type { ReportRow } from '../lib/types';
import { requireUserId } from './auth.service';

/** Validates + inserts a report attributed to the signed-in user. */
export async function createReport(input: ReportFormInput): Promise<string> {
  const parsed = parseOrThrow(reportSchema, input);
  try {
    const reporterId = await requireUserId();
    const { data, error } = await getSupabase()
      .from('reports')
      .insert({
        reporter_id: reporterId,
        target_type: parsed.targetType,
        target_id: parsed.targetId,
        reason: parsed.reason,
        details: parsed.details ?? null,
      })
      .select('id')
      .single();
    if (error) throw toAppError(error);
    return (data as ReportRow).id;
  } catch (error) {
    throw toAppError(error);
  }
}
