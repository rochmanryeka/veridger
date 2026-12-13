# Veridger — Mobile-First Personal Finance PWA + Sync Queue API + Gemini Voice AI

Aplikasi manajemen keuangan pribadi mobile-first (Web App + installable **PWA**, arsitektur siap **Tauri 2.0 Android & iOS**) dengan tema hijau terkalibrasi (Light & Dark Mode), Bahasa Indonesia, mata uang default Rupiah (`Rp`).

## Fitur Utama

- **Catat Transaksi Cepat & Mode Mic AI (Gemini Free Tier)**:
  - Ucapkan langsung lewat mikrofon atau ketik kalimat alami (*"hari ini beli nasi padang 10rb, kemarin beli mie ayam 24rb"*) -> terekstrak otomatis menjadi transaksi terstruktur (nominal, tanggal relatif, kategori, dompet, catatan).
  - Menggunakan **Google Gemini API (`@google/genai`, default `gemini-3.5-flash-lite`, opsi `gemini-4-hydrogen`)** di sisi backend (`POST /api/v1/ai/parse-voice`) + fallback parser Bahasa Indonesia lokal ketika offline atau `GEMINI_API_KEY` belum diisi.
- **Kalender Keuangan Bulanan**:
  - Switch **`Daftar` | `Kalender`** pada tab Riwayat serta pintasan 1-ketuk dari Beranda.
  - Menampilkan ringkasan **Pemasukan (hijau)** & **Pengeluaran (merah)** langsung di setiap sel tanggal, plus detail transaksi per tanggal & tombol **`+ Catat`** yang otomatis mengisi tanggal terpilih.
- **Offline-First + Sync Queue (Outbox Pattern) + Login Google**:
  - Setiap transaksi langsung tersimpan ke **IndexedDB (Dexie)** dan masuk ke **Sync Queue** secara atomik.
  - Sinkronisasi idempoten (`/api/v1/sync/push` & `/api/v1/sync/pull`) ke PostgreSQL dengan koalesensi antrean, exponential backoff, dan **Sync Queue Inspector**.
- **Keuangan Pribadi Lengkap**:
  - Multi-dompet (Tunai, Bank, E-Wallet, Tabungan, Kredit), transfer antar-dompet + biaya admin, Anggaran Bulanan (+ salin bulan lalu), Target Tabungan, Utang & Piutang (+ cicilan), Laporan Grafik SVG, serta Ekspor CSV & Backup/Restore JSON.

## Struktur Monorepo

```text
veridger/
├── packages/shared   # Skema Zod, protokol Sync Queue, format IDR, parser natural Bahasa Indonesia
├── apps/api          # Node.js + Hono + PostgreSQL + Google OAuth 2.0 PKCE + Gemini Voice API
└── apps/web          # React 19 + Vite 6 + Tailwind v4 + Dexie + vite-plugin-pwa (Tauri 2.0 ready)
```

## Cara Menjalankan

1. **Instalasi dependensi**:
   ```bash
   npm install
   ```
2. **Konfigurasi environment** (opsional untuk mode lokal, wajib untuk Login Google & Gemini Audio AI):
   - Salin `.env.example` menjadi `.env` di root / `apps/api/.env` dan isi:
     - `GEMINI_API_KEY` (gratis dari [Google AI Studio](https://aistudio.google.com/))
     - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (dari Google Cloud Console)
3. **Jalankan PostgreSQL lokal (opsional via Docker)**:
   ```bash
   docker compose up -d
   npm run db:migrate
   ```
4. **Jalankan Backend API & Web PWA**:
   ```bash
   # Terminal 1 (API di http://localhost:8787)
   npm run dev:api

   # Terminal 2 (Web PWA di http://localhost:5173)
   npm run dev:web
   ```
5. **Jalankan pengujian & build produksi**:
   ```bash
   npm run typecheck
   npm run test
   npm run build
   ```

## Membungkus ke Android & iOS (Tauri 2.0)

Seluruh abstraksi platform sudah dipisahkan di `apps/web/src/platform/` (`runtime.ts`, `authBridge.ts`, `voiceBridge.ts`) dan build produksi menghasilkan static bundle siap pakai di `apps/web/dist/`. Saat siap membuat build mobile native:

```bash
npm install -D @tauri-apps/cli@^2
npx tauri init --frontend-dist ../apps/web/dist --dev-url http://localhost:5173
npx tauri android init
npx tauri ios init
```
