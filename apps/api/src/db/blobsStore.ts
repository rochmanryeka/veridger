import { getStore } from '@netlify/blobs';
import type {
  Budget,
  Category,
  Debt,
  DebtPayment,
  SavingsGoal,
  SyncEntityType,
  SyncOperation,
  SyncOperationResult,
  SyncPullChanges,
  SyncPullResponse,
  SyncPushResponse,
  SyncStatusResponse,
  Transaction,
  UserProfile,
  Wallet,
} from '@veridger/shared';
import {
  deriveDeterministicUserId,
  validateEntityPayload,
  type ApiStore,
  type StoredRefreshToken,
} from './store.js';

type StoredRow<T> = T & { serverSeq: number };

interface UserLedgerBlob {
  seq: number;
  processedOps: Record<string, SyncOperationResult>;
  data: {
    wallets: Record<string, StoredRow<Wallet>>;
    categories: Record<string, StoredRow<Category>>;
    transactions: Record<string, StoredRow<Transaction>>;
    budgets: Record<string, StoredRow<Budget>>;
    savingsGoals: Record<string, StoredRow<SavingsGoal>>;
    debts: Record<string, StoredRow<Debt>>;
    debtPayments: Record<string, StoredRow<DebtPayment>>;
  };
}

export interface BlobKvStore {
  get(key: string, options?: { type?: 'json' | 'text' }): Promise<unknown>;
  getWithMetadata(
    key: string,
    options?: { type?: 'json' | 'text' },
  ): Promise<{ data: unknown; etag?: string; metadata?: Record<string, unknown> } | null>;
  setJSON(
    key: string,
    value: unknown,
    options?: { onlyIfNew?: boolean; onlyIfMatch?: string },
  ): Promise<{ modified: boolean; etag?: string }>;
}

const ENTITY_KEYS: SyncEntityType[] = [
  'wallets',
  'categories',
  'transactions',
  'budgets',
  'savingsGoals',
  'debts',
  'debtPayments',
];

function createEmptyLedger(): UserLedgerBlob {
  return {
    seq: 0,
    processedOps: {},
    data: {
      wallets: {},
      categories: {},
      transactions: {},
      budgets: {},
      savingsGoals: {},
      debts: {},
      debtPayments: {},
    },
  };
}

function emptyChanges(): SyncPullChanges {
  return {
    wallets: [],
    categories: [],
    transactions: [],
    budgets: [],
    savingsGoals: [],
    debts: [],
    debtPayments: [],
  };
}

function sanitizeStoreName(context: string | undefined): string {
  const normalized = (context || 'production')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .slice(0, 24);
  return normalized === 'production' ? 'veridger-sync-prod' : `veridger-sync-${normalized}`;
}

/**
 * Durable cloud store backed by Netlify Blobs with strong consistency
 * and ETag optimistic concurrency retries.
 */
export class NetlifyBlobsApiStore implements ApiStore {
  readonly kind = 'netlify-blobs' as const;
  private blobs: BlobKvStore;

  constructor(options?: { storeName?: string; blobs?: BlobKvStore; context?: string }) {
    if (options?.blobs) {
      this.blobs = options.blobs;
    } else {
      const name = options?.storeName ?? sanitizeStoreName(options?.context ?? process.env.CONTEXT);
      this.blobs = getStore({ name, consistency: 'strong' }) as unknown as BlobKvStore;
    }
  }

  async verifyAccess(): Promise<void> {
    await this.blobs.get('health/probe', { type: 'text' });
  }

