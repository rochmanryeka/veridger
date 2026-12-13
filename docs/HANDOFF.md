# Veridger — Project Handoff & AI Context Guide

> **Purpose:** Single source of truth for AI coding agents and developers resuming work on **Veridger**.
> Read this file together with [`docs/CHANGELOG.md`](./CHANGELOG.md) before making changes.

---

## 1. Project Identity & Production Endpoints

| Item | Value |
| --- | --- |
| **App Name** | Veridger (Mobile-first Personal Finance PWA) |
| **Local Workspace** | `C:\Projects\veridger` |
| **GitHub Repo** | `https://github.com/rochmanryeka/veridger` (`main`) |
| **Production URL** | `https://veridger.ryeka.my.id` |
| **Health Endpoint** | `https://veridger.ryeka.my.id/api/v1/health` |
| **Hosting** | Netlify (`veridger-ryeka`, Site ID `abfe8e31-da7d-43d2-b2ca-8cc1d2b0b29e`, Free plan) |
| **DNS** | Cloudflare CNAME `veridger.ryeka.my.id` -> `veridger-ryeka.netlify.app` |
| **Cloud Storage** | **Netlify Blobs** (`veridger-sync-prod`, `consistency: 'strong'`), with automatic PostgreSQL upgrade path if `DATABASE_URL` / `NETLIFY_DB_URL` is set |
| **Voice AI Model** | Google Gemini Free Tier (`gemini-3.5-flash-lite`) via `@google/genai` Interactions API + offline Indonesian fallback |
| **Access Control** | Mandatory Google OAuth 2.0 PKCE login locked to `ALLOWED_EMAILS` (`ENABLE_DEV_AUTH=false`, `REQUIRE_AUTH_FOR_AI=true`) |

---

## 2. Monorepo Structure & Key File Map

```text
C:\Projects\veridger
├── docs/
│   ├── HANDOFF.md                      # This file (architecture, runbooks, invariants)
│   └── CHANGELOG.md                    # Chronological commit-by-commit change history
├── packages/shared/src/
│   ├── schemas.ts                      # Zod schemas & DEFAULT_CATEGORIES
│   ├── currency.ts                     # Rupiah formatters & calendar month grid helpers
│   ├── sync.ts                         # SyncOperation / Push / Pull / Status types
│   ├── voice.ts                        # Voice request/response schemas & Gemini JSON schema
│   ├── naturalParser.ts                # Dynamic Indonesian parser + matchDynamicWalletFromText / matchDynamicCategoryFromText
│   └── shared.test.ts                  # Shared unit tests (8 tests)
├── apps/api/src/
│   ├── app.ts                          # Hono app, CORS, /health, /api/v1/{auth,sync,ai}
│   ├── config.ts                       # Env loader (supports DATABASE_URL or NETLIFY_DB_URL)
│   ├── netlify.ts                      # Serverless entrypoint (Postgres -> Netlify Blobs -> Memory)
│   ├── db/
│   │   ├── store.ts                    # ApiStore interface, deterministic userId, MemoryApiStore, PostgresApiStore
│   │   ├── blobsStore.ts               # NetlifyBlobsApiStore (strong consistency + ETag retry)
│   │   └── migrations/0001_initial.sql # Normalized PostgreSQL schema (ready if DB is attached)
│   ├── routes/{auth,sync,ai}.ts        # Auth PKCE/JWT/allowlist, idempotent sync, AI guard
│   ├── services/voiceAiService.ts      # Gemini Interactions runner + dynamic wallet/category resolution
│   └── api.test.ts                     # API & persistence integration tests (5 tests)
├── apps/web/src/
│   ├── db/{database,repository}.ts     # Dexie IndexedDB schema, SEED_EPOCH_ISO, hasLocalUserData, outbox mutations
│   ├── sync/{syncEngine,apiClient}.ts  # Offline-first SyncEngine (pull-first, LWW merge, failed queue controls)
│   ├── platform/{authBridge,voiceBridge,runtime}.ts
│   ├── store/AppContext.tsx            # Global state, email-keyed local workspace, non-destructive logout
│   ├── styles/tokens.css & index.css   # Cozy botanical green light/dark design tokens
│   ├── components/
│   │   ├── MobileShell.tsx             # App bar, bottom nav (center + defaults to Voice AI Mic), tab scroll reset
│   │   ├── VeridgerMascot.tsx          # Custom SVG chibi sprout-cat mascot ('happy' | 'cheer' | 'listen')
│   │   ├── VeridgerLogo.tsx            # Emerald squircle chibi mascot app icon
│   │   ├── BottomSheet.tsx             # Rounded modal sheet with optional headerRight slot
│   │   └── Charts.tsx                  # Pill-rounded CashflowBarChart & DailyExpenseSparkline
│   └── features/
│       ├── auth/LoginGateScreen.tsx    # Mandatory Google login screen with chibi mascot hero
│       ├── home/HomeScreen.tsx         # Greeting, emerald net-worth hero, cashflow, recent transactions
│       ├── transactions/{TransactionsScreen,CalendarView,TransactionSheet}.tsx
│       ├── reports/ReportsScreen.tsx
│       ├── plans/PlansScreen.tsx       # Wallets, Budgets, Savings Goals, Debts + delete confirmation modal
│       ├── voice/VoiceCaptureSheet.tsx # Mic recorder, Gemini/local parse, "Manual" header switch
│       ├── sync/SyncQueueSheet.tsx     # Outbox queue, storage badge, Tarik Cloud, retry/dismiss failed items
│       └── settings/SettingsSheet.tsx  # Account, Tarik dari Cloud, theme, custom categories, CSV/JSON backup
├── apps/web/scripts/generate-icons.mjs # Generates PNG PWA icons from chibi SVG via @resvg/resvg-js
├── netlify/functions/api.mjs           # Netlify Functions v2 wrapper importing apps/api/dist/netlify-bundle.mjs
└── netlify.toml                        # Build, esbuild functions, CSP/headers, SPA fallback
```

