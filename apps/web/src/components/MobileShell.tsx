import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  CalendarRange,
  Eye,
  EyeOff,
  Home,
  Mic,
  Plus,
  Settings,
  Target,
  X,
} from 'lucide-react';
import { useApp, type AppTab } from '../store/AppContext';
import { triggerHaptic } from '../platform/runtime';
import { SyncStatusPill } from './SyncStatusPill';
import { VeridgerLogo } from './VeridgerLogo';

export function MobileShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    hideBalances,
    toggleHideBalances,
    syncSnapshot,
    openSyncSheet,
    openSettingsSheet,
    openVoiceSheet,
    session,
    toast,
    dismissToast,
  } = useApp();

  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  const handleTab = (tab: AppTab) => {
    triggerHaptic('light');
    setActiveTab(tab);
  };

  return (
    <div className="flex min-h-[100dvh] w-full justify-center" style={{ backgroundColor: 'var(--v-backdrop)' }}>
      {/* Mobile-first app frame (full-bleed on phones, 430px precision frame on desktop) */}
      <div
        className="relative flex min-h-[100dvh] w-full max-w-[430px] flex-col sm:border-x"
        style={{
          backgroundColor: 'var(--v-bg)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        {/* Sticky Top App Bar */}
        <header
          className="sticky top-0 z-30 flex items-center justify-between px-4 pb-2.5 backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--v-bg) 88%, transparent)',
            paddingTop: 'calc(12px + var(--safe-top))',
          }}
        >
          <div className="flex items-center gap-2">
            <VeridgerLogo size={26} />
            <span
              className="font-display text-[17.5px] font-extrabold tracking-[-0.02em]"
              style={{ color: 'var(--v-ink-primary)' }}
            >
              Veridger
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <SyncStatusPill snapshot={syncSnapshot} onClick={openSyncSheet} />

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                openVoiceSheet();
              }}
              aria-label="Catat transaksi lewat suara"
              title="Catat lewat Mic AI"
              className="flex h-8 w-8 items-center justify-center rounded-full border transition-transform active:scale-95"
              style={{
                backgroundColor: 'var(--v-accent-soft)',
                borderColor: 'var(--v-accent-border)',
                color: 'var(--v-accent)',
              }}
            >
              <Mic size={15} strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={toggleHideBalances}
              aria-label={hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              title={hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              className="flex h-8 w-8 items-center justify-center rounded-full border transition-colors"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              {hideBalances ? <EyeOff size={15} strokeWidth={1.75} /> : <Eye size={15} strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={openSettingsSheet}
              aria-label="Pengaturan dan akun"
              title="Pengaturan & Akun Google"
              className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border transition-colors"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-accent-border)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              {session?.user.avatarUrl ? (
                <img src={session.user.avatarUrl} alt={session.user.name} className="h-full w-full object-cover" />
              ) : session ? (
                <span className="font-display text-[11px] font-extrabold" style={{ color: 'var(--v-accent)' }}>
                  {session.user.name.slice(0, 2).toUpperCase()}
                </span>
              ) : (
                <Settings size={15} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </header>

        {/* Main scrollable viewport */}
        <main ref={mainRef} className="flex-1 overflow-y-auto pb-[98px]">
          {children}
        </main>

        {/* Soft Toast / Undo Notice above Bottom Nav */}
        {toast && (
          <div className="pointer-events-none fixed inset-x-0 bottom-[84px] z-40 flex justify-center px-4">
            <div
              className="pointer-events-auto flex w-full max-w-[398px] items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 text-[12.5px] font-medium"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor:
                  toast.tone === 'error'
                    ? 'var(--v-expense)'
                    : toast.tone === 'success'
                      ? 'var(--v-accent-border)'
                      : 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
                boxShadow: 'var(--v-shadow-card)',
              }}
            >
              <span className="line-clamp-2 flex-1">{toast.message}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismissToast();
                    }}
                    className="rounded-full px-3 py-1 text-[11.5px] font-semibold"
                    style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                  >
                    {toast.actionLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissToast}
                  aria-label="Tutup notifikasi"
                  className="p-0.5"
                  style={{ color: 'var(--v-ink-muted)' }}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Fixed Mobile Bottom Navigation (5 precision slots with floating circular + CTA) */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 z-30 w-full max-w-[430px] rounded-t-[24px] border-t backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--v-surface-1) 96%, transparent)',
            borderColor: 'var(--v-hairline)',
            boxShadow: '0 -6px 24px rgba(24, 72, 42, 0.06)',
            paddingBottom: 'calc(8px + var(--safe-bottom))',
          }}
        >
          <div className="grid grid-cols-5 items-center px-2 pt-2">
            <NavTabButton
              active={activeTab === 'home'}
              label="Beranda"
              icon={<Home size={19} strokeWidth={activeTab === 'home' ? 2.15 : 1.65} />}
              onClick={() => handleTab('home')}
            />
            <NavTabButton
              active={activeTab === 'transactions'}
              label="Kalender"
              icon={<CalendarRange size={19} strokeWidth={activeTab === 'transactions' ? 2.15 : 1.65} />}
              onClick={() => handleTab('transactions')}
            />

            {/* Primary Circular Emerald Quick-Add CTA (defaults to Voice AI Mic) */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openVoiceSheet();
                }}
                aria-label="Tambah transaksi via suara"
                title="Tambah transaksi lewat Mic AI"
                className="-mt-6 flex h-[52px] w-[52px] items-center justify-center rounded-full transition-transform active:scale-95"
                style={{
                  background: 'var(--v-hero-gradient)',
                  color: '#FFFFFF',
                  boxShadow: 'var(--v-shadow-cta)',
                }}
              >
                <Plus size={24} strokeWidth={2.5} />
              </button>
            </div>

            <NavTabButton
              active={activeTab === 'reports'}
              label="Laporan"
              icon={<BarChart3 size={19} strokeWidth={activeTab === 'reports' ? 2.15 : 1.65} />}
              onClick={() => handleTab('reports')}
            />
            <NavTabButton
              active={activeTab === 'plans'}
              label="Rencana"
              icon={<Target size={19} strokeWidth={activeTab === 'plans' ? 2.15 : 1.65} />}
              onClick={() => handleTab('plans')}
            />
          </div>
        </nav>
      </div>
    </div>
  );
}

function NavTabButton({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-0.5 py-1 transition-colors"
      style={{
        color: active ? 'var(--v-accent)' : 'var(--v-ink-muted)',
      }}
    >
      <span
        className="flex h-7 w-10 items-center justify-center rounded-full transition-colors"
        style={{
          backgroundColor: active ? 'var(--v-accent-soft)' : 'transparent',
        }}
      >
        {icon}
      </span>
      <span className="text-[10.5px] font-semibold leading-tight">{label}</span>
    </button>
  );
}
