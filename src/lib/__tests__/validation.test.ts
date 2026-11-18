/**
 * Schema tests for every write the client performs, plus the parse helpers
 * that turn zod failures into form-friendly `AppError('validation')`.
 */

import { AppError } from '../errors';
import {
  applicationSchema,
  fieldsFromIssues,
  jobSchema,
  parseOrThrow,
  phoneSchema,
  reportSchema,
  signInSchema,
  signUpSchema,
} from '../validation';

describe('phoneSchema', () => {
  test('accepts common phone formats', () => {
    expect(phoneSchema.safeParse('9876543210').success).toBe(true);
    expect(phoneSchema.safeParse('+91 98765 43210').success).toBe(true);
    expect(phoneSchema.safeParse('+91-98765-43210').success).toBe(true);
  });

  test('rejects non-phones', () => {
    expect(phoneSchema.safeParse('abc').success).toBe(false);
    expect(phoneSchema.safeParse('123').success).toBe(false);
    expect(phoneSchema.safeParse('').success).toBe(false);
  });
});

describe('fieldsFromIssues', () => {
  test('keys issues by dotted path, first issue per path wins', () => {
    const fields = fieldsFromIssues([
      { path: ['email'], message: 'first' },
      { path: ['email'], message: 'second' },
      { path: ['salary', 'max'], message: 'nested' },
      { path: [], message: 'root' },
    ]);
    expect(fields).toEqual({ email: 'first', 'salary.max': 'nested', _: 'root' });
  });
});

describe('parseOrThrow', () => {
  test('returns parsed data on success', () => {
    expect(parseOrThrow(signInSchema, { email: 'a@b.co', password: 'x' })).toEqual({
      email: 'a@b.co',
      password: 'x',
    });
  });

  test('throws AppError(code=validation) with per-field messages', () => {
    let thrown: unknown;
    try {
      parseOrThrow(signInSchema, { email: 'nope', password: '' });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AppError);
    const appError = thrown as AppError;
    expect(appError.code).toBe('validation');
    expect(appError.fields?.email).toBeTruthy();
    expect(appError.fields?.password).toBeTruthy();
  });
});

describe('signUpSchema', () => {
  const base = { email: 'user@example.com', password: 'secret123', fullName: 'Ravi Kumar' };

  test('worker without a phone fails on the phone path', () => {
    const result = signUpSchema.safeParse({ ...base, role: 'worker' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = fieldsFromIssues(result.error.issues);
      expect(fields['phone']).toBe('Phone number is required for workers');
    }
  });

  test('employer without a company name fails on the companyName path', () => {
    const result = signUpSchema.safeParse({ ...base, role: 'employer' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = fieldsFromIssues(result.error.issues);
      expect(fields['companyName']).toBe('Company name is required for employers');
    }
  });

  test('worker with a phone parses', () => {
    const result = signUpSchema.safeParse({ ...base, role: 'worker', phone: '9876543210' });
    expect(result.success).toBe(true);
  });

  test('employer with a company name parses', () => {
    const result = signUpSchema.safeParse({
      ...base,
      role: 'employer',
      companyName: 'Textiles Pvt Ltd',
    });
    expect(result.success).toBe(true);
  });

  test('trims fullName and rejects too-short names', () => {
    const ok = signUpSchema.safeParse({
      ...base,
      fullName: '  Ravi Kumar  ',
      role: 'employer',
      companyName: 'Textiles Pvt Ltd',
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.fullName).toBe('Ravi Kumar');

    const tooShort = signUpSchema.safeParse({ ...base, fullName: ' A ', role: 'employer', companyName: 'Textiles Pvt Ltd' });
    expect(tooShort.success).toBe(false);
  });
});

describe('signInSchema', () => {
  test('requires a real email and a non-empty password', () => {
    expect(signInSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(signInSchema.safeParse({ email: 'nope', password: 'x' }).success).toBe(false);
    expect(signInSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});

function validJobInput() {
  return {
    title: 'Machine Operator',
    description: 'Operate and monitor the packing line machines on the day shift.',
    location: 'Deoghar, Jharkhand',
    salaryMin: 13000,
    salaryMax: 17000,
    salaryPeriod: 'month' as const,
    employmentType: 'full_time' as const,
    minExperienceYears: 2,
    vacancies: 4,
    responsibilities: ['Operate packing line', 'Log output'],
    skillIds: ['s1', 's2'],
    contactName: 'Sunita Devi',
    contactPhone: '9876543210',
  };
}

describe('jobSchema', () => {
  test('accepts a fully valid job', () => {
    const result = jobSchema.safeParse(validJobInput());
    expect(result.success).toBe(true);
  });

  test('rejects salaryMax below salaryMin on the salaryMax path', () => {
    const result = jobSchema.safeParse({ ...validJobInput(), salaryMin: 20000, salaryMax: 10000 });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = fieldsFromIssues(result.error.issues);
      expect(fields['salaryMax']).toBe('Maximum salary must be at least the minimum salary');
    }
  });

  test('rejects titles under 3 characters', () => {
    const result = jobSchema.safeParse({ ...validJobInput(), title: 'ab' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldsFromIssues(result.error.issues)['title']).toBeTruthy();
    }
  });

  test('requires at least one skill', () => {
    const result = jobSchema.safeParse({ ...validJobInput(), skillIds: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldsFromIssues(result.error.issues)['skillIds']).toBeTruthy();
    }
  });

  test('treats workingHours and shiftName as optional', () => {
    expect(jobSchema.safeParse({ ...validJobInput(), workingHours: 8, shiftName: 'Day shift' }).success).toBe(true);
  });

  test('rejects out-of-range working hours', () => {
    const result = jobSchema.safeParse({ ...validJobInput(), workingHours: 61 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldsFromIssues(result.error.issues)['workingHours']).toBeTruthy();
    }
  });
});

describe('applicationSchema', () => {
  test('accepts an omitted cover note', () => {
    expect(applicationSchema.safeParse({}).success).toBe(true);
  });

  test('rejects cover notes over 500 characters', () => {
    const result = applicationSchema.safeParse({ coverNote: 'x'.repeat(501) });
    expect(result.success).toBe(false);
  });
});

describe('reportSchema', () => {
  const base = { targetType: 'worker', targetId: 'p1', reason: 'spam' };

  test('accepts a minimal report', () => {
    expect(reportSchema.safeParse(base).success).toBe(true);
  });

  test('requires a reason', () => {
    const result = reportSchema.safeParse({ ...base, reason: '   ' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldsFromIssues(result.error.issues)['reason']).toBeTruthy();
    }
  });

  test('rejects details over 1000 characters', () => {
    expect(reportSchema.safeParse({ ...base, details: 'x'.repeat(1001) }).success).toBe(false);
  });
});
