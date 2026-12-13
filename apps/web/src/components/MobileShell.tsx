import React from 'react';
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
    openNewTransaction,
    openVoiceSheet,
    session,
    toast,
    dismissToast,
  } = useApp();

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
          className="sticky top-0 z-30 flex items-center justify-between border-b px-4 pb-2.5 backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--v-bg) 88%, transparent)',
            borderColor: 'var(--v-hairline)',
            paddingTop: 'calc(10px + var(--safe-top))',
          }}
        >
          <div className="flex items-center gap-2">
            <VeridgerLogo size={24} />
            <span className="text-[16px] font-bold tracking-[-0.025em]" style={{ color: 'var(--v-ink-primary)' }}>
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
              className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors"
              style={{
                backgroundColor: 'var(--v-accent-soft)',
                borderColor: 'var(--v-accent-border)',
                color: 'var(--v-accent)',
              }}
            >
              <Mic size={15} strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={toggleHideBalances}
              aria-label={hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              title={hideBalances ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              {hideBalances ? <EyeOff size={15} strokeWidth={1.7} /> : <Eye size={15} strokeWidth={1.7} />}
            </button>

            <button
              type="button"
              onClick={openSettingsSheet}
              aria-label="Pengaturan dan akun"
              title="Pengaturan & Akun Google"
              className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border transition-colors"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              {session?.user.avatarUrl ? (
                <img src={session.user.avatarUrl} alt={session.user.name} className="h-full w-full object-cover" />
              ) : session ? (
                <span className="text-[11px] font-bold" style={{ color: 'var(--v-accent)' }}>
                  {session.user.name.slice(0, 2).toUpperCase()}
                </span>
              ) : (
                <Settings size={15} strokeWidth={1.7} />
              )}
            </button>
          </div>
        </header>

        {/* Main scrollable viewport */}
        <main className="flex-1 overflow-y-auto pb-[94px]">{children}</main>

        {/* Crisp Toast / Undo Notice above Bottom Nav */}
        {toast && (
          <div className="pointer-events-none fixed inset-x-0 bottom-[78px] z-40 flex justify-center px-4">
            <div
              className="pointer-events-auto flex w-full max-w-[398px] items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] font-medium shadow-lg"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor:
                  toast.tone === 'error'
                    ? 'var(--v-expense)'
                    : toast.tone === 'success'
                      ? 'var(--v-accent-border)'
                      : 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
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
                    className="rounded-md px-2.5 py-1 text-[11.5px] font-semibold"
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

        {/* Fixed Mobile Bottom Navigation (5 precision slots) */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 z-30 w-full max-w-[430px] border-t backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--v-surface-1) 94%, transparent)',
            borderColor: 'var(--v-hairline)',
            paddingBottom: 'calc(6px + var(--safe-bottom))',
          }}
        >
          <div className="grid grid-cols-5 items-center px-1.5 pt-1.5">
            <NavTabButton
              active={activeTab === 'home'}
              label="Beranda"
              icon={<Home size={19} strokeWidth={activeTab === 'home' ? 2 : 1.65} />}
              onClick={() => handleTab('home')}
            />
            <NavTabButton
              active={activeTab === 'transactions'}
              label="Riwayat"
              icon={<CalendarRange size={19} strokeWidth={activeTab === 'transactions' ? 2 : 1.65} />}
              onClick={() => handleTab('transactions')}
            />

            {/* Primary Green Quick-Add CTA */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openNewTransaction();
                }}
                aria-label="Catat transaksi baru"
                className="-mt-5 flex h-12 w-12 items-center justify-center rounded-2xl transition-transform active:scale-95"
                style={{
                  backgroundColor: 'var(--v-accent)',
                  color: 'var(--v-accent-ink)',
                  boxShadow: 'var(--v-shadow-cta)',
                }}
              >
                <Plus size={22} strokeWidth={2.4} />
              </button>
            </div>

            <NavTabButton
              active={activeTab === 'reports'}
              label="Laporan"
              icon={<BarChart3 size={19} strokeWidth={activeTab === 'reports' ? 2 : 1.65} />}
              onClick={() => handleTab('reports')}
            />
            <NavTabButton
              active={activeTab === 'plans'}
              label="Rencana"
              icon={<Target size={19} strokeWidth={activeTab === 'plans' ? 2 : 1.65} />}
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
      {icon}
      <span className="text-[10.5px] font-medium leading-tight">{label}</span>
    </button>
  );
}
