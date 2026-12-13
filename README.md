# Veridger

**Offline-first, mobile-first personal finance PWA with Gemini Voice AI, a monthly financial calendar, and an idempotent cloud sync queue.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Hono](https://img.shields.io/badge/Hono-API-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![PWA](https://img.shields.io/badge/PWA-Installable-15803D)](https://web.dev/progressive-web-apps/)
[![Tauri 2.0 Ready](https://img.shields.io/badge/Tauri%202.0-Android%20%26%20iOS%20Ready-24C8D8?logo=tauri&logoColor=white)](https://v2.tauri.app/)

Veridger is a lightweight personal finance tracker designed for fast daily capture on mobile and desktop. Every transaction is written locally to IndexedDB first for instant responsiveness, then synchronized reliably to the cloud via an outbox sync queue with Last-Write-Wins (LWW) conflict resolution.

---

## Key Features

- **Voice-First AI Transaction Logging**
  - Record natural speech or type free-form sentences (e.g., *"hari ini beli nasi padang 10rb, kemarin beli mie ayam 24rb"* or *"pemasukan bank jago 1jt"*) to extract structured transactions—including amounts, relative dates, categories, wallets, and notes.
  - Powered by the **Google Gemini API** (`@google/genai`, defaulting to free-tier `gemini-3.5-flash-lite`) with dynamic matching against your custom wallets and categories, plus an **offline local Indonesian natural-language parser** when disconnected or when `GEMINI_API_KEY` is not set.
- **Monthly Financial Calendar**
  - Toggle seamlessly between **Calendar** and **List** views, with daily income and expense summaries directly on each calendar cell and one-tap `+` entry pre-filled with the selected date.
- **Offline-First Storage & Cloud Sync Queue (Outbox Pattern)**
  - Local persistence via **Dexie (IndexedDB)** with atomic outbox enqueueing.
  - Idempotent `/api/v1/sync/push` and delta `/api/v1/sync/pull` endpoints with pull-first login recovery, exponential backoff, stuck-item recovery, and an interactive **Sync Queue Inspector** (retry or dismiss failed operations individually).
  - Supports **Netlify Blobs** (strong consistency + ETag optimistic concurrency) out of the box and upgrades automatically to **PostgreSQL** whenever `DATABASE_URL` is configured.
- **Complete Personal Finance Toolkit**
  - **Multi-Wallet Management:** Cash, bank accounts, e-wallets, savings, and credit accounts with inter-wallet transfers and admin fees.
  - **Planning & Tracking:** Monthly category budgets (with one-click copy from previous month), savings goals, and debts/receivables with installment tracking.
  - **Insights & Portability:** Responsive SVG cashflow and spending charts, formula-safe CSV export, and full JSON backup/restore.
- **Security & Access Control**
  - **Google OAuth 2.0 Authorization Code + PKCE (`S256`)** with CSRF `state` verification and `email_verified` enforcement.
  - Short-lived HS256 JWT access tokens with **SHA-256 hashed, single-use rotating refresh tokens**.
  - Optional `ALLOWED_EMAILS` allowlist for private single-owner or small-team deployments, enforced across auth, sync, and AI routes.
  - Fail-closed production configuration (`JWT_SECRET` validation, strict CORS origin allowlisting, disabled dev-auth in production, and security headers via `netlify.toml`).
- **Tauri 2.0 Mobile Architecture**
  - Platform-specific integrations (runtime detection, OAuth deep-link callback `veridger://auth/callback`, and voice recording) are isolated under `apps/web/src/platform/` so the production static bundle can be wrapped for Android and iOS with minimal setup.

---

## Architecture & Monorepo Structure

```text
veridger/
├── packages/
│   └── shared/       # Zod domain schemas, Sync Queue protocol, IDR formatters, dynamic Indonesian parser
├── apps/
│   ├── api/          # Hono REST API (Node.js & Netlify Functions), Google OAuth PKCE, Gemini Voice AI,
│   │                 # PostgreSQL & Netlify Blobs stores
│   └── web/          # React 19 + Vite 6 + Tailwind CSS v4 + Dexie IndexedDB + vite-plugin-pwa
├── netlify/
│   └── functions/    # Netlify Functions v2 serverless entrypoint
├── docs/             # Architecture handoff notes and chronological changelog
├── docker-compose.yml
└── netlify.toml
```

### Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend PWA** | React 19, TypeScript, Vite 6, Tailwind CSS v4, Dexie (IndexedDB), `vite-plugin-pwa`, Lucide Icons |
| **Backend API** | Hono, Node.js 22+, Zod, `jose` (JWT), `google-auth-library`, `@google/genai` |
| **Persistence** | IndexedDB (client), Netlify Blobs or PostgreSQL 16 (cloud) |
| **Testing** | Vitest (unit & HTTP/sync integration tests across all workspaces) |

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20` (Node `22` recommended for production builds)
- **npm** `>= 10`
- *(Optional)* **Docker** for running local PostgreSQL
- *(Optional)* **Google Cloud OAuth 2.0 credentials** & a free **Google AI Studio Gemini API key**

### 1. Clone & Install

```bash
git clone https://github.com/rochmanryeka/veridger.git
cd veridger
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root and fill in your values:

```bash
cp .env.example .env
```

| Variable | Scope | Description |
| --- | --- | --- |
| `PORT` | API | Local API port (default: `8787`) |
| `JWT_SECRET` | API | **Required in production.** Random signing secret (`>= 32` chars) |
| `CORS_ORIGIN` | API | Comma-separated allowed frontend origins |
| `DATABASE_URL` | API | Optional PostgreSQL connection string (falls back to Netlify Blobs / in-memory dev store) |
| `GOOGLE_CLIENT_ID` | API | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | API | Google OAuth 2.0 Client Secret |
| `GOOGLE_REDIRECT_URI` | API | OAuth callback URI (e.g., `http://localhost:5173/auth/callback`) |
| `ALLOWED_EMAILS` | API | Optional comma-separated allowlist of permitted Google account emails |
| `REQUIRE_AUTH_FOR_AI` | API | Require valid JWT for `/api/v1/ai/parse-voice` (defaults to `true` in production) |
| `ENABLE_DEV_AUTH` | API | Enables local dev-login bridge (`false` automatically in production) |
| `GEMINI_API_KEY` | API | Google Gemini API key from [Google AI Studio](https://aistudio.google.com/) |
| `GEMINI_MODEL` | API | Gemini model ID (default: `gemini-3.5-flash-lite`) |
| `VITE_API_BASE_URL` | Web | Backend API base URL (e.g., `http://localhost:8787`) |
| `VITE_GOOGLE_CLIENT_ID` | Web | Google OAuth 2.0 Client ID for the browser client |

### 3. Start Local PostgreSQL *(Optional)*

If you want to run against PostgreSQL locally instead of the zero-setup in-memory dev store:

```bash
docker compose up -d
npm run db:migrate
```

### 4. Run Development Servers

```bash
# Terminal 1 — Backend API (http://localhost:8787)
npm run dev:api

# Terminal 2 — Web PWA (http://localhost:5173)
npm run dev:web
```

### 5. Verify Typecheck, Tests & Production Build

```bash
npm run typecheck
npm run test
npm run build
```

---

## Deployment

### Netlify (Serverless API + Static PWA)

`netlify.toml` is pre-configured to build all workspaces, publish `apps/web/dist`, and bundle the Hono API into `netlify/functions/api.mjs` using Netlify Blobs for durable cloud persistence (or PostgreSQL if `DATABASE_URL` / `NETLIFY_DB_URL` is configured).

1. Connect the repository to Netlify (or deploy via `netlify-cli`).
2. Set the required production environment variables in your Netlify site settings (`JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GEMINI_API_KEY`, and optionally `ALLOWED_EMAILS`).
3. Verify the live deployment via `GET /api/v1/health`.

### Native Android & iOS (Tauri 2.0)

The web app builds into a static bundle at `apps/web/dist/` with platform bridges already separated under `apps/web/src/platform/`:

```bash
npm install -D @tauri-apps/cli@^2
npx tauri init --frontend-dist ../apps/web/dist --dev-url http://localhost:5173
npx tauri android init
npx tauri ios init
```

---

## Security

- Never commit `.env` files or real credentials. Use `.env.example` as a template.
- Always set a high-entropy `JWT_SECRET` (`>= 32` characters) in production; the API refuses to start in production without one.
- Configure `ALLOWED_EMAILS` if deploying as a private personal or family finance instance.
- If you discover a security vulnerability, please open a private security advisory on GitHub rather than a public issue.

---

## License

This project is open source and available under the [MIT License](LICENSE).