  async upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  }): Promise<UserProfile> {
    const id = deriveDeterministicUserId(input.googleSub);
    const profile: UserProfile & { googleSub: string; updatedAt: string } = {
      id,
      googleSub: input.googleSub,
      email: input.email,
      name: input.name,
      avatarUrl: input.avatarUrl,
      updatedAt: new Date().toISOString(),
    };
    await this.blobs.setJSON(`users/${id}`, profile);
    return { id: profile.id, email: profile.email, name: profile.name, avatarUrl: profile.avatarUrl };
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const stored = (await this.blobs.get(`users/${userId}`, { type: 'json' })) as
      | (UserProfile & { googleSub?: string })
      | null;
    if (!stored) return null;
    return {
      id: stored.id,
      email: stored.email,
      name: stored.name,
      avatarUrl: stored.avatarUrl,
    };
  }

  async saveRefreshToken(token: StoredRefreshToken): Promise<void> {
    await Promise.all([
      this.blobs.setJSON(`refresh/${token.tokenHash}`, token),
      this.blobs.setJSON(`refresh-id/${token.id}`, { tokenHash: token.tokenHash }),
    ]);
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    const stored = (await this.blobs.get(`refresh/${tokenHash}`, { type: 'json' })) as StoredRefreshToken | null;
    return stored ?? null;
  }

  async revokeRefreshToken(id: string): Promise<void> {
    const ref = (await this.blobs.get(`refresh-id/${id}`, { type: 'json' })) as { tokenHash?: string } | null;
    if (!ref?.tokenHash) return;
    const stored = await this.findRefreshTokenByHash(ref.tokenHash);
    if (!stored || stored.revokedAt) return;
    await this.blobs.setJSON(`refresh/${ref.tokenHash}`, {
      ...stored,
      revokedAt: new Date().toISOString(),
    });
  }

  async processSyncPush(
    userId: string,
    _deviceId: string,
    operations: SyncOperation[],
  ): Promise<SyncPushResponse> {
    const key = `ledger/${userId}`;
    const maxAttempts = 5;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const entry = await this.blobs.getWithMetadata(key, { type: 'json' });
      const rawLedger = (entry?.data as UserLedgerBlob | null | undefined) ?? null;
      const ledger: UserLedgerBlob = rawLedger
        ? {
            seq: Number(rawLedger.seq ?? 0),
            processedOps: { ...(rawLedger.processedOps ?? {}) },
            data: {
              wallets: { ...(rawLedger.data?.wallets ?? {}) },
              categories: { ...(rawLedger.data?.categories ?? {}) },
              transactions: { ...(rawLedger.data?.transactions ?? {}) },
              budgets: { ...(rawLedger.data?.budgets ?? {}) },
              savingsGoals: { ...(rawLedger.data?.savingsGoals ?? {}) },
              debts: { ...(rawLedger.data?.debts ?? {}) },
              debtPayments: { ...(rawLedger.data?.debtPayments ?? {}) },
            },
          }
        : createEmptyLedger();

      const results: SyncOperationResult[] = [];
      let mutated = false;

      for (const op of operations) {
        const existingOp = ledger.processedOps[op.operationId];
        if (existingOp) {
          results.push({ ...existingOp, status: 'duplicate' });
          continue;
        }

        try {
          const parsed = validateEntityPayload(op.entityType, {
            ...op.payload,
            id: op.entityId,
            deletedAt:
              op.action === 'delete'
                ? ((op.payload.deletedAt as string | null | undefined) ?? op.clientTimestamp)
                : ((op.payload.deletedAt as string | null | undefined) ?? null),
          });

          const table = ledger.data[op.entityType] as Record<string, StoredRow<{ id: string; updatedAt: string }>>;
          const current = table[op.entityId];

          if (current && new Date(current.updatedAt).getTime() > new Date(parsed.updatedAt).getTime()) {
            const conflictResult: SyncOperationResult = {
              operationId: op.operationId,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'conflict',
              serverSeq: current.serverSeq,
              reason: 'Versi server lebih baru (LWW)',
            };
            ledger.processedOps[op.operationId] = conflictResult;
            results.push(conflictResult);
            mutated = true;
            continue;
          }

          const nextSeq = ++ledger.seq;
          table[op.entityId] = { ...parsed, serverSeq: nextSeq } as StoredRow<{ id: string; updatedAt: string }>;

          const accepted: SyncOperationResult = {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'accepted',
            serverSeq: nextSeq,
          };
          ledger.processedOps[op.operationId] = accepted;
          results.push(accepted);
          mutated = true;
        } catch (err) {
          results.push({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'rejected',
            serverSeq: ledger.seq,
            reason: err instanceof Error ? err.message : 'Payload tidak valid',
          });
        }
      }

      if (!mutated) {
        return {
          serverTime: new Date().toISOString(),
          latestCursor: ledger.seq,
          results,
        };
      }

      // Cap processedOps history to keep blob size compact
      const opKeys = Object.keys(ledger.processedOps);
      if (opKeys.length > 2000) {
        const trimmed: Record<string, SyncOperationResult> = {};
        for (const k of opKeys.slice(opKeys.length - 1500)) {
          trimmed[k] = ledger.processedOps[k];
        }
        ledger.processedOps = trimmed;
      }

      const writeRes = await this.blobs.setJSON(
        key,
        ledger,
        entry?.etag ? { onlyIfMatch: entry.etag } : { onlyIfNew: true },
      );

      if (writeRes.modified) {
        return {
          serverTime: new Date().toISOString(),
          latestCursor: ledger.seq,
          results,
        };
      }
    }

    throw new Error('Konflik penulisan sinkronisasi berulang. Silakan coba lagi.');
  }

  async pullSyncChanges(userId: string, cursor: number, limit: number): Promise<SyncPullResponse> {
    const raw = (await this.blobs.get(`ledger/${userId}`, { type: 'json' })) as UserLedgerBlob | null;
    if (!raw?.data) {
      return {
        serverTime: new Date().toISOString(),
        nextCursor: cursor,
        hasMore: false,
        changes: emptyChanges(),
      };
    }

    const tagged: Array<{ entityType: SyncEntityType; seq: number; item: unknown }> = [];
    for (const key of ENTITY_KEYS) {
      const table = raw.data[key] ?? {};
      for (const row of Object.values(table)) {
        if (row.serverSeq > cursor) {
          const { serverSeq, ...clean } = row;
          tagged.push({ entityType: key, seq: serverSeq, item: clean });
        }
      }
    }

    tagged.sort((a, b) => a.seq - b.seq);
    const slice = tagged.slice(0, limit);
    const hasMore = tagged.length > limit;
    const changes = emptyChanges();
    let nextCursor = cursor;

    for (const entry of slice) {
      nextCursor = Math.max(nextCursor, entry.seq);
      (changes[entry.entityType] as unknown[]).push(entry.item);
    }

    return {
      serverTime: new Date().toISOString(),
      nextCursor,
      hasMore,
      changes,
    };
  }

  async getSyncStatus(userId: string): Promise<SyncStatusResponse> {
    const raw = (await this.blobs.get(`ledger/${userId}`, { type: 'json' })) as UserLedgerBlob | null;
    const countActive = (table?: Record<string, { deletedAt: string | null }>) =>
      table ? Object.values(table).filter((x) => !x.deletedAt).length : 0;

    return {
      latestCursor: Number(raw?.seq ?? 0),
      counts: {
        wallets: countActive(raw?.data?.wallets),
        categories: countActive(raw?.data?.categories),
        transactions: countActive(raw?.data?.transactions),
        budgets: countActive(raw?.data?.budgets),
        savingsGoals: countActive(raw?.data?.savingsGoals),
        debts: countActive(raw?.data?.debts),
        debtPayments: countActive(raw?.data?.debtPayments),
      },
    };
  }

  async close(): Promise<void> {
    // Nothing to close
  }
}
