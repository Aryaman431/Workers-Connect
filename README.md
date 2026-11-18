# Worker Connect

A mobile hiring platform for the textile industry. Workers create a profile,
pick their skills, and browse and apply to jobs; employers post jobs, search
for workers, and manage applications. Matching is **rule-based and fully
explainable** — there is no AI or ML anywhere in the pipeline; the score is a
fixed weighted formula you can read in `src/services/matching.ts`.

Built with **Expo SDK 57** (Expo Router) + **Supabase** (Postgres, Auth,
Storage, Realtime).

## Tech stack

| Layer     | Choice |
|-----------|--------|
| App       | Expo SDK 57, React Native 0.86, React 19, Expo Router (file-based routes in `src/app/`) |
| Language  | TypeScript (`npm run typecheck`) |
| Backend   | Supabase — Postgres + Row Level Security, Auth (email/password), Storage, Realtime |
| Validation| Zod (`src/lib/validation.ts`) |
| State     | React Context for UI state (`src/state/AppContext.tsx`); server state via hooks |
| Tests     | Jest + jest-expo, pgTAP (`supabase/tests/`), jest-junit CI reports |
| Builds    | EAS Build / EAS Update (`eas.json`) |

## Features

- **Auth** — email/password sign-up and sign-in. Sign-up metadata (`role`,
  `full_name`, `phone`, `company_name`, `location`) is consumed by a DB trigger
  that creates the `profiles` (+ `workers`/`employers`) rows. Role is chosen
  once and can never be changed (`enforce_profile_role_immutable`).
- **Profiles** — worker profile (experience, bio, availability, location) and
  employer profile (company name, description, website, logo). Avatars and
  logos upload to Supabase Storage buckets (`avatars`, `company-logos`).
- **Skills** — fixed catalogue of 10 textile skills seeded by migration
  `0005_seed.sql` (sewing, cutting, dyeing, embroidery, machine operator,
  packing, quality check, ironing, finishing, fabric handling). Workers toggle
  their own skills; employers filter jobs/workers by them.
- **Jobs** — employers post/open/close jobs (salary, employment type,
  experience, vacancies, required skills, hiring contact). Open jobs are
  world-readable; applicants keep visibility of jobs they applied to.
- **Applications** — workers apply (with optional cover note), employers move
  them `pending → shortlisted → rejected/accepted`, workers withdraw. Column-
  and transition-level rules are enforced by a DB trigger on top of RLS. Only
  one live application per (job, worker).
- **Saved** — workers bookmark jobs (`saved_jobs`), employers bookmark
  workers (`saved_workers`); private to their owner.
- **Rule-based matching (explainable, weights sum to 100)**
  | Reason       | Weight | Rule |
  |--------------|--------|------|
  | skills       | 40     | `round(40 × matched / required)`; full 40 if the job requires no skills |
  | experience   | 25     | 25 if `yearsExperience >= minExperienceYears`, else 0 |
  | location     | 20     | exact (case-insensitive) match = 20; same first comma segment = 10; else 0 |
  | availability | 15     | 15 if available now, else 0 |

  Every result carries all four reason codes with a human-readable detail
  string, so both sides see *why* a score was earned. Hard filters run before
  scoring; ranking is score desc, then newest first (deterministic).
- **Notifications** — in-app inbox written **only by Postgres triggers**
  (`0004_notifications.sql`): application received, application status
  changed, job closed, job updated. Clients receive them over **Realtime**
  (the `notifications` table is added to the `supabase_realtime` publication
  by migration `0002_rls.sql`) with an automatic 60 s polling fallback and
  refetch on app foreground.
- **Reports** — users file abuse/quality reports (spam, fraud,
  inappropriate) against jobs, workers, or employers.

## Repository layout

```
src/
  app/          Expo Router screens (_layout.tsx defines navigators)
                index, onboarding, role, availability, job/[id], worker/[id],
                worker-tabs/ (home, skills, profile), employer-tabs/ (search, saved, account)
  components/   Shared UI (buttons, cards, glass surfaces, textile motifs)
  hooks/        Data hooks: useProfile, useJobs, useJob, useApplications,
                useSkills, useSaved, useNotifications, useWorkerSearch, useAsync
  lib/          supabase client (lazy, env-driven), types, validation (Zod),
                errors, format, constants
  services/     Supabase access layer: auth, profiles, jobs, applications,
                skills, saved, notifications, workers, storage, reports,
                matching (pure scoring), search, mappers
  state/        AppContext — UI-only state (role, selected skills, language)
  theme/        Colors, motion tokens
  data/         mockData.ts (skill catalogue mirror used by UI/tests)
supabase/
  migrations/   0001_schema → 0002_rls → 0003_triggers → 0004_notifications → 0005_seed
  tests/        rls_policies.test.sql (pgTAP, run with `supabase test db`)
  config.toml   local stack config (API :54321, DB :54322, Studio :54323)
docs/           Setup, deployment, architecture, testing guides (see below)
```

## Quick start

```bash
npm install
copy .env.example .env     # then fill in your Supabase URL + anon/publishable key
npx supabase link --project-ref <ref>
npx supabase db push
npx expo start             # open in Expo Go on the same Wi-Fi network
```

Full step-by-step instructions, including local Docker-based Supabase and the
first-run walkthrough: **[docs/SETUP.md](docs/SETUP.md)**.

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — local setup, migrations, first-run walkthrough
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — EAS builds (APK/AAB), OTA updates, env vars, release checklist
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — data flow, auth contract, RLS matrix, matching, notifications, testing stack
- [docs/TESTING.md](docs/TESTING.md) — test commands, CI report, pgTAP

## Useful scripts

| Command | Purpose |
|---------|---------|
| `npm start` / `npx expo start` | Start the Metro dev server |
| `npm run lint` | ESLint via `expo lint` |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm test` | Run the Jest suite once |
| `npm run test:watch` | Jest in watch mode |
| `npm run test:ci` | CI run: coverage + `test-results/junit.xml` |

## License

See [LICENSE](LICENSE).
