/**
 * Small pure formatters. No React, no i18n runtime — every function is
 * deterministic (Indian digit grouping is implemented by hand so output does
 * not depend on the device's Intl/locale data).
 */

import type { SalaryPeriod } from './types';

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * Relative time for feed rows:
 * `'just now'` (< 60s) → `'5m ago'` (< 60m) → `'3h ago'` (< 24h) →
 * `'2d ago'` (< 7d) → absolute `'5 Jan 2026'` beyond a week.
 *
 * `now` is injectable for tests; it defaults to `Date.now()`.
 * Unparsable or future timestamps render as `'just now'`.
 */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'just now';

  const diff = Math.max(0, now - then);
  if (diff < MINUTE * 1000) return 'just now';
  if (diff < HOUR * 1000) return `${Math.floor(diff / (MINUTE * 1000))}m ago`;
  if (diff < DAY * 1000) return `${Math.floor(diff / (HOUR * 1000))}h ago`;
  if (diff < WEEK * 1000) return `${Math.floor(diff / (DAY * 1000))}d ago`;

  const date = new Date(then);
  return `${date.getUTCDate()} ${MONTH_ABBR[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Indian digit grouping without Intl: 13000 → `13,000`, 125000 → `1,25,000`. */
function groupIndian(value: number): string {
  const digits = String(Math.round(value));
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${lastThree}`;
}

/**
 * `'₹13,000–17,000 / month'` (en dash between bounds). When both bounds are
 * equal only one amount is shown: `'₹13,000 / day'`.
 */
export function formatSalary(min: number, max: number, period: SalaryPeriod): string {
  const suffix = ` / ${period}`;
  const low = groupIndian(min);
  const high = groupIndian(max);
  if (min === max) return `₹${low}${suffix}`;
  return `₹${low}–${high}${suffix}`;
}

/**
 * Avatar initials: first + last word initials for multi-word names
 * (`'Ravi Kumar'` → `'RK'`), first two letters for a single word
 * (`'Pooja'` → `'PO'`), `''` when empty.
 */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** `'1 year'` / `'5 years'` — plain duration label. */
export function formatExperience(years: number): string {
  return `${years} ${years === 1 ? 'year' : 'years'}`;
}
