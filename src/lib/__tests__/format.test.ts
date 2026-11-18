/**
 * Pure formatter tests — deterministic output, injectable `now` so the
 * relative-time buckets never depend on wall-clock timing.
 */

import { formatExperience, formatSalary, initialsOf, timeAgo } from '../format';

describe('timeAgo', () => {
  const now = Date.parse('2026-11-18T12:00:00.000Z');

  test('renders "just now" under a minute', () => {
    expect(timeAgo('2026-11-18T11:59:30.000Z', now)).toBe('just now');
  });

  test('renders whole minutes below an hour', () => {
    expect(timeAgo('2026-11-18T11:55:00.000Z', now)).toBe('5m ago');
    expect(timeAgo('2026-11-18T11:00:30.000Z', now)).toBe('59m ago');
  });

  test('renders whole hours below a day', () => {
    expect(timeAgo('2026-11-18T09:00:00.000Z', now)).toBe('3h ago');
  });

  test('renders whole days below a week', () => {
    expect(timeAgo('2026-11-16T12:00:00.000Z', now)).toBe('2d ago');
  });

  test('renders an absolute UTC date at a week or more', () => {
    expect(timeAgo('2026-11-05T00:00:00.000Z', now)).toBe('5 Nov 2026');
    expect(timeAgo('2025-12-31T23:59:59.000Z', now)).toBe('31 Dec 2025');
  });

  test('renders "just now" for unparsable timestamps', () => {
    expect(timeAgo('not-a-date', now)).toBe('just now');
  });

  test('renders "just now" for future timestamps', () => {
    expect(timeAgo('2026-11-18T13:00:00.000Z', now)).toBe('just now');
  });
});

describe('formatSalary', () => {
  test('groups both bounds with an en dash and the period suffix', () => {
    expect(formatSalary(13000, 17000, 'month')).toBe('₹13,000–17,000 / month');
  });

  test('collapses equal bounds to a single amount', () => {
    expect(formatSalary(13000, 13000, 'day')).toBe('₹13,000 / day');
  });

  test('applies Indian digit grouping above a lakh', () => {
    expect(formatSalary(125000, 200000, 'month')).toBe('₹1,25,000–2,00,000 / month');
  });

  test('leaves sub-thousand amounts ungrouped', () => {
    expect(formatSalary(999, 1000, 'month')).toBe('₹999–1,000 / month');
  });
});

describe('initialsOf', () => {
  test('takes first + last initials for multi-word names', () => {
    expect(initialsOf('Ravi Kumar')).toBe('RK');
    expect(initialsOf('  anna  marie  ')).toBe('AM');
  });

  test('takes the first two letters for a single word', () => {
    expect(initialsOf('Pooja')).toBe('PO');
  });

  test('uppercases output', () => {
    expect(initialsOf('ravi kumar')).toBe('RK');
  });

  test('returns empty for blank input', () => {
    expect(initialsOf('')).toBe('');
    expect(initialsOf('   ')).toBe('');
  });
});

describe('formatExperience', () => {
  test('singularises exactly one year', () => {
    expect(formatExperience(1)).toBe('1 year');
  });

  test('pluralises everything else', () => {
    expect(formatExperience(0)).toBe('0 years');
    expect(formatExperience(5)).toBe('5 years');
  });
});
