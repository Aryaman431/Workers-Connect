/**
 * Label maps and small option lists shared by screens, mappers and hooks.
 * Keys mirror the DB enum values exactly.
 */

import type { ApplicationStatus, EmploymentType, Language, NotificationType } from './types';

/** Languages offered in the account UI (mirrors mockData's `languages`). */
export const LANGUAGES: readonly { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'kn', label: 'ಕನ್ನಡ' },
] as const;

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी',
  kn: 'ಕನ್ನಡ',
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full time',
  part_time: 'Part time',
  contract: 'Contract',
  daily: 'Daily wage',
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending: 'Pending',
  shortlisted: 'Shortlisted',
  rejected: 'Rejected',
  accepted: 'Accepted',
  withdrawn: 'Withdrawn',
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  application_received: 'New application',
  application_status: 'Application update',
  job_closed: 'Job closed',
  job_updated: 'Job updated',
};
