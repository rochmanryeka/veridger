import type { SyncEntityType, SyncOperation, SyncPullChanges } from '@veridger/shared';
import type { Table } from 'dexie';
import { db, type VeridgerDatabase } from '../db/database';
import { ensureSeeded, hasLocalUserData, onLocalMutation } from '../db/repository';
import { getOrCreateDeviceId } from '../platform/runtime';
import { ApiHttpError, createHttpSyncTransport, type SyncTransport } from './apiClient';

export type SyncStateKind = 'local' | 'offline' | 'synced' | 'queued' | 'syncing' | 'error';

export interface SyncSnapshot {
  state: SyncStateKind;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  isOnline: boolean;
  isAuthenticated: boolean;
}

export interface FlushOptions {
  ignoreBackoff?: boolean;
  pullFirst?: boolean;
  forceFullPull?: boolean;
}

const MAX_RETRIES = 5;
const BATCH_SIZE = 50;

export class SyncEngine {
  private database: VeridgerDatabase;
  private transport: SyncTransport;
  private isRunning = false;
  private activeRunPromise: Promise<boolean> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(snapshot: SyncSnapshot) => void>();
  private unsubMutation: (() => void) | null = null;
  private lastError: string | null = null;
  private lastPulledCount = 0;
  private deviceId: string;

  constructor(options?: { database?: VeridgerDatabase; transport?: SyncTransport; deviceId?: string }) {
    this.database = options?.database ?? db;
    this.transport = options?.transport ?? createHttpSyncTransport();
    this.deviceId = options?.deviceId ?? getOrCreateDeviceId();
  }

  private getOnlineStatus(): boolean {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine;
  }

