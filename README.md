# SpendWise

A Monefy-style monthly expense manager for **Web (PWA), Android and iOS** from one Expo codebase. Offline-first: everything is saved on the device and syncs to Supabase when you are online. Currency is BDT (৳) only; the app is in English and বাংলা.

## Features

- Add an expense in seconds: type the amount, tap a category, save (or turn on **Save on category tap**). Split one payment across categories, pick any date, undo a delete
- Home: spending donut, what's in each wallet, upcoming bills, change from last month. Tap a category to see its transactions
- History grouped by day, swipe a row to **Edit** or **Delete**; search by text, #tag, date range, category and amount
- Monthly and per-category budgets with alerts at 80% and 100%, and a daily allowance for the rest of the month
- Accounts in one place: wallets, savings with goals, loans, and your net worth; transfers and recurring transactions
- A month that starts on your payday
- Reports for a month or a year, CSV export, and CSV import from other apps
- Shared wallets, receipt photos, daily and bill reminders, PIN / Face ID lock, and a button to hide amounts in public
- Reset or change your password, or delete your account and data
- Native feel: haptics, iOS-style grouped cards, bottom tabs on phones, navigation rail on tablets, sidebar and two columns on desktop, dark mode

## Stack

Expo (React Native) + Expo Router + TypeScript (strict) · React Native Paper (Material 3) · expo-sqlite + Drizzle ORM (SQLite-WASM on web) · Supabase (Postgres, Auth, RLS, Storage) · custom outbox push / pull sync · Netlify (web) · EAS Build (mobile).

See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the full design and [CLAUDE.md](CLAUDE.md) for the code rules.

## Getting started

Needs Node 24 (`.nvmrc`), npm and Docker (for local Supabase).

```bash
nvm use
npm install
npx supabase start          # local backend; prints the URL and anon key
```

Create `.env.local` (never commit it):

```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key from `npx supabase status`>
```

Then run the app:

```bash
npm run web                 # browser
npx expo run:android        # Android emulator / device
npx expo run:ios            # iOS simulator
```

On Android, first run `adb reverse tcp:54321 tcp:54321`, so that `127.0.0.1` on the device reaches Supabase on your computer.

Sign up on the login screen to create a local account.

## Commands

| Task | Command |
|---|---|
| Typecheck | `npm run typecheck` |
| Unit tests | `npm test` |
| Sync integration tests (local Supabase running) | `npm run test:integration` |
| Backend tests (RLS, triggers) | `npx supabase test db` |
| Reset local DB | `npx supabase db reset` |
| New Supabase migration | `npx supabase migration new <name>` |
| Local SQLite migration after editing `src/lib/db/schema.ts` | `npm run db:generate` |
| Supabase types | `npm run supabase:types` |
| Web build (what Netlify runs) | `npm run build:web` → `dist/` |
| Android preview APK | `npx eas-cli@latest build -p android --profile preview` |

Run `npm run typecheck` and the tests before every commit. GitHub Actions (`.github/workflows/test.yml`) runs the typecheck and the unit, backend and integration tests on every pull request and every push to `master`.

## Project layout

```
app/              Expo Router screens (tabs, transaction editor, accounts, categories, budgets)
src/components/   Shared UI (DonutChart, AmountKeypad, TransactionRow, Section, …)
src/lib/db/       Drizzle schema, migrations, repositories
src/lib/sync/     Outbox push, pull by server_seq, sync engine
src/i18n/         English and Bangla strings
supabase/         Migrations, seed, pgTAP tests
scripts/          Web build (PWA tags + Workbox service worker), database backup
patches/          expo-sqlite fixes, applied by `npm install`: check them when upgrading Expo
```

## Deploy

- **Web:** Netlify builds from `netlify.toml` on every push. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the site settings; they are inlined at build time. The COOP/COEP headers that SQLite-WASM needs are in `netlify.toml`.
- **Backend:** `npx supabase db push` applies migrations to the cloud project.
- **Android:** EAS preview APK (above). Every change needs a new build: over-the-air updates (`expo-updates`) are not set up.
- **Password reset emails:** in the Supabase dashboard, Authentication → URL Configuration, the site's address must be the Site URL or in Redirect URLs.
- **iPhone:** use the PWA (Safari → Share → Add to Home Screen).

## Backup

`.github/workflows/backup.yml` saves an encrypted copy of the cloud database every Wednesday and Saturday (Dhaka time), kept for 90 days under the repo's **Actions** tab. It covers all entries and logins, not receipt photos.

**Set up once:** in GitHub, Settings → Secrets and variables → Actions, add:

- `BACKUP_DB_URL`: Supabase dashboard → Connect → **Session pooler** connection string, with the database password filled in (GitHub can't reach the direct one, which is IPv6 only).
- `BACKUP_PASSPHRASE`: a long random passphrase. Keep a copy in your password manager: without it the backups can't be opened.

Then run it once from Actions → Backup → Run workflow. GitHub emails you if a run fails, and pauses the schedule after 60 days without a commit (it emails first; press **Enable**).

**Restore** into a new, empty Supabase project, after `npx supabase db push` (needs Docker). Unzip the downloaded artifact, then:

```bash
export BACKUP_PASSPHRASE='…' DB_URL='…'
(echo 'set session_replication_role = replica;'
 openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in spendwise-backup.sql.gz.enc | gunzip) |
  docker run --rm -i postgres:17 psql -v ON_ERROR_STOP=1 --single-transaction "$DB_URL"
```
