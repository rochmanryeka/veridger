import type { SyncOperation } from '@veridger/shared';
import { db, type SyncQueueItem, type VeridgerDatabase } from '../db/database';
import { onLocalMutation } from '../db/repository';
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

const MAX_RETRIES = 5;
const BATCH_SIZE = 50;

export class SyncEngine {
  private database: VeridgerDatabase;
  private transport: SyncTransport;
  private isRunning = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(snapshot: SyncSnapshot) => void>();
  private unsubMutation: (() => void) | null = null;
  private lastError: string | null = null;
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

  async flushNow(opts?: { ignoreBackoff?: boolean }): Promise<boolean> {
    if (this.isRunning) return false;
    if (!this.transport.isAuthenticated() || !this.getOnlineStatus()) {
      await this.emitSnapshot();
      return false;
    }

    this.isRunning = true;
    this.lastError = null;
    await this.emitSnapshot();

    try {
      // 1. Push pending queue items in FIFO batches
      let pushedTotal = 0;
      const nowMs = Date.now();

      while (true) {
        const candidates = await this.database.syncQueue
          .where('status')
          .equals('pending')
          .filter((item) => opts?.ignoreBackoff || item.nextRetryAt <= nowMs)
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
          return false;
        }
      }

      if (pushedTotal > 0) {
        await this.appendLog('push', `Mengirim ${pushedTotal} perubahan ke cloud`, pushedTotal);
      }

      // 2. Delta pull from server cursor
      const cursorMeta = await this.database.syncMeta.get('lastPulledCursor');
      let cursor = Number.parseInt(cursorMeta?.value ?? '0', 10) || 0;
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
              if (changes.wallets.length) await this.database.wallets.bulkPut(changes.wallets);
              if (changes.categories.length) await this.database.categories.bulkPut(changes.categories);
              if (changes.transactions.length) await this.database.transactions.bulkPut(changes.transactions);
              if (changes.budgets.length) await this.database.budgets.bulkPut(changes.budgets);
              if (changes.savingsGoals.length) await this.database.savingsGoals.bulkPut(changes.savingsGoals);
              if (changes.debts.length) await this.database.debts.bulkPut(changes.debts);
              if (changes.debtPayments.length) await this.database.debtPayments.bulkPut(changes.debtPayments);
              await this.database.syncMeta.put({ key: 'lastPulledCursor', value: String(pullRes.nextCursor) });
            },
          );
          pulledTotal += batchCount;
        } else if (pullRes.nextCursor > cursor) {
          await this.database.syncMeta.put({ key: 'lastPulledCursor', value: String(pullRes.nextCursor) });
        }

        cursor = pullRes.nextCursor;
        if (!pullRes.hasMore) break;
      }

      if (pulledTotal > 0) {
        await this.appendLog('pull', `Menerima ${pulledTotal} pembaruan dari cloud`, pulledTotal);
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
