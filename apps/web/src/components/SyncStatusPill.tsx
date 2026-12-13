import { Cloud, CloudOff, HardDrive, Loader2, AlertCircle } from 'lucide-react';
import type { SyncSnapshot } from '../sync/syncEngine';

export function SyncStatusPill({
  snapshot,
  onClick,
}: {
  snapshot: SyncSnapshot;
  onClick: () => void;
}) {
  const { state, pendingCount, failedCount } = snapshot;

  let label = 'Lokal';
  let color = 'var(--v-ink-secondary)';
  let bg = 'var(--v-surface-2)';
  let icon = <HardDrive size={12} strokeWidth={1.8} />;

  if (state === 'syncing') {
    label = 'Sync...';
    color = 'var(--v-accent)';
    bg = 'var(--v-accent-soft)';
    icon = <Loader2 size={12} strokeWidth={1.8} className="animate-spin" />;
  } else if (state === 'synced') {
    label = 'Tersinkron';
    color = 'var(--v-income)';
    bg = 'var(--v-income-soft)';
    icon = <Cloud size={12} strokeWidth={1.8} />;
  } else if (state === 'queued') {
    label = `${pendingCount} Antrean`;
    color = 'var(--v-warning)';
    bg = 'var(--v-warning-soft)';
    icon = <Cloud size={12} strokeWidth={1.8} />;
  } else if (state === 'error') {
    label = `${failedCount} Gagal`;
    color = 'var(--v-expense)';
    bg = 'var(--v-expense-soft)';
    icon = <AlertCircle size={12} strokeWidth={1.8} />;
  } else if (state === 'offline') {
    label = pendingCount > 0 ? `Offline · ${pendingCount}` : 'Offline';
    color = 'var(--v-warning)';
    bg = 'var(--v-warning-soft)';
    icon = <CloudOff size={12} strokeWidth={1.8} />;
  } else if (state === 'local' && pendingCount > 0) {
    label = `Lokal · ${pendingCount}`;
    color = 'var(--v-ink-secondary)';
    bg = 'var(--v-surface-2)';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title="Lihat status & antrean sinkronisasi"
      className="font-mono-num inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition-opacity hover:opacity-85"
      style={{
        color,
        backgroundColor: bg,
        borderColor: 'var(--v-hairline)',
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
