# Deployment — Worker Connect

How to ship Worker Connect with **EAS** (Expo Application Services). All
commands are Windows-friendly (PowerShell/CMD); on macOS/Linux they are
identical. This project is an npm project (no `bun.lock`), so `npx`/`npm`
are used throughout.

## 1. One-time EAS setup

```bash
npm install -g eas-cli        # or skip this and prefix every command with `npx eas-cli@latest`
eas login                     # Expo account credentials
eas build:configure           # safe to re-run; eas.json already exists and will be kept/merged
```

`app.json` already carries the EAS project id
(`extra.eas.projectId = 45a0c67f-728b-4e34-9799-6dee72fe86cc`,
slug `workersConnect`), so `build:configure` links to the existing project
rather than creating a new one.

### Build profiles (already configured in `eas.json`)

| Profile | Settings | Output | Use for |
|---------|----------|--------|---------|
| `development` | `developmentClient: true`, `distribution: internal` | Dev-client APK | Testing native modules with `npx expo start` |
| `preview` | `distribution: internal` | **APK** | Side-loading onto real devices / sharing with testers |
| `production` | `autoIncrement: true`, appVersionSource `remote` | **AAB** (Android default) | Google Play submission |

Notes:

- `distribution: "internal"` on `preview` is what makes EAS emit an **APK**
  (per https://docs.expo.dev/build-reference/apk/ — APK is also produced when
  `android.buildType` is `apk` or `developmentClient` is true; the default
  format otherwise is the AAB).
- `appVersionSource: "remote"` + `autoIncrement` on `production` means EAS
  tracks/increments `buildNumber`/`versionCode` server-side.
- `eas.json` also defines a `submit.production` profile (currently empty
  defaults) for `eas submit`.
- CLI minimum: `>= 24.8.0` (declared in `eas.json`).

## 2. Environment variables

The app reads `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` at **build time** — a local `.env` is *not*
sent to EAS builds. Set them for EAS in one of two ways:

**Dashboard (recommended):** https://expo.dev → your project →
**Environment variables** → add both names for the environments you need
(Development / Preview / Production). Both values are public/bundled, so use
the *publishable/anon* key — never the service-role key.

**CLI:**

```bash
eas env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR_PROJECT.supabase.co --visibility plaintext --environment production --environment preview
eas env:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <publishable-or-anon-key> --visibility plaintext --environment production --environment preview
```

(If a build profile sets `"environment": "..."`, EAS pulls variables from
that environment automatically; otherwise variables marked for all
environments apply.)

Expo's Supabase guide covers the same workflow:
https://docs.expo.dev/guides/using-supabase/

## 3. Hosted database migrations

EAS builds never touch the database. Push migrations to your **hosted**
Supabase project before releasing:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

This applies, in order: schema → RLS → triggers → notification triggers →
skills seed (10 rows). Verify in the dashboard SQL editor
`select count(*) from skills;` → 10.

## 4. Android builds

### APK (install on any device) — `preview` profile

```bash
npx eas-cli build -p android --profile preview
```

When it finishes:

1. Open the build URL printed in the terminal (or from the dashboard's
   Builds page).
2. **On-device:** open the URL on the phone (email it to yourself, scan a QR,
   etc.), download the `.apk`, allow “install from unknown sources” if
   prompted, and run it.
3. **Via adb:** download the APK, then
   `adb install path\to\app.apk`.
4. **Emulator:** the CLI offers to download and install it — press `Y`, or
   later run `npx eas-cli build:run -p android`.

Reference: https://docs.expo.dev/build-reference/apk/

### AAB (Google Play) — `production` profile

```bash
npx eas-cli build -p android --profile production
```

Produces an `.aab` for Play Console upload (Play requires AAB). You can also
let EAS handle submission: `eas submit -p android` (requires Play service
account credentials).

### iOS

```bash
npx eas-cli build -p ios --profile production
```

Requires an Apple Developer account; `eas submit -p ios` uploads to Test
Flight/App Store. iOS credentials are managed by EAS on first build.

Docs: https://docs.expo.dev/build/introduction/

## 5. Over-the-air (OTA) updates

JS-only changes (React/TS, assets referenced from JS) ship instantly without
a rebuild:

```bash
npx eas-cli update --branch production --message "fix: job list refresh"
```

- `eas.json` defines no `update` section yet, so pass `--branch` (or create a
  matching branch/channel when prompted). Common pattern: one branch per
  build channel (`production`, `preview`).
- Updates **cannot** change native code, config plugins, `app.json` native
  fields, or add native modules — those need a new `eas build`. Because this
  app's native surface is small (expo-router, expo-sqlite, fonts, gradients),
  most changes are OTA-safe, but rebuild after any dependency change that
  alters native code.
- Only devices on the same runtime (same app binary family) receive the
  update.

Docs: https://docs.expo.dev/eas-update/introduction/

## 6. Release checklist

Before you tag a release:

- [ ] **Migrations applied** to the hosted Supabase project
      (`npx supabase db push`) and seed verified: `select count(*) from skills` → 10.
- [ ] **Environment variables set in EAS** for the target environment(s):
      `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable
      key) — and the same values are correct in local `.env` for dev.
- [ ] **RLS verified**: every table in `public` has RLS enabled and only the
      intended policies (migration `0002_rls.sql` does this, but confirm on
      the live project — Supabase dashboard → Database → Tables → RLS
      enabled, policies listed). Run the pgTAP suite against a local stack:
      `npx supabase test db` (file: `supabase/tests/rls_policies.test.sql`).
      Quick smoke test: sign in as a fresh user and confirm you cannot read
      other users' `worker_contacts`, `saved_*`, or `notifications` rows.
- [ ] **Auth config**: Email provider enabled; “Confirm email” **on** for
      production with working SMTP (**Authentication → Emails**), or
      deliberately off for a demo. Password reset flow tested.
- [ ] **Storage buckets**: `avatars` and `company-logos` are created by
      migration `0002_rls.sql` (idempotent insert). Confirm they exist and
      are public-read in **Storage**; upload one avatar as a signed-in user
      (writes are scoped to `/<uid>/...` folders).
- [ ] **Realtime**: `notifications` is in the `supabase_realtime`
      publication (added idempotently by `0002_rls.sql`) — verify via
      `select * from pg_publication_tables where pubname='supabase_realtime';`
      and that the app's inbox updates live (or polls at 60 s).
- [ ] **Notification triggers**: apply a job → status change and confirm an
      in-app notification row appears for the right profile (`0004`).
- [ ] **App identity**: `app.json` — version, icons/splash in `assets/`,
      Android package `com.aryaman431.workersConnect` unchanged unless you
      intend a new app id.
- [ ] **Quality gates green locally**: `npm run typecheck`, `npm run lint`,
      `npm test`.
- [ ] **Built from the right commit** with the right profile
      (`preview` → APK for testers, `production` → AAB for Play).

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Build fails: missing Supabase config / `ConfigError` at runtime | `EXPO_PUBLIC_*` vars not set for the build's environment in EAS |
| `eas: command not found` | Use `npx eas-cli@latest <command>` instead of bare `eas` |
| Update rejected: “fetch update failed” / no update received | Branch/channel mismatch, or the change requires native code → build instead |
| Supabase `permission denied` / empty results after deploy | Migrations not pushed to the hosted project, or a missing RLS policy |
| APK installs but shows config error | `.env` isn't bundled into cloud builds — set EAS env vars (step 2) |
