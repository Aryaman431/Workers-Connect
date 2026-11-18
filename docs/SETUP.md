# Setup — Worker Connect

End-to-end guide to running the app locally. Commands are written for a
Windows shell (PowerShell/CMD); they are identical on macOS/Linux except
where noted. No AI services are involved — the backend is Supabase only.

## Prerequisites

- **Node.js 22+** (LTS recommended) and **npm** — check with `node -v`
- A **Supabase account** (free tier is fine): https://supabase.com/dashboard
- **Expo Go** on your phone (Play Store / App Store), on the **same Wi-Fi
  network** as your computer
- *(Local backend option only)* **Docker Desktop** running, plus the Supabase
  CLI (fetched on demand via `npx supabase ...`)

> This project has no `bun.lock`, so plain `npm`/`npx` is correct throughout.

## 1. Install dependencies

```bash
npm install
```

## 2. Create a Supabase project

1. Open the [Supabase dashboard](https://supabase.com/dashboard) → **New
   project**.
2. Pick an organization, name the project (e.g. `workersconnect`), set a
   database password, and choose a region close to you.
3. Wait for the project to finish provisioning.

You will need two values later (dashboard → **Project Settings → API**):

- **Project URL** → `EXPO_PUBLIC_SUPABASE_URL`
- **anon / publishable key** → `EXPO_PUBLIC_SUPABASE_ANON_KEY`
  (the modern *publishable* key works fine in this variable — `.env.example`
  says `YOUR_PUBLISHABLE_OR_ANON_KEY`)

## 3. Apply the database migrations

Migrations live in `supabase/migrations/` and run in order:

| File | Contents |
|------|----------|
| `20261118000001_0001_schema.sql` | Tables, constraints, indexes, `updated_at` triggers |
| `20261118000002_0002_rls.sql` | RLS on every table, helper functions, storage buckets, Realtime publication |
| `20261118000003_0003_triggers.sql` | `handle_new_user`, immutable-role and application-update triggers |
| `20261118000004_0004_notifications.sql` | `notify()` + the four notification triggers |
| `20261118000005_0005_seed.sql` | The 10-row skills catalogue (idempotent) |

### Option A — hosted project (recommended)

```bash
npx supabase link --project-ref <your-project-ref>   # ref = 20-char id in the dashboard URL / Project Settings → General
npx supabase db push                                 # applies all pending migrations
```

### Option B — local stack (Docker)

Start Docker Desktop (the daemon must be running), then:

```bash
npx supabase start        # boots Postgres 17, Studio, Auth, Realtime (prints API URL + keys)
npx supabase db reset     # applies every migration + seed to the local DB
npx supabase status       # shows the local URL and anon key
```

Local defaults (from `supabase/config.toml`): API `http://127.0.0.1:54321`,
DB `54322`, Studio `54323`, local SMTP email inbox `54324`. Local email
confirmations are captured by the local SMTP web interface instead of being
sent.

## 4. Verify the seed

After migrations, the `skills` table must contain exactly **10 rows**:
Sewing, Cutting, Dyeing, Embroidery, Machine Operator, Packing, Quality
Check, Ironing, Finishing, Fabric Handling. Check in the Supabase dashboard
SQL Editor:

```sql
select count(*) from skills;          -- expect 10
select id, label from skills order by sort_order;
```

`0005_seed.sql` is idempotent (`on conflict do update`), so re-running it is
safe.

## 5. Configure environment variables

```bash
copy .env.example .env        # macOS/Linux: cp .env.example .env
```

Then edit `.env`:

```
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

- Hosted: both values come from **Project Settings → API** in the Supabase
  dashboard.
- Local: use the URL and anon key printed by `npx supabase status` (e.g.
  `http://127.0.0.1:54321`). To reach the local stack **from a physical
  device**, replace `127.0.0.1` with your computer's LAN IP (`ipconfig` on
  Windows, look for IPv4 Address).

`.env` is git-ignored (only `.env.example` is tracked). The client reads
these as `EXPO_PUBLIC_*` — they are bundled into the app and are safe to
expose; RLS is what protects your data. Restart `npx expo start` after any
change so the new values are picked up.

