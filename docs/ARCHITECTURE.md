# Architecture — Worker Connect

Concise map of how the app is put together. Expo SDK 57 + Supabase; no AI
components — every score, filter, and notification is deterministic code or
SQL.

## Data flow

```
screens (src/app/*)          Expo Router file-based routes; render UI, no data access directly
    │  uses
    ▼
hooks (src/hooks/*)          useProfile, useJobs, useJob, useApplications, useSkills,
    │                        useSaved, useNotifications, useWorkerSearch, useAsync
    │  calls                 — loading/error/refresh state, optimistic updates
    ▼
services (src/services/*)    thin Supabase access layer (*.service.ts) + pure logic
    │                        (matching.ts, search.ts — no I/O, unit-tested)
    ▼
src/lib/supabase.ts          lazy getSupabase() client; env-driven, AppState auto-refresh toggle
    │
    ▼
Supabase                     PostgREST (tables + RLS), Auth, Storage, Realtime
```

- **Server state lives in hooks**, not a global store. `src/state/AppContext.tsx`
  (`AppProvider`) holds *UI-only* state: role, selected skills, availability,
  saved ids, language, mock “speak” feedback. It is not auth or data state.
- Services never touch React; hooks never build queries inline — they call
  services. Pure modules (`services/matching.ts`, `services/search.ts`) are
  import-safe for tests.
- Validation: Zod schemas in `src/lib/validation.ts`, parsed at service
  boundaries (`parseOrThrow`). Errors are normalized to `AppError`
  (`src/lib/errors.ts`), including the `config` error thrown when
  `EXPO_PUBLIC_SUPABASE_*` are missing.

## Auth contract

There is **no `AuthProvider` React context** — auth is a plain service module,
`src/services/auth.service.ts`, and screens/hooks consume it directly:

| Function | Contract |
|----------|----------|
| `signUp(input)` | Zod-validated; sends `role`, `full_name`, `phone`, `company_name`, `location` as auth metadata. The DB trigger `handle_new_user()` (migration `0003`) reads it and creates `profiles` (+ `workers`/`employers`). Returns `{ user, session }` — `session` is `null` while email confirmation is required. |
| `signIn(input)` | Email + password → `Session \| null`. |
| `signOut()` | Ends the Supabase session. |
| `getSession()` | Current `Session` or `null`. |
| `onAuthStateChange(cb)` | Subscribes to Supabase auth events; returns an unsubscribe function. |
| `requireUserId()` | Resolves the signed-in user id or throws `AppError('auth')` — every write-path service uses it. |

Client behavior (`src/lib/supabase.ts`): sessions persist via
`expo-sqlite`'s `localStorage`; `detectSessionInUrl: false` (mobile has no
URL session); token auto-refresh runs only while the app is foregrounded
(AppState listener). The client is created lazily so missing env vars fail at
first *call* with a typed `ConfigError`, not at import time.

Role rules enforced in the database: role is nullable until chosen, may be
set exactly once (`null → worker|employer`), and is immutable thereafter
(`enforce_profile_role_immutable`, migration `0003`).

## RLS model (summary)

RLS is enabled on **every** table (migration `0002_rls.sql`); no policy = no
access. The migration adds no policies scoped `to anon` (the only
public-read carve-out is the storage policy for `avatars`/`company-logos`,
required by spec). Helper predicates (`is_employer()`, `is_worker()`,
`employer_owns_job()`, `can_view_worker_contact()`, `can_view_job_contact()`)
are `SECURITY DEFINER` with `search_path = public`.

| Table | Who can … |
|-------|-----------|
| `profiles` | **select** everyone; **update/delete** own row; no client INSERT — rows are created by the `handle_new_user` trigger |
| `workers` | **select** everyone; **insert/update** own (`profile_id = auth.uid()`) |
| `employers` | **select** everyone; **insert** own *and only if* profile role is `employer`; **update** own |
| `skills` | **select** everyone; INSERT/UPDATE/DELETE **revoked** from anon+authenticated (seed-only) |
| `worker_skills` | **select** everyone; **insert/update/delete** own rows |
| `jobs` | **select** open jobs + own jobs (incl. closed) + jobs you applied to; **insert** as employer for self; **update** own; **no delete** (close instead) |
| `job_skills` | **select** everyone; **insert/delete** only for the job's employer |
| `job_contacts` | **see gating rules below**; **insert/update** only the job's employer |
| `applications` | **select** worker + employer-of-the-job; **insert** as worker onto *open* jobs; **update** by either party (row shape constrained by the `enforce_application_update` trigger, below); no DELETE (withdraw = status change) |
| `saved_jobs` | **select/insert/delete** only the owning worker |
| `saved_workers` | **select/insert/delete** only the owning employer |
| `notifications` | **select/update/delete** own; INSERT **revoked** from clients — rows come only from `SECURITY DEFINER` triggers |
| `reports` | **insert/select** rows where `reporter_id = auth.uid()`; no update/delete |
| Storage (`avatars`, `company-logos` buckets, created by migration `0002`) | **select** public; **insert/update/delete** only inside the caller's own folder `/<auth.uid()>/...` |