---

## 3. Critical Architectural Invariants (DO NOT BREAK)

### 3.1 Cloud Persistence & Anti-Data-Loss Rules
1. **Deterministic User ID (`deriveDeterministicUserId` in `apps/api/src/db/store.ts`)**
   - `userId` is deterministically derived from `googleSub` via SHA-256 so the same Google account always maps to the exact same cloud ledger across cold starts and deploys.
2. **Netlify Blobs Store (`apps/api/src/db/blobsStore.ts`)**
   - Uses `getStore({ name: 'veridger-sync-prod', consistency: 'strong' })` in production and context-scoped store names (`veridger-sync-<context>`) for previews so deploy previews never touch production data.
   - Uses ETag optimistic concurrency (`onlyIfMatch` / `onlyIfNew`) with retry loops.
3. **Seeded Defaults Never Overwrite Cloud Data (`SEED_EPOCH_ISO`)**
   - Default wallets (`wallet-cash-default`, `wallet-bank-default`) and `DEFAULT_CATEGORIES` in `apps/web/src/db/repository.ts` are stamped with `SEED_EPOCH_ISO = '1970-01-01T00:00:00.000Z'`.
   - `enqueueAllLocalForCloudMerge()` skips untouched `SEED_EPOCH_ISO` records by default.
4. **Pull-First Recovery on Login & Empty Local DB (`apps/web/src/sync/syncEngine.ts`)**
   - Whenever `hasLocalUserData()` is `false` or on fresh Google login (`forceFullPull()`), `SyncEngine` **pulls from `cursor = 0` first** before pushing anything.
   - `applyPulledChanges()` merges per-record with LWW checks and **never** calls `.clear()`.
5. **Non-Destructive Logout (`apps/web/src/store/AppContext.tsx`)**
   - Logout flushes pending sync items if online, revokes the refresh token, clears the auth session, and **preserves local IndexedDB** for the same email (`veridger_last_user_email`).
   - Local IndexedDB is only cleared when a **different** Google email logs in.
6. **Stuck Queue Recovery (`apps/web/src/sync/syncEngine.ts` & `SyncQueueSheet.tsx`)**
   - Any orphaned `status === 'processing'` items (e.g. tab closed mid-sync) are auto-recovered to `'pending'` at the start of `executeFlush()`.
   - Failed items never auto-delete; users can retry individually (`retryQueueItem`), discard individually (`discardQueueItem`), retry all (`retryAllFailed`), or clear all failed (`clearFailedQueue`).