  subscribe(listener: (snapshot: SyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    void this.emitSnapshot();
    return () => this.listeners.delete(listener);
  }

  async getSnapshot(): Promise<SyncSnapshot> {
    const [pendingCount, failedCount, lastSyncedMeta] = await Promise.all([
      this.database.syncQueue.where('status').anyOf(['pending', 'processing']).count(),
      this.database.syncQueue.where('status').equals('failed').count(),
      this.database.syncMeta.get('lastSyncedAt'),
    ]);

    const isOnline = this.getOnlineStatus();
    const isAuthenticated = this.transport.isAuthenticated();

    let state: SyncStateKind;
    if (!isAuthenticated) {
      state = 'local';
    } else if (!isOnline) {
      state = 'offline';
    } else if (this.isRunning) {
      state = 'syncing';
    } else if (failedCount > 0) {
      state = 'error';
    } else if (pendingCount > 0) {
      state = 'queued';
    } else {
      state = 'synced';
    }

    return {
      state,
      pendingCount,
      failedCount,
      lastSyncedAt: lastSyncedMeta?.value ?? null,
      lastError: this.lastError,
      isOnline,
      isAuthenticated,
    };
  }

  async emitSnapshot(): Promise<void> {
    const snap = await this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  start(): void {
    if (this.unsubMutation) return;

    this.unsubMutation = onLocalMutation(() => {
      void this.emitSnapshot();
      this.scheduleFlush(350);
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      document.addEventListener('visibilitychange', this.handleVisibility);
    }

    this.pollTimer = setInterval(() => {
      void this.flushNow();
    }, 60_000);

    this.scheduleFlush(500);
  }

  stop(): void {
    if (this.unsubMutation) {
      this.unsubMutation();
      this.unsubMutation = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
  }

  private handleOnline = () => {
    void this.emitSnapshot();
    this.scheduleFlush(200);
  };

  private handleOffline = () => {
    void this.emitSnapshot();
  };

  private handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.scheduleFlush(250);
    }
  };

  scheduleFlush(delayMs = 300): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flushNow();
    }, delayMs);
  }

  async retryAllFailed(): Promise<void> {
    const failed = await this.database.syncQueue.where('status').equals('failed').toArray();
    for (const item of failed) {
      if (item.queueId !== undefined) {
        await this.database.syncQueue.update(item.queueId, {
          status: 'pending',
          retryCount: 0,
          nextRetryAt: 0,
          lastError: null,
        });
      }
    }
    this.lastError = null;
    await this.emitSnapshot();
    await this.flushNow({ ignoreBackoff: true });
  }

  async retryQueueItem(queueId: number): Promise<void> {
    await this.database.syncQueue.update(queueId, {
      status: 'pending',
      retryCount: 0,
      nextRetryAt: 0,
      lastError: null,
    });
    this.lastError = null;
    await this.emitSnapshot();
    await this.flushNow({ ignoreBackoff: true });
  }

  async discardQueueItem(queueId: number): Promise<void> {
    await this.database.syncQueue.delete(queueId);
    const remainingFailed = await this.database.syncQueue.where('status').equals('failed').count();
    if (remainingFailed === 0) {
      this.lastError = null;
    }
    await this.appendLog('info', '1 item antrean gagal dihapus dari antrean', 1);
    await this.emitSnapshot();
  }

  async clearFailedQueue(): Promise<number> {
    const failed = await this.database.syncQueue.where('status').equals('failed').toArray();
    const ids = failed.map((f) => f.queueId).filter((id): id is number => id !== undefined);
    if (ids.length > 0) {
      await this.database.syncQueue.bulkDelete(ids);
      await this.appendLog('info', `${ids.length} item antrean gagal dibersihkan`, ids.length);
    }
    this.lastError = null;
    await this.emitSnapshot();
    return ids.length;
  }

  async forceFullPull(): Promise<{ ok: boolean; pulledCount: number }> {
    const ok = await this.flushNow({ ignoreBackoff: true, pullFirst: true, forceFullPull: true });
    return { ok, pulledCount: this.lastPulledCount };
  }

  private async appendLog(kind: 'push' | 'pull' | 'error' | 'info', message: string, count = 0): Promise<void> {
    await this.database.syncLog.add({
      timestamp: new Date().toISOString(),
      kind,
      message,
      count,
    });
    // Trim old logs beyond 40 entries
    const total = await this.database.syncLog.count();
    if (total > 40) {
      const oldest = await this.database.syncLog.orderBy('logId').limit(total - 40).toArray();
      await this.database.syncLog.bulkDelete(
        oldest.map((l) => l.logId).filter((id): id is number => id !== undefined),
      );
    }
  }

  private async mergeTableLww<T extends { id: string; updatedAt: string }>(
    table: Table<T, string>,
    entityType: SyncEntityType,
    incoming: T[],
    dirtyKeys: Set<string>,
  ): Promise<number> {
    if (incoming.length === 0) return 0;
    let applied = 0;
    for (const row of incoming) {
      const existing = await table.get(row.id);
      if (existing) {
        const localTime = new Date(existing.updatedAt).getTime();
        const remoteTime = new Date(row.updatedAt).getTime();
        const isDirty = dirtyKeys.has(`${entityType}:${row.id}`);
        // Never let an older cloud copy overwrite a newer local edit
        if ((isDirty && localTime >= remoteTime) || localTime > remoteTime) {
          continue;
        }
      }
      await table.put(row);
      applied++;
    }
    return applied;
  }

  private async applyPulledChanges(changes: SyncPullChanges, nextCursor: number): Promise<number> {
    const pendingItems = await this.database.syncQueue
      .where('status')
      .anyOf(['pending', 'processing'])
      .toArray();
    const dirtyKeys = new Set(pendingItems.map((i) => `${i.entityType}:${i.entityId}`));

    let appliedTotal = 0;
    await this.database.transaction(
      'rw',
      [
        this.database.wallets,
        this.database.categories,
        this.database.transactions,
        this.database.budgets,
        this.database.savingsGoals,
        this.database.debts,
        this.database.debtPayments,
        this.database.syncMeta,
      ],
      async () => {
        appliedTotal += await this.mergeTableLww(this.database.wallets, 'wallets', changes.wallets, dirtyKeys);
        appliedTotal += await this.mergeTableLww(this.database.categories, 'categories', changes.categories, dirtyKeys);
        appliedTotal += await this.mergeTableLww(
          this.database.transactions,
          'transactions',
          changes.transactions,
          dirtyKeys,
        );
        appliedTotal += await this.mergeTableLww(this.database.budgets, 'budgets', changes.budgets, dirtyKeys);
        appliedTotal += await this.mergeTableLww(
          this.database.savingsGoals,
          'savingsGoals',
          changes.savingsGoals,
          dirtyKeys,
        );
        appliedTotal += await this.mergeTableLww(this.database.debts, 'debts', changes.debts, dirtyKeys);
        appliedTotal += await this.mergeTableLww(
          this.database.debtPayments,
          'debtPayments',
          changes.debtPayments,
          dirtyKeys,
        );
        await this.database.syncMeta.put({ key: 'lastPulledCursor', value: String(nextCursor) });
      },
    );
    return appliedTotal;
  }

  private async pullFromCloud(startCursor: number): Promise<number> {
    let cursor = startCursor;
    let pulledTotal = 0;

    while (true) {
      const pullRes = await this.transport.pull(cursor, 200);
      const { changes } = pullRes;

      const batchCount =
        changes.wallets.length +
        changes.categories.length +
        changes.transactions.length +
        changes.budgets.length +
        changes.savingsGoals.length +
        changes.debts.length +
        changes.debtPayments.length;

      if (batchCount > 0) {
        const applied = await this.applyPulledChanges(changes, pullRes.nextCursor);
        pulledTotal += applied;
      } else if (pullRes.nextCursor > cursor) {
        await this.database.syncMeta.put({ key: 'lastPulledCursor', value: String(pullRes.nextCursor) });
      }

      cursor = pullRes.nextCursor;
      if (!pullRes.hasMore) break;
    }

    return pulledTotal;
  }

  private async pushPendingQueue(opts?: FlushOptions): Promise<{ ok: boolean; pushedTotal: number }> {
    let pushedTotal = 0;
    const nowMs = Date.now();

    while (true) {
      const candidates = await this.database.syncQueue
        .where('status')
        .equals('pending')
        .filter((item) => Boolean(opts?.ignoreBackoff) || item.nextRetryAt <= nowMs)
        .limit(BATCH_SIZE)
        .toArray();

      if (candidates.length === 0) break;

      const queueIds = candidates
        .map((c) => c.queueId)
        .filter((id): id is number => id !== undefined);

      await this.database.syncQueue.bulkUpdate(
        queueIds.map((key) => ({ key, changes: { status: 'processing' as const } })),
      );

      const operations: SyncOperation[] = candidates.map((item) => ({
        operationId: item.operationId,
        entityType: item.entityType,
        entityId: item.entityId,
        action: item.action,
        clientTimestamp: item.clientTimestamp,
        payload: item.payload,
      }));

      try {
        const response = await this.transport.push({
          deviceId: this.deviceId,
          operations,
        });

        const byOpId = new Map(response.results.map((r) => [r.operationId, r]));
        const toDelete: number[] = [];

        for (const item of candidates) {
          const res = byOpId.get(item.operationId);
          if (!res || res.status === 'accepted' || res.status === 'duplicate' || res.status === 'conflict') {
            if (item.queueId !== undefined) toDelete.push(item.queueId);
            pushedTotal++;
          } else if (item.queueId !== undefined) {
            await this.database.syncQueue.update(item.queueId, {
              status: 'failed',
              lastError: res.reason ?? 'Ditolak oleh server',
              retryCount: item.retryCount + 1,
            });
          }
        }

        if (toDelete.length > 0) {
          await this.database.syncQueue.bulkDelete(toDelete);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Gagal menghubungi server sync';
        this.lastError = errMsg;

        // On 401 auth error, put items back to pending without incrementing retries
        const isAuthErr = err instanceof ApiHttpError && err.status === 401;
        for (const item of candidates) {
          if (item.queueId === undefined) continue;
          if (isAuthErr) {
            await this.database.syncQueue.update(item.queueId, {
              status: 'pending',
              lastError: errMsg,
            });
          } else {
            const nextRetryCount = item.retryCount + 1;
            const backoffMs = Math.min(300_000, 2000 * 2 ** (nextRetryCount - 1));
            await this.database.syncQueue.update(item.queueId, {
              status: nextRetryCount >= MAX_RETRIES ? 'failed' : 'pending',
              retryCount: nextRetryCount,
              nextRetryAt: Date.now() + backoffMs,
              lastError: errMsg,
            });
          }
        }
        await this.appendLog('error', `Push gagal: ${errMsg}`, candidates.length);
        return { ok: false, pushedTotal };
      }
    }

    return { ok: true, pushedTotal };
  }

  async flushNow(opts?: FlushOptions): Promise<boolean> {
    if (this.isRunning) {
      if (opts?.forceFullPull || opts?.pullFirst) {
        await this.activeRunPromise?.catch(() => false);
      } else {
        return false;
      }
    }
    if (!this.transport.isAuthenticated() || !this.getOnlineStatus()) {
      await this.emitSnapshot();
      return false;
    }

    const run = this.executeFlush(opts);
    this.activeRunPromise = run;
    try {
      return await run;
    } finally {
      if (this.activeRunPromise === run) {
        this.activeRunPromise = null;
      }
    }
  }

  private async executeFlush(opts?: FlushOptions): Promise<boolean> {
    this.isRunning = true;
    this.lastError = null;
    this.lastPulledCount = 0;
    await this.emitSnapshot();

    try {
      // Recover any items left stuck in 'processing' if a previous tab closed mid-flight
      const staleProcessing = await this.database.syncQueue.where('status').equals('processing').toArray();
      if (staleProcessing.length > 0) {
        const staleIds = staleProcessing
          .map((item) => item.queueId)
          .filter((id): id is number => id !== undefined);
        if (staleIds.length > 0) {
          await this.database.syncQueue.bulkUpdate(
            staleIds.map((key) => ({ key, changes: { status: 'pending' as const } })),
          );
        }
      }

      const [localHasData, cursorMeta] = await Promise.all([
        hasLocalUserData(this.database),
        this.database.syncMeta.get('lastPulledCursor'),
      ]);
      const savedCursor = Number.parseInt(cursorMeta?.value ?? '0', 10) || 0;

      // Critical anti-data-loss safeguard:
      // Whenever local DB has no user data (fresh device, cleared cache, or re-login),
      // ALWAYS pull from cursor 0 first before pushing anything!
      const shouldForceFullPull = Boolean(opts?.forceFullPull) || !localHasData;
      const shouldPullFirst = Boolean(opts?.pullFirst) || shouldForceFullPull || savedCursor === 0;

      let pushedTotal = 0;
      let pulledTotal = 0;

      if (shouldPullFirst) {
        const startCursor = shouldForceFullPull ? 0 : savedCursor;
        pulledTotal += await this.pullFromCloud(startCursor);

        // Ensure default wallets/categories exist only AFTER cloud pull
        await ensureSeeded(this.database);

        const pushRes = await this.pushPendingQueue(opts);
        pushedTotal += pushRes.pushedTotal;
        if (!pushRes.ok) {
          return false;
        }

        if (pushedTotal > 0) {
          const latestCursorMeta = await this.database.syncMeta.get('lastPulledCursor');
          const nextCursor = Number.parseInt(latestCursorMeta?.value ?? '0', 10) || 0;
          pulledTotal += await this.pullFromCloud(nextCursor);
        }
      } else {
        const pushRes = await this.pushPendingQueue(opts);
        pushedTotal += pushRes.pushedTotal;
        if (!pushRes.ok) {
          return false;
        }
        pulledTotal += await this.pullFromCloud(savedCursor);
      }

      this.lastPulledCount = pulledTotal;

      if (pushedTotal > 0) {
        await this.appendLog('push', `Mengirim ${pushedTotal} perubahan ke cloud`, pushedTotal);
      }
      if (pulledTotal > 0) {
        await this.appendLog(
          'pull',
          shouldForceFullPull
            ? `Memulihkan ${pulledTotal} data dari akun Google`
            : `Menerima ${pulledTotal} pembaruan dari cloud`,
          pulledTotal,
        );
      }

      await this.database.syncMeta.put({ key: 'lastSyncedAt', value: new Date().toISOString() });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sinkronisasi gagal';
      this.lastError = msg;
      await this.appendLog('error', msg);
      return false;
    } finally {
      this.isRunning = false;
      await this.emitSnapshot();
    }
  }
}

export const syncEngine = new SyncEngine();
