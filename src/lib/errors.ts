/**
 * Typed application errors.
 *
 * Every failure that crosses the data-layer boundary (services, hooks, form
 * validation) is an `AppError` with a machine-readable `code` so screens can
 * decide between showing field errors, a retry affordance, or a hard stop.
 * Unknown/unexpected failures are normalised by `toAppError()` rather than
 * leaking raw Supabase or fetch errors into the UI.
 */

export type AppErrorCode =
  | 'validation'
  | 'auth'
  | 'network'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'config';

export class AppError extends Error {
  readonly code: AppErrorCode;
  /** Per-field messages, keyed by input path (e.g. `email`, `salaryMax`). */
  readonly fields?: Record<string, string>;

  constructor(
    code: AppErrorCode,
    message: string,
    fields?: Record<string, string>,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
    this.fields = fields;
  }
}

/**
 * Thrown when the Supabase env vars are missing at runtime. Kept distinct
 * from other config problems so callers can show a setup hint instead of a
 * generic failure.
 */
export class ConfigError extends AppError {
  constructor(message: string) {
    super('config', message);
    this.name = 'ConfigError';
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/* ------------------------------------------------------------------ */
/* Shape sniffing for Supabase error objects.                          */
/* ------------------------------------------------------------------ */

type ErrorLike = Record<string, unknown>;

function asErrorLike(error: unknown): ErrorLike | null {
  return typeof error === 'object' && error !== null ? (error as ErrorLike) : null;
}

function readString(source: ErrorLike, key: string): string | undefined {
  const value = source[key];
  return typeof value === 'string' ? value : undefined;
}

function readStatus(source: ErrorLike): number | undefined {
  const value = source['status'];
  return typeof value === 'number' ? value : undefined;
}

function isPostgrestError(source: ErrorLike): boolean {
  // PostgrestError always carries `details` + `hint` alongside `code`.
  return typeof source['code'] === 'string' && 'details' in source && 'hint' in source;
}

function isAuthErrorName(name: string | undefined): boolean {
  return typeof name === 'string' && name.startsWith('Auth');
}

function mapPostgrestCode(code: string, status: number | undefined): AppErrorCode {
  switch (code) {
    case 'PGRST116': // `.single()` / `.single()`-style request matched 0 rows.
      return 'not_found';
    case 'PGRST301': // JWT expired / invalid.
      return 'auth';
    case '42501': // insufficient_privilege (RLS / grants).
      return 'forbidden';
    case '23505': // unique_violation.
    case '23503': // foreign_key_violation.
    case '409':
      return 'conflict';
    case '23502': // not_null_violation.
    case '23514': // check_violation (e.g. status enum).
    case '22P02': // invalid_text_representation.
    case '400':
    case '422':
      return 'validation';
    case '401':
      return 'auth';
    case '403':
      return 'forbidden';
    case '404':
      return 'not_found';
    default:
      break;
  }
  if (status !== undefined) return mapHttpStatus(status);
  // Unclassified server errors degrade to `network` so the UI at least
  // offers a retry instead of dead-ending.
  return 'network';
}

function mapHttpStatus(status: number): AppErrorCode {
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400 || status === 422) return 'validation';
  return 'network';
}

function looksLikeNetworkFailure(error: Error): boolean {
  const { name, message } = error;
  if (name === 'AuthRetryableFetchError' || name === 'FetchError') return true;
  if (name === 'TypeError' && /fetch|network request failed/i.test(message)) return true;
  return /network request failed|failed to fetch|websocket|load failed/i.test(message);
}

/**
 * Normalises anything thrown inside the data layer into an `AppError`.
 *
 * Mappings:
 * - `AppError` / `ConfigError` — returned unchanged.
 * - PostgrestError (`code` + `details` + `hint`) — SQLSTATE/PGRST codes map to
 *   `not_found` / `forbidden` / `conflict` / `validation` / `auth`.
 * - Supabase `AuthError` (name starts with "Auth") — `auth`, except fetch
 *   transport failures (`AuthRetryableFetchError`) which map to `network`.
 * - fetch/TypeError network failures — `network`.
 * - Anything else — `network` with the original message (retryable UX; the
 *   original error is preserved as `cause`).
 */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;

  const source = asErrorLike(error);

  if (source) {
    const code = readString(source, 'code');
    const status = readStatus(source);

    if (code !== undefined && isPostgrestError(source)) {
      const message = readString(source, 'message') ?? 'Database request failed.';
      return new AppError(mapPostgrestCode(code, status), message, undefined, { cause: error });
    }

    const name = readString(source, 'name');
    const message = readString(source, 'message') ?? 'Something went wrong.';

    if (isAuthErrorName(name)) {
      if (name === 'AuthRetryableFetchError') {
        return new AppError('network', 'Could not reach the server. Check your connection.', undefined, {
          cause: error,
        });
      }
      const mapped: AppErrorCode =
        status !== undefined && status === 403 ? 'forbidden' : 'auth';
      return new AppError(mapped, message, undefined, { cause: error });
    }
  }

  if (error instanceof Error) {
    if (looksLikeNetworkFailure(error)) {
      return new AppError('network', 'Could not reach the server. Check your connection.', undefined, {
        cause: error,
      });
    }
    const errorStatus = readStatus(error as unknown as ErrorLike);
    if (errorStatus !== undefined) {
      return new AppError(mapHttpStatus(errorStatus), error.message, undefined, { cause: error });
    }
    return new AppError('network', error.message, undefined, { cause: error });
  }

  return new AppError('network', 'Something went wrong. Please try again.', undefined, { cause: error });
}