### 3.2 Dynamic Voice AI Matching
- **Zero hardcoded wallet or custom-category mapping**:
  - `matchDynamicWalletFromText()` and `matchDynamicCategoryFromText()` in `packages/shared/src/naturalParser.ts` score all user-owned wallets and categories dynamically (exact full name > distinctive tokens excluding generic stopwords like `bank`/`dompet`/`rekening` > generic `tunai`/`cash` type fallback).
  - `VoiceAiService` (`apps/api/src/services/voiceAiService.ts`) passes the live user wallet & category lists to Gemini and runs dynamic text fallback on `note` + `transcript` (also checking `toWalletName` on `income`) so phrases like `"pemasukan bank jago 1jt"` always route to the user's `"Bank Jago"` wallet.

### 3.3 UX & Design Constraints
- Cozy botanical green light/dark theme (`Nunito` headings + `JetBrains Mono` tabular figures + `VeridgerMascot` chibi sprout-cat SVG, no human character illustrations).
- Center bottom-nav `+` CTA opens `VoiceCaptureSheet` by default, with a `"Manual"` switch button in `BottomSheet` `headerRight`.
- Default transaction view (`txViewMode`) is `'calendar'`.
- Every destructive delete CTA in `PlansScreen.tsx` (Wallet, Budget, Savings Goal, Debt) MUST route through the `Konfirmasi Hapus` approval sheet before deleting.

---

## 4. Environment Variables (Names Only — Never Commit Secrets)

Configured in Netlify (`veridger-ryeka`):
- `GOOGLE_CLIENT_ID` — Google OAuth 2.0 Web Client ID
- `GOOGLE_CLIENT_SECRET` — Google OAuth 2.0 Client Secret
- `GOOGLE_REDIRECT_URI` — `https://veridger.ryeka.my.id/auth/callback`
- `ALLOWED_EMAILS` — Comma-separated owner email allowlist
- `JWT_SECRET` — Signing secret for Veridger access tokens
- `ENABLE_DEV_AUTH` — `false` in production
- `REQUIRE_AUTH_FOR_AI` — `true` in production
- `GEMINI_API_KEY` — Free-tier Gemini API key (`gen-lang-client-0349460375`)
- `GEMINI_MODEL` — `gemini-3.5-flash-lite`
- `NODE_VERSION` — `22`
- *(Optional)* `DATABASE_URL` or `NETLIFY_DB_URL` — Enables `PostgresApiStore` automatically when provided (run `apps/api/src/db/migrations/0001_initial.sql`).

---

## 5. Build, Test & Deploy Runbook

### Local Verification (PowerShell)
```powershell
cd C:\Projects\veridger
npm run build
npm run typecheck
npm run test
```
*Note: Local machine runs Node v20.20.2 (`@google/genai` emits a harmless `>=22` engine warning); Netlify builds on Node 22.*

### Production Deploy to Netlify (Important Monorepo Flags)
Always pass `--filter=@veridger/web` **and** explicit absolute `--dir` + `--functions` paths so `netlify-cli` does not prompt interactively or look inside `apps/web/netlify/functions`:
```powershell
cd C:\Projects\veridger
npx netlify-cli deploy --filter=@veridger/web --dir=C:\Projects\veridger\apps\web\dist --functions=C:\Projects\veridger\netlify\functions --prod --message="Describe release"
```

### Live Smoke Check
```powershell
Invoke-RestMethod -Uri "https://veridger.ryeka.my.id/api/v1/health" | ConvertTo-Json -Depth 4
```
Expected: `"status": "ok"`, `"storage": "netlify-blobs"` (or `"postgres"`), `"geminiConfigured": true`, `"model": "gemini-3.5-flash-lite"`.

---

## 6. Future Roadmap (Optional)
- **PostgreSQL Upgrade:** Attach Supabase/Neon `DATABASE_URL` and apply `apps/api/src/db/migrations/0001_initial.sql` if multi-user or SQL analytics is ever needed (`PostgresApiStore` is already implemented).
- **Native Mobile Wrapper:** Scaffold Tauri 2.0 (`src-tauri/`) for Android/iOS (`authBridge.ts` and `app.ts` CORS already support `veridger://auth/callback` and `tauri://localhost`).
