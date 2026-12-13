import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, CheckCircle2, Cloud, CloudDownload, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { formatTimeId } from '@veridger/shared';
import { db } from '../../db/database';
import { syncEngine } from '../../sync/syncEngine';
import { useApp } from '../../store/AppContext';
import { BottomSheet } from '../../components/BottomSheet';

export function SyncQueueSheet() {
  const { syncSheetOpen, closeSyncSheet, syncSnapshot, capabilities, openSettingsSheet, showToast } = useApp();

  const queueItems = useLiveQuery(() => db.syncQueue.orderBy('queueId').toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.syncLog.orderBy('logId').reverse().limit(15).toArray(), []) ?? [];

  const handleSyncNow = async () => {
    if (!syncSnapshot.isAuthenticated) {
      closeSyncSheet();
      openSettingsSheet();
      return;
    }
    const ok = await syncEngine.flushNow({ ignoreBackoff: true });
    showToast({
      message: ok ? 'Sinkronisasi selesai.' : 'Sinkronisasi belum berhasil. Antrean tetap aman tersimpan.',
      tone: ok ? 'success' : 'error',
    });
  };

  const handleForcePull = async () => {
    if (!syncSnapshot.isAuthenticated) {
      closeSyncSheet();
      openSettingsSheet();
      return;
    }
    const res = await syncEngine.forceFullPull();
    showToast({
      message: res.ok
        ? res.pulledCount > 0
          ? `${res.pulledCount} data berhasil ditarik dari akun Google.`
          : 'Data lokal sudah paling baru sesuai cloud.'
        : 'Gagal menarik data dari cloud. Coba lagi saat online.',
      tone: res.ok ? 'success' : 'error',
    });
  };

  const storageLabel =
    capabilities.storage === 'postgres'
      ? 'Cloud Permanen (PostgreSQL)'
      : capabilities.storage === 'netlify-blobs'
        ? 'Cloud Permanen (Netlify Blobs)'
        : capabilities.storage === 'memory'
          ? 'Memori Sementara (Dev)'
          : 'Memeriksa server...';

  return (
    <BottomSheet
      open={syncSheetOpen}
      onClose={closeSyncSheet}
      title="Antrean Sinkronisasi"
      subtitle="Outbox Queue offline-first · idempoten per transaksi"
    >
      <div className="space-y-4">
        {/* Status Summary Strip */}
        <div
          className="grid grid-cols-3 divide-x rounded-xl border py-2.5 text-center"
          style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
        >
          <div>
            <div className="text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              Menunggu
            </div>
            <div className="font-mono-num mt-0.5 text-[16px] font-bold" style={{ color: 'var(--v-ink-primary)' }}>
              {syncSnapshot.pendingCount}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              Gagal
            </div>
            <div
              className="font-mono-num mt-0.5 text-[16px] font-bold"
              style={{ color: syncSnapshot.failedCount > 0 ? 'var(--v-expense)' : 'var(--v-ink-primary)' }}
            >
              {syncSnapshot.failedCount}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              Sync Terakhir
            </div>
            <div className="font-mono-num mt-0.5 text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
              {syncSnapshot.lastSyncedAt ? formatTimeId(syncSnapshot.lastSyncedAt) : '—'}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleSyncNow()}
            disabled={syncSnapshot.state === 'syncing'}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-semibold disabled:opacity-60"
            style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
          >
            {syncSnapshot.isAuthenticated ? (
              <>
                <RefreshCw size={14} className={syncSnapshot.state === 'syncing' ? 'animate-spin' : ''} />
                <span>Sinkronkan</span>
              </>
            ) : (
              <>
                <Cloud size={14} />
                <span>Masuk Google untuk Cloud Sync</span>
              </>
            )}
          </button>

          {syncSnapshot.isAuthenticated && (
            <button
              type="button"
              onClick={() => void handleForcePull()}
              disabled={syncSnapshot.state === 'syncing'}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold disabled:opacity-60"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
              }}
            >
              <CloudDownload size={14} style={{ color: 'var(--v-accent)' }} />
              <span>Tarik Cloud</span>
            </button>
          )}

          {syncSnapshot.failedCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => void syncEngine.retryAllFailed()}
                className="flex h-10 items-center justify-center gap-1 rounded-xl border px-3 text-[12px] font-semibold"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline-strong)',
                  color: 'var(--v-ink-primary)',
                }}
              >
                <RotateCcw size={13} />
                <span>Ulangi</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const count = await syncEngine.clearFailedQueue();
                  showToast({ message: `${count} antrean gagal dibersihkan.`, tone: 'default' });
                }}
                aria-label="Bersihkan semua antrean gagal"
                className="flex h-10 items-center justify-center gap-1 rounded-xl border px-3 text-[12px] font-semibold"
                style={{
                  backgroundColor: 'var(--v-expense-soft)',
                  borderColor: 'var(--v-expense)',
                  color: 'var(--v-expense)',
                }}
              >
                <Trash2 size={13} />
                <span>Hapus Gagal</span>
              </button>
            </>
          )}
        </div>

        <div
          className="flex items-center justify-between rounded-xl border px-3 py-2 text-[11.5px]"
          style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
        >
          <span style={{ color: 'var(--v-ink-secondary)' }}>Penyimpanan Cloud</span>
          <span
            className="font-semibold"
            style={{
              color:
                capabilities.storage === 'postgres' || capabilities.storage === 'netlify-blobs'
                  ? 'var(--v-income)'
                  : 'var(--v-warning)',
            }}
          >
            {storageLabel}
          </span>
        </div>

        {syncSnapshot.lastError && (
          <div
            className="flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[12px]"
            style={{
              backgroundColor: 'var(--v-expense-soft)',
              borderColor: 'var(--v-expense)',
              color: 'var(--v-expense)',
            }}
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{syncSnapshot.lastError}</span>
          </div>
        )}

        {/* Active Outbox Queue List */}
        <div>
          <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Item di Antrean ({queueItems.length})
          </h3>
          {queueItems.length === 0 ? (
            <div
              className="flex items-center justify-center gap-2 rounded-xl border px-4 py-5 text-[12.5px]"
              style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)', color: 'var(--v-income)' }}
            >
              <CheckCircle2 size={15} />
              <span>Antrean bersih — tidak ada perubahan tertunda.</span>
            </div>
          ) : (
            <div
              className="max-h-[210px] divide-y overflow-y-auto rounded-xl border"
              style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}
            >
              {queueItems.map((item) => (
                <div key={item.queueId} className="flex items-start justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                      {item.label}
                    </div>
                    <div className="font-mono-num mt-0.5 text-[10.5px]" style={{ color: 'var(--v-ink-muted)' }}>
                      {item.entityType} · {item.action} · {formatTimeId(item.clientTimestamp)}
                      {item.retryCount > 0 ? ` · coba ${item.retryCount}x` : ''}
                    </div>
                    {item.lastError && (
                      <div className="mt-0.5 break-words text-[10.5px]" style={{ color: 'var(--v-expense)' }}>
                        {item.lastError}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="rounded-md px-2 py-0.5 text-[10.5px] font-semibold"
                      style={{
                        backgroundColor:
                          item.status === 'failed'
                            ? 'var(--v-expense-soft)'
                            : item.status === 'processing'
                              ? 'var(--v-accent-soft)'
                              : 'var(--v-warning-soft)',
                        color:
                          item.status === 'failed'
                            ? 'var(--v-expense)'
                            : item.status === 'processing'
                              ? 'var(--v-accent)'
                              : 'var(--v-warning)',
                      }}
                    >
                      {item.status === 'failed' ? 'Gagal' : item.status === 'processing' ? 'Kirim' : 'Antre'}
                    </span>
                    {item.status === 'failed' && item.queueId !== undefined && (
                      <>
                        <button
                          type="button"
                          onClick={() => void syncEngine.retryQueueItem(item.queueId!)}
                          aria-label="Ulangi item ini"
                          className="flex h-6 w-6 items-center justify-center rounded-md border"
                          style={{
                            backgroundColor: 'var(--v-surface-2)',
                            borderColor: 'var(--v-hairline)',
                            color: 'var(--v-ink-secondary)',
                          }}
                        >
                          <RotateCcw size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await syncEngine.discardQueueItem(item.queueId!);
                            showToast({ message: 'Item gagal dihapus dari antrean.', tone: 'default' });
                          }}
                          aria-label="Hapus item gagal dari antrean"
                          className="flex h-6 w-6 items-center justify-center rounded-md border"
                          style={{
                            backgroundColor: 'var(--v-expense-soft)',
                            borderColor: 'var(--v-expense)',
                            color: 'var(--v-expense)',
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sync History Log */}
        {logs.length > 0 && (
          <div>
            <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
              Riwayat Aktivitas
            </h3>
            <div className="space-y-1.5">
              {logs.slice(0, 6).map((log) => (
                <div
                  key={log.logId}
                  className="flex items-center justify-between gap-2 text-[11.5px]"
                  style={{ color: log.kind === 'error' ? 'var(--v-expense)' : 'var(--v-ink-secondary)' }}
                >
                  <span className="truncate">{log.message}</span>
                  <span className="font-mono-num shrink-0 text-[10.5px]" style={{ color: 'var(--v-ink-muted)' }}>
                    {formatTimeId(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
