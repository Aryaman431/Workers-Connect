/**
 * Zod schemas for every write the client performs, plus parse helpers that
 * turn failures into `AppError('validation', { fields })` so forms can map
 * messages straight onto inputs.
 *
 * Zod v4 is installed (4.6.7) — this file uses the v4 API (`z.email()`,
 * `ctx.addIssue({ code: 'custom' })`, `error.issues`).
 */

import { z } from 'zod';

import { AppError } from './errors';

/** E.164-ish: optional `+`, digits with spaces/dashes, 7–18 total digits. */
export const PHONE_REGEX = /^\+?[0-9][0-9 -]{6,17}$/;

export const phoneSchema = z
  .string()
  .regex(PHONE_REGEX, 'Enter a valid phone number, e.g. +91 98765 43210');

/** Flattens zod issues into `{ path: message }` (first issue per path wins). */
export function fieldsFromIssues(issues: readonly { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || '_';
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}

/**
 * Parses `value` or throws `AppError('validation', ...)`.
 * The error's `fields` are keyed by input path (e.g. `email`, `salaryMax`).
 */
export function parseOrThrow<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError(
    'validation',
    'Please fix the highlighted fields.',
    fieldsFromIssues(result.error.issues),
    { cause: result.error }
  );
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export const signUpSchema = z
  .object({
    email: z.email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password is too long'),
    fullName: z.string().trim().min(2, 'Enter your full name').max(80, 'Name must be 80 characters or fewer'),
    role: z.enum(['worker', 'employer']),
    phone: phoneSchema.optional(),
    companyName: z.string().trim().min(2, 'Enter the company name').max(80, 'Company name is too long').optional(),
    location: z.string().trim().max(120, 'Location must be 120 characters or fewer').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role === 'worker' && value.phone === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'Phone number is required for workers',
      });
    }
    if (value.role === 'employer' && value.companyName === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['companyName'],
        message: 'Company name is required for employers',
      });
    }
  });

export type SignUpInput = z.input<typeof signUpSchema>;

export const signInSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

export type SignInInput = z.input<typeof signInSchema>;

/* ------------------------------------------------------------------ */
/* Worker profile                                                      */
/* ------------------------------------------------------------------ */

export const workerProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80, 'Name must be 80 characters or fewer'),
  phone: phoneSchema,
  location: z.string().trim().min(1, 'Enter your location').max(120, 'Location must be 120 characters or fewer'),
  yearsExperience: z
    .number()
    .int('Experience must be a whole number of years')
    .min(0, 'Experience cannot be negative')
    .max(50, 'Experience must be 50 years or fewer'),
  bio: z.string().max(500, 'Bio must be 500 characters or fewer').optional(),
  preferredShift: z.string().trim().max(60, 'Preferred shift must be 60 characters or fewer').optional(),
});

export type WorkerProfileInput = z.input<typeof workerProfileSchema>;

export const availabilitySchema = z.object({
  isAvailable: z.boolean(),
  availabilityWindow: z.enum(['today', 'week']),
});

export type AvailabilityInput = z.input<typeof availabilitySchema>;

/* ------------------------------------------------------------------ */
/* Job posting                                                         */
/* ------------------------------------------------------------------ */

export const jobSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(90, 'Title must be 90 characters or fewer'),
    description: z
      .string()
      .trim()
      .min(20, 'Description must be at least 20 characters')
      .max(4000, 'Description must be 4000 characters or fewer'),
    location: z.string().trim().min(2, 'Location must be at least 2 characters').max(120, 'Location must be 120 characters or fewer'),
    salaryMin: z.number().min(1, 'Minimum salary must be at least 1'),
    salaryMax: z.number().min(1, 'Maximum salary must be at least 1'),
    salaryPeriod: z.enum(['month', 'day']),
    employmentType: z.enum(['full_time', 'part_time', 'contract', 'daily']),
    minExperienceYears: z
      .number()
      .int('Experience must be a whole number of years')
      .min(0, 'Experience cannot be negative')
      .max(50, 'Experience must be 50 years or fewer'),
    vacancies: z.number().int('Vacancies must be a whole number').min(1, 'At least 1 vacancy').max(1000, 'Vacancies must be 1000 or fewer'),
    workingHours: z.number().min(0, 'Working hours cannot be negative').max(60, 'Working hours must be 60 or fewer').optional(),
    shiftName: z.string().trim().max(60, 'Shift name must be 60 characters or fewer').optional(),
    responsibilities: z
      .array(z.string().trim().min(1, 'Responsibilities cannot be empty').max(200, 'Each responsibility must be 200 characters or fewer'))
      .max(20, 'Up to 20 responsibilities'),
    skillIds: z.array(z.string().min(1)).min(1, 'Pick at least one required skill'),
    contactName: z.string().trim().min(2, 'Contact name must be at least 2 characters').max(80, 'Contact name is too long'),
    contactPhone: phoneSchema,
    contactTitle: z.string().trim().max(80, 'Contact title is too long').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.salaryMax < value.salaryMin) {
      ctx.addIssue({
        code: 'custom',
        path: ['salaryMax'],
        message: 'Maximum salary must be at least the minimum salary',
      });
    }
  });

export type JobInput = z.input<typeof jobSchema>;

export const applicationSchema = z.object({
  coverNote: z.string().max(500, 'Cover note must be 500 characters or fewer').optional(),
});

export type ApplicationInput = z.input<typeof applicationSchema>;

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

export const reportSchema = z.object({
  targetType: z.string().trim().min(1, 'Pick what you are reporting').max(40, 'Target type is too long'),
  targetId: z.string().trim().min(1, 'Missing report target'),
  reason: z.string().trim().min(1, 'Pick a reason').max(120, 'Reason must be 120 characters or fewer'),
  details: z.string().max(1000, 'Details must be 1000 characters or fewer').optional(),
});

export type ReportFormInput = z.input<typeof reportSchema>;