## 6. Enable (and configure) email auth

In the Supabase dashboard: **Authentication → Providers → Email**.

- Email provider must be **enabled** (it is by default).
- For quick local testing, **disable “Confirm email”** — otherwise
  `signUp` returns a `session: null` and you must click the confirmation
  link first. (With the local stack, `enable_confirmations = false` is
  already the default in `supabase/config.toml`; confirmation emails are
  captured by the local SMTP inbox at port 54324 anyway.)
- For production, keep confirmation **on** and configure real SMTP
  (**Authentication → Emails → SMTP settings**) so users actually receive
  the email.

## 7. Realtime

Nothing to do manually: migration `0002_rls.sql` idempotently adds the
`notifications` table to the `supabase_realtime` publication, and Realtime
is enabled in `supabase/config.toml` for the local stack. The app subscribes
in `useNotifications` and transparently falls back to 60-second polling if
the channel errors.

## 8. Run the app

```bash
npx expo start
```

- Scan the QR code with **Expo Go** (Android) or the camera app (iOS).
- **Device and computer must be on the same Wi-Fi network.** By default the
  dev server is served over LAN (`npx expo start --localhost` restricts it to
  localhost, which a physical device cannot reach — see
  https://docs.expo.dev/more/expo-cli/#server-url and
  https://docs.expo.dev/get-started/start-developing/).
- Windows firewall: if the device cannot connect, allow Node.js through the
  firewall or use `npx expo start --tunnel` (requires
  `npm i -g @expo/ngrok`).

**Plain-HTTP (cleartext) note.** A *local* Supabase stack serves `http://`,
not `https://`. Expo's docs cover the dev-server URL behavior at
https://docs.expo.dev/more/expo-cli/#server-url. Android blocks cleartext
HTTP by default in apps you build yourself (development builds may need
`android:usesCleartextTraffic="true"` or a network-security config — see
https://docs.expo.dev/guides/local-app-development/). If your device cannot
reach a `http://` local stack, the simplest fix is to run the app against
your **hosted** Supabase project (`https://` URL in `.env`), which is the
recommended path for device testing. (We could not verify from Expo's
published docs that Expo Go itself exempts cleartext traffic, so we don't
claim it does.)

## 9. Quality gates

```bash
npm test            # Jest unit tests
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
```

Details and CI reporting: [TESTING.md](TESTING.md). RLS policy tests (pgTAP)
require the local Docker stack: `npx supabase test db`.

## First-run walkthrough

Use **two separate accounts** (sign out between them — role is immutable per
account).

### Worker flow

1. Launch the app → sign up as a **worker** (email, password, name, phone,
   location). The `handle_new_user` trigger creates your profile + worker row.
2. On the skills screen, pick your textile skills (the 10 seeded entries) —
   these drive your job matches.
3. Set availability, then browse **Jobs** on the home tab. Each job shows an
   explainable match score (skills / experience / location / availability).
4. Open a job → **Apply** (optional cover note). Save jobs with the bookmark
   for later. Watch the notifications inbox — status changes arrive there.

### Employer flow

1. Sign out, then sign up as an **employer** (name, company name, location).
2. Post a job: title, description, location, salary, employment type,
   experience, vacancies, required skills, hiring contact.
3. Open the job → **Applicants** view: applications appear with their match
   scores and reasons; move candidates to shortlisted/accepted/rejected.
4. Each transition notifies the worker (DB trigger → Realtime); each new
   application notifies you the same way. Use **Search** to find workers and
   **Saved** to bookmark them.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `ConfigError: Supabase is not configured` | `.env` missing or empty — fill both `EXPO_PUBLIC_SUPABASE_*` values and restart Expo |
| Empty lists, no errors | RLS is default-deny: migrations not applied, or you're querying with the wrong role — run `npx supabase db push` and re-check |
| Sign-up returns `session: null` | “Confirm email” is on — confirm the address or disable it (step 6) |
| Device can't reach dev server | Same Wi-Fi? Firewall? Use your LAN IP for the Supabase URL, or `--tunnel` |
| Skills screen empty | Seed not applied — run the check in step 4 |
