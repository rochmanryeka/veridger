import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '@veridger/shared';
import { VeridgerDatabase } from '../db/database';
import {
  clearAllLocalData,
  ensureSeeded,
  enqueueAllLocalForCloudMerge,
  hasLocalUserData,
  saveTransaction,
  saveTransactionsBatch,
  SEED_EPOCH_ISO,
} from '../db/repository';
import type { SyncTransport } from './apiClient';
import { SyncEngine } from './syncEngine';

describe('@veridger/web SyncQueue Engine', () => {
  it('enqueues transactions atomically, coalesces rapid edits, and flushes to transport', async () => {
    const testDb = new VeridgerDatabase(`veridger_test_${Date.now()}_1`);
    await ensureSeeded(testDb);

    const tx = await saveTransaction(
      {
        type: 'expense',
        amount: 10000,
        walletId: 'wallet-cash-default',
        categoryId: 'cat-exp-food',
        note: 'Beli nasi padang',
        occurredAt: '2026-12-13T12:00:00.000Z',
        source: 'voice',
      },
      testDb,
    );

    // Rapid edit before flush coalesces into single pending queue entry
    await saveTransaction(
      {
        id: tx.id,
        type: 'expense',
        amount: 12000,
        walletId: 'wallet-cash-default',
        categoryId: 'cat-exp-food',
        note: 'Beli nasi padang + es teh',
        occurredAt: '2026-12-13T12:00:00.000Z',
        source: 'voice',
      },
      testDb,
    );

    expect(await testDb.syncQueue.count()).toBe(1);

    const pushedBatches: SyncPushRequest[] = [];
    const transport: SyncTransport = {
      isAuthenticated: () => true,
      async push(body: SyncPushRequest): Promise<SyncPushResponse> {
        pushedBatches.push(body);
        return {
          serverTime: new Date().toISOString(),
          latestCursor: 5,
          results: body.operations.map((op, i) => ({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'accepted',
            serverSeq: i + 1,
          })),
        };
      },
      async pull(): Promise<SyncPullResponse> {
        return {
          serverTime: new Date().toISOString(),
          nextCursor: 5,
          hasMore: false,
          changes: {
            wallets: [],
            categories: [],
            transactions: [],
            budgets: [],
            savingsGoals: [],
            debts: [],
            debtPayments: [],
          },
        };
      },
    };

    const engine = new SyncEngine({ database: testDb, transport, deviceId: 'test-dev' });
    const ok = await engine.flushNow();

    expect(ok).toBe(true);
    expect(pushedBatches).toHaveLength(1);
    expect(pushedBatches[0].operations).toHaveLength(1);
    expect((pushedBatches[0].operations[0].payload as { amount: number }).amount).toBe(12000);
    expect(await testDb.syncQueue.count()).toBe(0);

    const snap = await engine.getSnapshot();
    expect(snap.state).toBe('synced');
    await testDb.delete();
  });

  it('schedules exponential backoff on push failure and succeeds on manual retry', async () => {
    const testDb = new VeridgerDatabase(`veridger_test_${Date.now()}_2`);
    await ensureSeeded(testDb);

    await saveTransactionsBatch(
      [
        {
          type: 'expense',
          amount: 10000,
          walletId: 'wallet-cash-default',
          categoryId: 'cat-exp-food',
          note: 'Nasi padang',
          occurredAt: '2026-12-13T12:00:00.000Z',
          source: 'voice',
        },
        {
          type: 'expense',
          amount: 24000,
          walletId: 'wallet-cash-default',
          categoryId: 'cat-exp-food',
          note: 'Mie ayam',
          occurredAt: '2026-12-12T12:00:00.000Z',
          source: 'voice',
        },
      ],
      testDb,
    );

    let shouldFail = true;
    const transport: SyncTransport = {
      isAuthenticated: () => true,
      async push(body): Promise<SyncPushResponse> {
        if (shouldFail) throw new Error('Network offline');
        return {
          serverTime: new Date().toISOString(),
          latestCursor: 10,
          results: body.operations.map((op, i) => ({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'accepted',
            serverSeq: i + 1,
          })),
        };
      },
      async pull(): Promise<SyncPullResponse> {
        return {
          serverTime: new Date().toISOString(),
          nextCursor: 10,
          hasMore: false,
          changes: {
            wallets: [],
            categories: [],
            transactions: [],
            budgets: [],
            savingsGoals: [],
            debts: [],
            debtPayments: [],
          },
        };
      },
    };

    const engine = new SyncEngine({ database: testDb, transport, deviceId: 'test-dev-2' });
    const firstTry = await engine.flushNow();
    expect(firstTry).toBe(false);

    const queued = await testDb.syncQueue.toArray();
    expect(queued).toHaveLength(2);
    expect(queued[0].retryCount).toBe(1);
    expect(queued[0].nextRetryAt).toBeGreaterThan(Date.now());

    // Recover network and retry ignoring backoff
    shouldFail = false;
    const secondTry = await engine.flushNow({ ignoreBackoff: true });
    expect(secondTry).toBe(true);
    expect(await testDb.syncQueue.count()).toBe(0);
    await testDb.delete();
  });

  it('automatically pulls from cursor 0 when local DB is empty and never lets seed defaults overwrite cloud wallets', async () => {
    const testDb = new VeridgerDatabase(`veridger_test_${Date.now()}_3`);
    // Simulate a fresh login where only untouched defaults exist AND a stale non-zero cursor somehow remained
    await ensureSeeded(testDb);
    await testDb.syncMeta.put({ key: 'lastPulledCursor', value: '99' });

    expect(await hasLocalUserData(testDb)).toBe(false);
    // enqueueAllLocalForCloudMerge skips untouched SEED_EPOCH_ISO defaults
    const queued = await enqueueAllLocalForCloudMerge(testDb, { skipUntouchedSeeds: true });
    expect(queued).toBe(0);

    const pullCursors: number[] = [];
    const callOrder: string[] = [];

    const transport: SyncTransport = {
      isAuthenticated: () => true,
      async push(body): Promise<SyncPushResponse> {
        callOrder.push('push');
        return {
          serverTime: new Date().toISOString(),
          latestCursor: 12,
          results: body.operations.map((op, i) => ({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'accepted',
            serverSeq: i + 1,
          })),
        };
      },
      async pull(cursor: number): Promise<SyncPullResponse> {
        callOrder.push(`pull:${cursor}`);
        pullCursors.push(cursor);
        if (cursor === 0) {
          return {
            serverTime: '2026-12-13T10:00:00.000Z',
            nextCursor: 12,
            hasMore: false,
            changes: {
              wallets: [
                {
                  id: 'wallet-cash-default',
                  name: 'Dompet Tunai Utama',
                  type: 'cash',
                  initialBalance: 750000,
                  currency: 'IDR',
                  includeInTotal: true,
                  isArchived: false,
                  icon: 'banknote',
                  sortOrder: 0,
                  createdAt: '2026-12-01T00:00:00.000Z',
                  updatedAt: '2026-12-10T08:00:00.000Z',
                  deletedAt: null,
                },
              ],
              categories: [],
              transactions: [
                {
                  id: 'tx-cloud-1',
                  type: 'expense',
                  amount: 24000,
                  walletId: 'wallet-cash-default',
                  toWalletId: null,
                  adminFee: 0,
                  categoryId: 'cat-exp-food',
                  note: 'Mie ayam cloud',
                  occurredAt: '2026-12-12T12:00:00.000Z',
                  source: 'voice',
                  createdAt: '2026-12-12T12:00:00.000Z',
                  updatedAt: '2026-12-12T12:00:00.000Z',
                  deletedAt: null,
                },
              ],
              budgets: [],
              savingsGoals: [],
              debts: [],
              debtPayments: [],
            },
          };
        }
        return {
          serverTime: '2026-12-13T10:00:00.000Z',
          nextCursor: cursor,
          hasMore: false,
          changes: {
            wallets: [],
            categories: [],
            transactions: [],
            budgets: [],
            savingsGoals: [],
            debts: [],
            debtPayments: [],
          },
        };
      },
    };

    const engine = new SyncEngine({ database: testDb, transport, deviceId: 'test-dev-3' });
    const res = await engine.flushNow({ ignoreBackoff: true });

    expect(res).toBe(true);
    // Must have pulled from cursor 0 first (ignoring stale cursor 99 because local had no user data)
    expect(pullCursors[0]).toBe(0);
    expect(callOrder[0]).toBe('pull:0');

    // Cloud wallet replaced the untouched SEED_EPOCH_ISO default wallet
    const cashWallet = await testDb.wallets.get('wallet-cash-default');
    expect(cashWallet?.initialBalance).toBe(750000);
    expect(cashWallet?.name).toBe('Dompet Tunai Utama');
    expect(cashWallet?.updatedAt).not.toBe(SEED_EPOCH_ISO);

    // Cloud transaction was restored
    const restoredTx = await testDb.transactions.get('tx-cloud-1');
    expect(restoredTx?.amount).toBe(24000);
    expect(restoredTx?.note).toBe('Mie ayam cloud');

    // Even after clearing local DB completely and calling forceFullPull, data recovers cleanly
    await clearAllLocalData(testDb);
    const fullPull = await engine.forceFullPull();
    expect(fullPull.ok).toBe(true);
    expect(fullPull.pulledCount).toBe(2);
    expect((await testDb.transactions.get('tx-cloud-1'))?.amount).toBe(24000);

    await testDb.delete();
  });
});
