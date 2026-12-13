# Veridger — Change History (AI-Readable Changelog)

Chronological record of all commits on `main` from initial creation through the latest production release.

---

## 2026-12-13

### `7ab1df8` — Failed Sync Queue Controls & Stuck Processing Recovery
- **Why:** Failed items in `syncQueue` stayed permanently stuck with no UI action to retry or discard per row, and items interrupted mid-flight could remain in `'processing'`.
- **Changes:**
  - `apps/web/src/sync/syncEngine.ts`: Added `retryQueueItem()`, `discardQueueItem()`, `clearFailedQueue()`, and automatic recovery of stale `'processing'` items back to `'pending'` at the start of `executeFlush()`.
  - `apps/web/src/features/sync/SyncQueueSheet.tsx`: Added per-item Retry (`RotateCcw`) & Dismiss (`Trash2`) buttons, bulk `"Hapus Gagal"` button, wrapped full error text, and `flex-wrap` action layout.

### `d8dc771` — Dynamic Voice Wallet/Category Matching & Plans Delete Approval
- **Why:** Voice inputs like `"pemasukan bank jago 1jt"` needed to match newly created custom wallets and categories dynamically (no hardcoding), and destructive delete buttons in Plans needed confirmation before deleting.
- **Changes:**
  - `packages/shared/src/naturalParser.ts`: Added `matchDynamicWalletFromText()` and `matchDynamicCategoryFromText()` with normalized full-phrase & distinctive-token scoring (excluding generic stopwords).
  - `packages/shared/src/voice.ts` & `apps/api/src/services/voiceAiService.ts`: Updated Gemini JSON schema + system instructions to populate `walletName` for income/expense/transfer and added dynamic transcript/note fallback resolution.
  - `apps/web/src/features/voice/VoiceCaptureSheet.tsx`: Displayed resolved wallet name in draft preview rows and auto-record confirmation toast.
  - `apps/web/src/features/plans/PlansScreen.tsx`: Added `Konfirmasi Hapus` approval modal guarding Wallet, Budget, Savings Goal, and Debt deletions.
  - `packages/shared/src/shared.test.ts` & `apps/api/src/api.test.ts`: Added unit/integration tests for custom `"Bank Jago"` wallet and custom categories (16/16 tests passing).

### `e137dbd` — Durable Cloud Sync (Netlify Blobs) & Pull-First Login Recovery
- **Why:** Synced data disappeared on re-login because Netlify Functions ran on ephemeral `MemoryApiStore`, logout wiped IndexedDB, and fresh seed defaults (`updatedAt = NOW`) could overwrite cloud wallets on push-before-pull.
- **Changes:**
  - `apps/api/src/db/blobsStore.ts`: Implemented `NetlifyBlobsApiStore` (`consistency: 'strong'`, ETag optimistic concurrency retries, context-isolated store names).
  - `apps/api/src/db/store.ts`: Replaced random `userId` with deterministic `deriveDeterministicUserId(googleSub)`.
  - `apps/api/src/netlify.ts` & `apps/api/src/config.ts`: Added storage priority `Postgres (DATABASE_URL/NETLIFY_DB_URL)` -> `Netlify Blobs` -> `Memory`.
  - `apps/web/src/db/repository.ts`: Stamped seeded defaults with `SEED_EPOCH_ISO = '1970-01-01T00:00:00.000Z'`, added `hasLocalUserData()`, skipped untouched seeds in `enqueueAllLocalForCloudMerge()`.
  - `apps/web/src/sync/syncEngine.ts`: Enforced pull-first from cursor `0` whenever local DB has no user data or on login (`forceFullPull()`), with LWW-safe `applyPulledChanges()`.
  - `apps/web/src/store/AppContext.tsx`: Keyed local workspace by Google email (`veridger_last_user_email`), flushed before logout without wiping local IndexedDB for the same email.
  - `apps/web/src/features/settings/SettingsSheet.tsx` & `SyncQueueSheet.tsx`: Added `"Tarik dari Cloud"` button and live cloud storage status indicator.
  - `apps/api/src/api.test.ts` & `apps/web/src/sync/syncEngine.test.ts`: Added cold-start persistence & empty-local pull-first regression tests.

### `9093480` — Default Center `+` Button to Voice AI Mic
- **Changes:**
  - `apps/web/src/components/MobileShell.tsx`: Center `+` CTA opens `VoiceCaptureSheet` directly.
  - `apps/web/src/features/voice/VoiceCaptureSheet.tsx`: Added `"Manual"` button in sheet header to switch to `TransactionSheet`.

### `bfed939` — Chibi Mascot App Logo & PWA Icons
- **Changes:**
  - Updated `apps/web/public/favicon.svg`, `apps/web/src/components/VeridgerLogo.tsx`, `apps/web/vite.config.ts`, and `apps/web/scripts/generate-icons.mjs` (using `@resvg/resvg-js`) to generate `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, and `pwa-maskable-512x512.png`.

### `03c3d41` — Cozy Botanical Green UI Redesign + Chibi Mascot
- **Changes:**
  - Introduced botanical green light/dark design tokens (`tokens.css`, `index.css`), `Nunito` display headings, `VeridgerMascot.tsx` SVG mascot, emerald hero net-worth card, default calendar view with active-day streak banner, pill-rounded charts, and rounded bottom sheets across all screens.

### `66d9b38`, `8213aad`, `28842e3` — Mandatory Google Login Gate & Production Security Hardening
- **Changes:**
  - Enforced mandatory Google OAuth 2.0 PKCE login (`LoginGateScreen.tsx`), `ALLOWED_EMAILS` single-owner allowlist, `REQUIRE_AUTH_FOR_AI=true`, and disabled `ENABLE_DEV_AUTH` in Netlify production runtime.

### `89b3c3e` — Netlify Serverless Bundle Fix
- **Changes:**
  - Added `apps/api/scripts/bundle-netlify.mjs` to inline workspace package `@veridger/shared` into `apps/api/dist/netlify-bundle.mjs`.

### `f9a3916` — Initial Veridger Monorepo & Netlify Setup
- **Changes:**
  - Created offline-first personal finance PWA (`@veridger/web`), Hono API (`@veridger/api`), shared schemas/parsers (`@veridger/shared`), calendar summaries, voice capture, and Netlify + Cloudflare deployment configuration.