### Contact-info gating rules

- **Worker phone** (`worker_contacts`): visible to the worker themselves
  **or** to an employer who has **at least one application from that worker
  on one of the employer's jobs** (`can_view_worker_contact`). Nobody else —
  including employers with no applications — can read it.
- **Job hiring contact** (`job_contacts`): visible to the job's employer
  **and to any signed-in worker** (`can_view_job_contact`), so workers can
  evaluate/apply; anonymous users cannot.

Trigger-level rules that sit *on top of* RLS (RLS decides **who**, these
decide **what** — migration `0003`):

- Applications: the worker may only set `status → withdrawn` (and edit
  `cover_note` while `pending`); the employer may only move
  `pending|shortlisted|accepted → shortlisted|rejected|accepted` and cannot
  change any other column; `match_score` is worker/employer-locked (written
  at insert time).

## Matching rules

Pure, deterministic module: `src/services/matching.ts`. **No AI/ML — the
weights table IS the algorithm.**

| Reason code | Weight | Rule | Detail string |
|-------------|--------|------|---------------|
| `skills` | **40** | `round(40 × |matched| / |job required|)`; job with no required skills awards the full 40 | “3 of 4 skills matched” / “No skills required” |
| `experience` | **25** | 25 when `yearsExperience >= minExperienceYears` (equal passes), else 0 | “4 yrs meets 3+ required” |
| `location` | **20** | exact lower(trim) equality → 20; same first comma segment → 10; else 0 | “Same city (Deoghar)” / “Same district (…)” |
| `availability` | **15** | 15 when `isAvailable`, else 0 | “Available now” / “Not available” |

- `reasons` always contains all four codes in that fixed order; `score` is
  the sum (0–100). Hard filters (skills AND-semantics, location substring,
  min salary, employment type, query text, excluded job ids) run **before**
  scoring and never alter reasons; `minScore` runs after.
- Ranking: score desc, then `createdAt` desc for jobs (stable sort ⇒
  deterministic output); workers sort by score only.
- Job-less worker search (`rankWorkers(workers, null, filters)`) scores the
  `skillIds` filter only (full 40 when no filter); the other three reasons
  return 0 with neutral details.
- Scores are persisted onto applications at insert time
  (`applications.match_score`, `applications.match_reasons` jsonb).

## Notification flow

Entirely Postgres-driven (migration `0004_notifications.sql`):

```
event table                     trigger (AFTER)              row written for
────────────────────────────────────────────────────────────────────────────
applications INSERT             notify_application_insert     job's employer  (type: application_received)
applications UPDATE (status ≠)  notify_application_status     the applicant   (type: application_status)
jobs UPDATE open → closed       notify_job_closed             every applicant (type: job_closed)
jobs UPDATE title/salary/       notify_job_updated            every applicant (type: job_updated)
  vacancies changed (open job)
```

1. Each trigger calls `notify()`, a `SECURITY DEFINER` helper whose EXECUTE
   is **revoked from anon/authenticated** — clients cannot fabricate
   notifications (they have no INSERT policy either).
2. Migration `0002_rls.sql` idempotently adds `notifications` to the
   `supabase_realtime` publication.
3. `useNotifications` subscribes to inserts for the signed-in profile,
   prepends new rows optimistically, and marks read via service calls. If the
   channel errors (`CHANNEL_ERROR`/`TIMED_OUT`), it falls back to **polling
   every 60 s**, and always refetches when the app returns to the foreground.

## Testing stack

| Layer | Tool | Where |
|-------|------|-------|
| Unit/component | **Jest + jest-expo** (preset in `package.json`), React Native Testing Library v14, reanimated/worklets mocks | `jest.setup.ts`; tests in `src/**/__tests__/` (validation, format, smoke, matching) |
| DB / RLS | **pgTAP** — `supabase/tests/rls_policies.test.sql` (13 assertions; runs inside a rolled-back transaction, impersonating users via JWT claim sets) | Requires the local Docker stack: `npx supabase test db` |
| CI report | jest-junit → `test-results/junit.xml` + coverage → `coverage/` | `npm run test:ci` |
| E2E (Maestro) | **Not present** — no `.maestro/` directory exists at the time of writing | — |

Commands and report locations: [TESTING.md](TESTING.md).
