import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  Download,
  LogOut,
  Mic,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import {
  exportFullBackupJson,
  exportTransactionsCsv,
  importFullBackupJson,
  saveCategory,
} from '../../db/repository';
import { loginWithDevBridge, startGooglePkceLogin } from '../../platform/authBridge';
import { downloadTextFile, getPlatformKind, isStandalonePwa } from '../../platform/runtime';
import { syncEngine } from '../../sync/syncEngine';
import { useApp, type ThemeMode } from '../../store/AppContext';
import { BottomSheet } from '../../components/BottomSheet';
import { DOMAIN_ICON_OPTIONS, DomainIcon } from '../../components/DomainIcon';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function SettingsSheet() {
  const {
    settingsSheetOpen,
    closeSettingsSheet,
    themeMode,
    setThemeMode,
    voiceAutoRecord,
    setVoiceAutoRecord,
    session,
    setAuthSession,
    capabilities,
    refreshCapabilities,
    syncSnapshot,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [devEmail, setDevEmail] = useState('user@veridger.app');
  const [devName, setDevName] = useState('Pengguna Veridger');
  const [authLoading, setAuthLoading] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('tag');
  const [newCatType, setNewCatType] = useState<'expense' | 'income'>('expense');

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleGoogleLogin = async () => {
    const clientId = capabilities.googleClientId;
    if (!clientId) {
      showToast({
        message: 'GOOGLE_CLIENT_ID belum diisi di .env server/web. Gunakan Mode Sync Dev atau Mode Lokal.',
        tone: 'error',
      });
      return;
    }
    await startGooglePkceLogin(clientId);
  };

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    try {
      const next = await loginWithDevBridge(devEmail.trim(), devName.trim() || 'Pengguna');
      await setAuthSession({ ...next, obtainedAt: Date.now() }, { mergeLocal: true });
      showToast({ message: `Terhubung sebagai ${next.user.email} · Sync aktif`, tone: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Pastikan backend API berjalan di port 8787.',
        tone: 'error',
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await setAuthSession(null);
    closeSettingsSheet();
    showToast({ message: 'Berhasil keluar. Data tersinkronisasi tetap aman di cloud dan perangkat ini.', tone: 'default' });
  };

  const handlePullFromCloud = async () => {
    const res = await syncEngine.forceFullPull();
    showToast({
      message: res.ok
        ? res.pulledCount > 0
          ? `${res.pulledCount} data berhasil dipulihkan dari akun Google.`
          : 'Data lokal sudah sinkron dengan akun Google.'
        : 'Gagal menarik data dari cloud.',
      tone: res.ok ? 'success' : 'error',
    });
  };

  const handleExportCsv = async () => {
    const csv = await exportTransactionsCsv();
    downloadTextFile(`veridger-transaksi-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    showToast({ message: 'File CSV transaksi berhasil diunduh.', tone: 'success' });
  };

  const handleExportJson = async () => {
    const json = await exportFullBackupJson();
    downloadTextFile(`veridger-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
    showToast({ message: 'Backup lengkap JSON berhasil diunduh.', tone: 'success' });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const count = await importFullBackupJson(content);
      showToast({ message: `${count} data berhasil dipulihkan dari backup.`, tone: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Gagal impor backup JSON.', tone: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await saveCategory({ name: newCatName, type: newCatType, icon: newCatIcon });
    setNewCatName('');
    setNewCatIcon('tag');
    showToast({ message: 'Kategori kustom ditambahkan.', tone: 'success' });
  };

  return (
    <BottomSheet
      open={settingsSheetOpen}
      onClose={closeSettingsSheet}
      title="Pengaturan & Akun"
      subtitle={`Veridger PWA · Runtime: ${getPlatformKind().toUpperCase()}`}
    >
      <div className="space-y-5">
        {/* Google Account & Cloud Sync */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
              Akun Google & Cloud Sync
            </h3>
            <button
              type="button"
              onClick={() => void refreshCapabilities()}
              className="inline-flex items-center gap-1 text-[11px] font-medium"
              style={{ color: 'var(--v-accent)' }}
            >
              <RefreshCw size={11} />
              <span>Cek Server</span>
            </button>
          </div>

          {session ? (
            <div
              className="rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                    {session.user.name}
                  </div>
                  <div className="truncate text-[11.5px]" style={{ color: 'var(--v-ink-muted)' }}>
                    {session.user.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold"
                  style={{
                    backgroundColor: 'var(--v-surface-1)',
                    borderColor: 'var(--v-hairline-strong)',
                    color: 'var(--v-expense)',
                  }}
                >
                  <LogOut size={13} />
                  <span>Keluar</span>
                </button>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: 'var(--v-hairline)' }}>
                <span className="text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                  Cloud:{' '}
                  <strong style={{ color: capabilities.storage === 'memory' ? 'var(--v-warning)' : 'var(--v-income)' }}>
                    {capabilities.storage === 'postgres'
                      ? 'PostgreSQL'
                      : capabilities.storage === 'netlify-blobs'
                        ? 'Permanen (Blobs)'
                        : capabilities.storage === 'memory'
                          ? 'Memori (Dev)'
                          : 'Aktif'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void handlePullFromCloud()}
                  disabled={syncSnapshot.state === 'syncing'}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--v-surface-1)',
                    borderColor: 'var(--v-hairline-strong)',
                    color: 'var(--v-accent)',
                  }}
                >
                  <CloudDownload size={12} />
                  <span>Tarik dari Cloud</span>
                </button>
              </div>
              {syncSnapshot.pendingCount > 0 && (
                <p className="mt-2 text-[11px]" style={{ color: 'var(--v-warning)' }}>
                  Masih ada {syncSnapshot.pendingCount} item menunggu di antrean sinkronisasi.
                </p>
              )}
            </div>
          ) : (
            <div
              className="space-y-2.5 rounded-xl border p-3.5"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
            >
              <p className="text-[12px]" style={{ color: 'var(--v-ink-secondary)' }}>
                Saat ini berjalan di <strong>Mode Lokal (Offline-First)</strong>. Masuk dengan Google untuk mengaktifkan sinkronisasi antrean ke server PostgreSQL.
              </p>

              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-[12.5px] font-semibold"
                style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
              >
                <Cloud size={15} />
                <span>
                  {capabilities.googleOAuthConfigured ? 'Masuk dengan Google' : 'Masuk dengan Google (Set .env Client ID)'}
                </span>
              </button>

              {capabilities.reachable && capabilities.devAuthEnabled && (
                <form
                  onSubmit={handleDevLogin}
                  className="space-y-2 border-t pt-2.5"
                  style={{ borderColor: 'var(--v-hairline)' }}
                >
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--v-ink-muted)' }}>
                    Uji Sinkronisasi Lokal (Dev Server Aktif)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="email"
                      required
                      value={devEmail}
                      onChange={(e) => setDevEmail(e.target.value)}
                      className="rounded-lg border px-2.5 py-1.5 text-[12px] outline-none"
                      style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
                    />
                    <input
                      type="text"
                      required
                      value={devName}
                      onChange={(e) => setDevName(e.target.value)}
                      className="rounded-lg border px-2.5 py-1.5 text-[12px] outline-none"
                      style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="h-9 w-full rounded-lg border text-[12px] font-semibold"
                    style={{
                      backgroundColor: 'var(--v-surface-1)',
                      borderColor: 'var(--v-hairline-strong)',
                      color: 'var(--v-ink-primary)',
                    }}
                  >
                    {authLoading ? 'Menghubungkan...' : 'Hubungkan Akun Sync Lokal'}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        {/* Mode Suara & Gemini AI */}
        <section className="space-y-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Mode Suara & Gemini AI
          </h3>
          <div
            className="space-y-2.5 rounded-xl border p-3.5"
            style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
          >
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                <Mic size={14} style={{ color: 'var(--v-accent)' }} />
                <span>Model Aktif</span>
              </span>
              <span className="font-mono-num text-[11.5px] font-semibold" style={{ color: 'var(--v-accent)' }}>
                {capabilities.geminiConfigured ? capabilities.geminiModel : 'Parser Lokal ID'}
              </span>
            </div>
            <label className="flex cursor-pointer items-center justify-between text-[12px]" style={{ color: 'var(--v-ink-secondary)' }}>
              <span>Langsung catat otomatis setelah bicara</span>
              <input
                type="checkbox"
                checked={voiceAutoRecord}
                onChange={(e) => setVoiceAutoRecord(e.target.checked)}
                className="h-4 w-4 accent-[var(--v-accent)]"
              />
            </label>
          </div>
        </section>

        {/* Theme Switcher */}
        <section className="space-y-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Tema Tampilan (Hijau Veridger)
          </h3>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl p-1" style={{ backgroundColor: 'var(--v-surface-2)' }}>
            {(
              [
                { id: 'system', label: 'Sistem', icon: Monitor },
                { id: 'light', label: 'Terang', icon: Sun },
                { id: 'dark', label: 'Gelap', icon: Moon },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemeMode(id as ThemeMode)}
                  className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-semibold transition-all"
                  style={{
                    backgroundColor: active ? 'var(--v-surface-1)' : 'transparent',
                    color: active ? 'var(--v-accent)' : 'var(--v-ink-muted)',
                  }}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Custom Category Quick Add */}
        <section className="space-y-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Tambah Kategori Kustom
          </h3>
          <form onSubmit={handleAddCategory} className="space-y-2.5">
            <div className="flex gap-1.5">
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as 'expense' | 'income')}
                className="rounded-xl border px-2.5 py-2 text-[12px] outline-none"
                style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
              >
                <option value="expense">Keluar</option>
                <option value="income">Masuk</option>
              </select>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama kategori baru"
                className="flex-1 rounded-xl border px-3 py-2 text-[12.5px] outline-none"
                style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
              />
              <button
                type="submit"
                aria-label="Tambah kategori"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
              >
                <Plus size={16} />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {DOMAIN_ICON_OPTIONS.map((opt) => {
                const selected = newCatIcon === opt.name;
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => setNewCatIcon(opt.name)}
                    title={opt.label}
                    aria-label={`Pilih ikon ${opt.label}`}
                    className="flex h-9 items-center justify-center rounded-xl border transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--v-accent-soft)' : 'var(--v-surface-2)',
                      borderColor: selected ? 'var(--v-accent-border)' : 'var(--v-hairline)',
                    }}
                  >
                    <DomainIcon name={opt.name} size={22} />
                  </button>
                );
              })}
            </div>
          </form>
        </section>

        {/* Backup & Export */}
        <section className="space-y-2">
          <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Ekspor & Backup Data
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-[11.5px] font-semibold"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
            >
              <Download size={15} style={{ color: 'var(--v-accent)' }} />
              <span>CSV Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-[11.5px] font-semibold"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
            >
              <Download size={15} style={{ color: 'var(--v-accent)' }} />
              <span>Backup JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-[11.5px] font-semibold"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)', color: 'var(--v-ink-primary)' }}
            >
              <Upload size={15} style={{ color: 'var(--v-accent)' }} />
              <span>Pulihkan</span>
            </button>
            <input ref={fileInputRef} type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
          </div>
        </section>

        {/* PWA Install Status */}
        <section
          className="rounded-xl border p-3.5"
          style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone size={15} style={{ color: 'var(--v-accent)' }} />
              <span className="text-[12.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                Aplikasi Mobile (PWA)
              </span>
            </div>
            {isStandalonePwa() ? (
              <span className="text-[11px] font-semibold" style={{ color: 'var(--v-income)' }}>
                Terpasang
              </span>
            ) : installPrompt ? (
              <button
                type="button"
                onClick={async () => {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                }}
                className="rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
              >
                Pasang App
              </button>
            ) : null}
          </div>
          {!isStandalonePwa() && !installPrompt && (
            <p className="mt-1.5 text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
              Di Chrome Android ketuk menu ⋮ lalu &ldquo;Tambahkan ke Layar Utama&rdquo;. Di Safari iOS ketuk Bagikan lalu &ldquo;Tambah ke Layar Utama&rdquo;.
            </p>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}
