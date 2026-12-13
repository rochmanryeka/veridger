import { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Moon, RefreshCw, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { VeridgerLogo } from '../../components/VeridgerLogo';
import { VeridgerMascot } from '../../components/VeridgerMascot';
import { loginWithDevBridge, startGooglePkceLogin } from '../../platform/authBridge';
import { triggerHaptic } from '../../platform/runtime';
import { useApp } from '../../store/AppContext';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

export function LoginGateScreen() {
  const {
    resolvedTheme,
    setThemeMode,
    capabilities,
    refreshCapabilities,
    authError,
    clearAuthError,
    setAuthSession,
    showToast,
  } = useApp();

  const [oauthRedirecting, setOauthRedirecting] = useState(false);
  const [checkingServer, setCheckingServer] = useState(false);
  const [devEmail, setDevEmail] = useState('rochman.ryeka@gmail.com');
  const [devName, setDevName] = useState('Rochman');
  const [devLoading, setDevLoading] = useState(false);

  const googleReady = Boolean(capabilities.googleOAuthConfigured && capabilities.googleClientId);

  const handleToggleTheme = () => {
    triggerHaptic('light');
    setThemeMode(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleGoogleLogin = async () => {
    if (!capabilities.googleClientId || !capabilities.googleOAuthConfigured) {
      return;
    }
    triggerHaptic('light');
    clearAuthError();
    setOauthRedirecting(true);
    try {
      await startGooglePkceLogin(capabilities.googleClientId);
    } catch (err) {
      setOauthRedirecting(false);
      showToast({
        message: err instanceof Error ? err.message : 'Gagal memulai login Google.',
        tone: 'error',
      });
    }
  };

  const handleRefreshStatus = async () => {
    triggerHaptic('light');
    setCheckingServer(true);
    try {
      await refreshCapabilities();
    } finally {
      setCheckingServer(false);
    }
  };

  const handleDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDevLoading(true);
    clearAuthError();
    try {
      const next = await loginWithDevBridge(devEmail.trim(), devName.trim() || 'Pengguna');
      await setAuthSession({ ...next, obtainedAt: Date.now() }, { mergeLocal: false });
      showToast({ message: `Masuk sebagai ${next.user.email}`, tone: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal masuk mode dev.',
        tone: 'error',
      });
    } finally {
      setDevLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full justify-center" style={{ backgroundColor: 'var(--v-backdrop)' }}>
      <div
        className="relative flex min-h-[100dvh] w-full max-w-[430px] flex-col justify-between sm:border-x"
        style={{
          backgroundColor: 'var(--v-bg)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        {/* Minimal top bar */}
        <header
          className="flex items-center justify-between px-5 pb-3"
          style={{
            paddingTop: 'calc(16px + var(--safe-top))',
          }}
        >
          <div className="flex items-center gap-2.5">
            <VeridgerLogo size={28} />
            <div>
              <span
                className="font-display block text-[17.5px] leading-none font-extrabold tracking-tight"
                style={{ color: 'var(--v-ink-primary)' }}
              >
                Veridger
              </span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
                Catat. Pantau. Tenang.
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
              color: 'var(--v-ink-secondary)',
              boxShadow: 'var(--v-shadow-card)',
            }}
          >
            {resolvedTheme === 'dark' ? <Sun size={16} strokeWidth={1.85} /> : <Moon size={16} strokeWidth={1.85} />}
          </button>
        </header>

        {/* Main login area */}
        <main className="flex flex-1 flex-col justify-center px-5 py-6">
          <div className="space-y-5">
            {/* Soft botanical welcome card with chibi mascot */}
            <div
              className="relative overflow-hidden rounded-[26px] px-5 pt-6 pb-5 text-white"
              style={{
                background: 'var(--v-hero-gradient)',
                boxShadow: 'var(--v-shadow-hero)',
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-2">
                  <div
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold tracking-wide uppercase"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.18)',
                      color: '#FFFFFF',
                    }}
                  >
                    <Lock size={11} strokeWidth={2.2} />
                    <span>{capabilities.restrictedAccess ? 'Akses Akun Pemilik' : 'Akses Pribadi'}</span>
                  </div>

                  <h1 className="font-display text-[24px] leading-[1.18] font-extrabold tracking-tight text-white">
                    Teman Catatan Keuangan Anda
                  </h1>

                  <p className="text-[12.5px] leading-relaxed text-white/88">
                    Masuk dengan Google agar transaksi, kalender, dan suara AI tersimpan aman khusus untuk Anda.
                  </p>
                </div>

                <div className="shrink-0">
                  <VeridgerMascot size={92} mood="happy" className="animate-mascot-float drop-shadow-sm" />
                </div>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border p-3.5 text-[13px] leading-snug"
                style={{
                  backgroundColor: 'var(--v-expense-soft)',
                  borderColor: 'color-mix(in srgb, var(--v-expense) 35%, transparent)',
                  color: 'var(--v-expense)',
                }}
              >
                <AlertCircle size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {/* Login Action Card */}
            <div className="v-card space-y-3 rounded-[22px] p-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={!googleReady || oauthRedirecting}
                className="flex h-12 w-full items-center justify-center gap-3 rounded-full border px-4 text-[14px] font-semibold transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: resolvedTheme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(29, 43, 34, 0.14)',
                  color: '#1D2B22',
                  boxShadow: '0 2px 8px rgba(24, 72, 42, 0.08)',
                }}
              >
                <GoogleMark />
                <span>{oauthRedirecting ? 'Mengarahkan ke Google...' : 'Masuk dengan Google'}</span>
              </button>

              {!googleReady && (
                <div
                  className="space-y-2.5 rounded-2xl border p-3.5 text-[12.5px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--v-surface-2)',
                    borderColor: 'var(--v-hairline)',
                    color: 'var(--v-ink-secondary)',
                  }}
                >
                  <div className="font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                    Google OAuth belum dikonfigurasi di server
                  </div>
                  <p>
                    Tambahkan <code className="font-mono text-[11.5px]">GOOGLE_CLIENT_ID</code>,{' '}
                    <code className="font-mono text-[11.5px]">GOOGLE_CLIENT_SECRET</code>, dan{' '}
                    <code className="font-mono text-[11.5px]">ALLOWED_EMAILS</code> pada Environment Variables server
                    untuk mengaktifkan login Google.
                  </p>
                  <button
                    type="button"
                    onClick={handleRefreshStatus}
                    disabled={checkingServer}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors"
                    style={{
                      backgroundColor: 'var(--v-surface-1)',
                      borderColor: 'var(--v-hairline)',
                      color: 'var(--v-ink-primary)',
                    }}
                  >
                    <RefreshCw size={13} className={checkingServer ? 'animate-spin' : ''} />
                    <span>{checkingServer ? 'Memeriksa server...' : 'Cek Ulang Status Server'}</span>
                  </button>
                </div>
              )}

              {capabilities.devAuthEnabled && (
                <form
                  onSubmit={handleDevLogin}
                  className="space-y-2.5 border-t pt-3.5"
                  style={{ borderColor: 'var(--v-hairline)' }}
                >
                  <div
                    className="text-[11px] font-semibold tracking-wide uppercase"
                    style={{ color: 'var(--v-ink-muted)' }}
                  >
                    Mode Pengembang Lokal
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <input
                      type="email"
                      required
                      value={devEmail}
                      onChange={(e) => setDevEmail(e.target.value)}
                      placeholder="Email akun dev"
                      className="h-10 rounded-xl border px-3 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--v-surface-2)',
                        borderColor: 'var(--v-hairline)',
                        color: 'var(--v-ink-primary)',
                      }}
                    />
                    <input
                      type="text"
                      required
                      value={devName}
                      onChange={(e) => setDevName(e.target.value)}
                      placeholder="Nama tampilan"
                      className="h-10 rounded-xl border px-3 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--v-surface-2)',
                        borderColor: 'var(--v-hairline)',
                        color: 'var(--v-ink-primary)',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={devLoading}
                    className="h-10 w-full rounded-full text-[13px] font-semibold transition-opacity disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--v-accent)',
                      color: '#FFFFFF',
                    }}
                  >
                    {devLoading ? 'Masuk...' : 'Masuk Mode Lokal (Dev)'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </main>

        {/* Quiet security assurances */}
        <footer
          className="space-y-2 px-6 pt-3 text-[12px]"
          style={{
            color: 'var(--v-ink-muted)',
            paddingBottom: 'calc(20px + var(--safe-bottom))',
          }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck size={14} strokeWidth={1.85} style={{ color: 'var(--v-accent)' }} />
            <span>Autentikasi Google OAuth 2.0 PKCE + token sesi terenkripsi</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 size={14} strokeWidth={1.85} style={{ color: 'var(--v-accent)' }} />
            <span>Data terisolasi penuh untuk akun yang masuk</span>
          </div>
          <div className="flex items-center gap-2">
            <Trash2 size={14} strokeWidth={1.85} style={{ color: 'var(--v-accent)' }} />
            <span>Cache lokal otomatis dibersihkan saat keluar</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
