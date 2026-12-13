import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '@veridger/shared';
import { VeridgerDatabase } from '../db/database';
import { ensureSeeded, saveTransaction, saveTransactionsBatch } from '../db/repository';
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
});
