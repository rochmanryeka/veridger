import crypto from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import {
  budgetSchema,
  categorySchema,
  debtPaymentSchema,
  debtSchema,
  savingsGoalSchema,
  transactionSchema,
  walletSchema,
  type Budget,
  type Category,
  type Debt,
  type DebtPayment,
  type SavingsGoal,
  type SyncEntityType,
  type SyncOperation,
  type SyncOperationResult,
  type SyncPullChanges,
  type SyncPullResponse,
  type SyncPushResponse,
  type SyncStatusResponse,
  type Transaction,
  type UserProfile,
  type Wallet,
} from '@veridger/shared';

export interface StoredRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  deviceId: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface ApiStore {
  readonly kind: 'postgres' | 'netlify-blobs' | 'memory';
  upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  }): Promise<UserProfile>;
  getUserById(userId: string): Promise<UserProfile | null>;
  saveRefreshToken(token: StoredRefreshToken): Promise<void>;
  findRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null>;
  revokeRefreshToken(id: string): Promise<void>;
  processSyncPush(userId: string, deviceId: string, operations: SyncOperation[]): Promise<SyncPushResponse>;
  pullSyncChanges(userId: string, cursor: number, limit: number): Promise<SyncPullResponse>;
  getSyncStatus(userId: string): Promise<SyncStatusResponse>;
  close(): Promise<void>;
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

export function deriveDeterministicUserId(googleSub: string): string {
  const hash = crypto.createHash('sha256').update(`veridger:user:${googleSub}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function validateEntityPayload(entityType: SyncEntityType, payload: Record<string, unknown>) {
  switch (entityType) {
    case 'wallets':
      return walletSchema.parse(payload);
    case 'categories':
      return categorySchema.parse(payload);
    case 'transactions':
      return transactionSchema.parse(payload);
    case 'budgets':
      return budgetSchema.parse(payload);
    case 'savingsGoals':
      return savingsGoalSchema.parse(payload);
    case 'debts':
      return debtSchema.parse(payload);
    case 'debtPayments':
      return debtPaymentSchema.parse(payload);
  }
}

type StoredRow<T> = T & { serverSeq: number };

/**
 * In-memory implementation mirroring the exact PostgreSQL sync semantics.
 * Used for deterministic Vitest integration tests and zero-setup local preview.
 */
export class MemoryApiStore implements ApiStore {
  readonly kind = 'memory' as const;
  private seq = 0;
  private usersById = new Map<string, UserProfile & { googleSub: string }>();
  private usersBySub = new Map<string, string>();
  private refreshTokens = new Map<string, StoredRefreshToken>();
  private processedOps = new Map<string, SyncOperationResult>();
  private data = new Map<
    string,
    {
      wallets: Map<string, StoredRow<Wallet>>;
      categories: Map<string, StoredRow<Category>>;
      transactions: Map<string, StoredRow<Transaction>>;
      budgets: Map<string, StoredRow<Budget>>;
      savingsGoals: Map<string, StoredRow<SavingsGoal>>;
      debts: Map<string, StoredRow<Debt>>;
      debtPayments: Map<string, StoredRow<DebtPayment>>;
    }
  >();

  private getBucket(userId: string) {
    let bucket = this.data.get(userId);
    if (!bucket) {
      bucket = {
        wallets: new Map(),
        categories: new Map(),
        transactions: new Map(),
        budgets: new Map(),
        savingsGoals: new Map(),
        debts: new Map(),
        debtPayments: new Map(),
      };
      this.data.set(userId, bucket);
    }
    return bucket;
  }

  async upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  }): Promise<UserProfile> {
    const existingId = this.usersBySub.get(input.googleSub);
    if (existingId) {
      const existing = this.usersById.get(existingId)!;
      const updated = { ...existing, email: input.email, name: input.name, avatarUrl: input.avatarUrl };
      this.usersById.set(existingId, updated);
      return { id: updated.id, email: updated.email, name: updated.name, avatarUrl: updated.avatarUrl };
    }
    const id = deriveDeterministicUserId(input.googleSub);
    const record = { id, ...input };
    this.usersById.set(id, record);
    this.usersBySub.set(input.googleSub, id);
    return { id, email: input.email, name: input.name, avatarUrl: input.avatarUrl };
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const u = this.usersById.get(userId);
    if (!u) return null;
    return { id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl };
  }

  async saveRefreshToken(token: StoredRefreshToken): Promise<void> {
    this.refreshTokens.set(token.tokenHash, token);
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return this.refreshTokens.get(tokenHash) ?? null;
  }

  async revokeRefreshToken(id: string): Promise<void> {
    for (const [hash, tok] of this.refreshTokens.entries()) {
      if (tok.id === id) {
        this.refreshTokens.set(hash, { ...tok, revokedAt: new Date().toISOString() });
      }
    }
  }

  async processSyncPush(
    userId: string,
    _deviceId: string,
    operations: SyncOperation[],
  ): Promise<SyncPushResponse> {
    const bucket = this.getBucket(userId);
    const results: SyncOperationResult[] = [];

    for (const op of operations) {
      const existingOp = this.processedOps.get(op.operationId);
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

        const table = bucket[op.entityType] as Map<string, StoredRow<{ id: string; updatedAt: string }>>;
        const current = table.get(op.entityId);

        if (current && new Date(current.updatedAt).getTime() > new Date(parsed.updatedAt).getTime()) {
          const conflictResult: SyncOperationResult = {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'conflict',
            serverSeq: current.serverSeq,
            reason: 'Versi server lebih baru (LWW)',
          };
          this.processedOps.set(op.operationId, conflictResult);
          results.push(conflictResult);
          continue;
        }

        const nextSeq = ++this.seq;
        table.set(op.entityId, { ...parsed, serverSeq: nextSeq } as StoredRow<{ id: string; updatedAt: string }>);

        const accepted: SyncOperationResult = {
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'accepted',
          serverSeq: nextSeq,
        };
        this.processedOps.set(op.operationId, accepted);
        results.push(accepted);
      } catch (err) {
        results.push({
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'rejected',
          serverSeq: this.seq,
          reason: err instanceof Error ? err.message : 'Payload tidak valid',
        });
      }
    }

    return {
      serverTime: new Date().toISOString(),
      latestCursor: this.seq,
      results,
    };
  }

  async pullSyncChanges(userId: string, cursor: number, limit: number): Promise<SyncPullResponse> {
    const bucket = this.getBucket(userId);
    const tagged: Array<{ entityType: SyncEntityType; seq: number; item: unknown }> = [];

    const entityKeys: SyncEntityType[] = [
      'wallets',
      'categories',
      'transactions',
      'budgets',
      'savingsGoals',
      'debts',
      'debtPayments',
    ];

    for (const key of entityKeys) {
      for (const row of bucket[key].values()) {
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
    const bucket = this.getBucket(userId);
    const countActive = (map: Map<string, { deletedAt: string | null }>) =>
      Array.from(map.values()).filter((x) => !x.deletedAt).length;

    return {
      latestCursor: this.seq,
      counts: {
        wallets: countActive(bucket.wallets),
        categories: countActive(bucket.categories),
        transactions: countActive(bucket.transactions),
        budgets: countActive(bucket.budgets),
        savingsGoals: countActive(bucket.savingsGoals),
        debts: countActive(bucket.debts),
        debtPayments: countActive(bucket.debtPayments),
      },
    };
  }

  async close(): Promise<void> {
    // Nothing to close
  }
}

const ENTITY_TO_TABLE: Record<SyncEntityType, string> = {
  wallets: 'wallets',
  categories: 'categories',
  transactions: 'transactions',
  budgets: 'budgets',
  savingsGoals: 'savings_goals',
  debts: 'debts',
  debtPayments: 'debt_payments',
};

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toNullableIso(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  return toIso(val);
}

/**
 * Production PostgreSQL store using normalized tables and ACID transactions.
 */
export class PostgresApiStore implements ApiStore {
  readonly kind = 'postgres' as const;
  private pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async verifyConnection(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async upsertGoogleUser(input: {
    googleSub: string;
    email: string;
    name: string;
    avatarUrl: string | null;
  }): Promise<UserProfile> {
    const id = crypto.randomUUID();
    const res = await this.pool.query(
      `INSERT INTO users (id, google_sub, email, name, avatar_url)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (google_sub)
       DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, avatar_url = EXCLUDED.avatar_url, updated_at = NOW()
       RETURNING id, email, name, avatar_url`,
      [id, input.googleSub, input.email, input.name, input.avatarUrl],
    );
    const row = res.rows[0];
    return { id: row.id, email: row.email, name: row.name, avatarUrl: row.avatar_url };
  }

  async getUserById(userId: string): Promise<UserProfile | null> {
    const res = await this.pool.query('SELECT id, email, name, avatar_url FROM users WHERE id = $1', [userId]);
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    return { id: row.id, email: row.email, name: row.name, avatarUrl: row.avatar_url };
  }

  async saveRefreshToken(token: StoredRefreshToken): Promise<void> {
    await this.pool.query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, device_id, expires_at, revoked_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [token.id, token.userId, token.tokenHash, token.deviceId, token.expiresAt, token.revokedAt],
    );
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    const res = await this.pool.query(
      'SELECT id, user_id, token_hash, device_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1',
      [tokenHash],
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      deviceId: r.device_id,
      expiresAt: toIso(r.expires_at),
      revokedAt: toNullableIso(r.revoked_at),
    };
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await this.pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [id]);
  }

  private async upsertEntityInTx(
    client: PoolClient,
    userId: string,
    entityType: SyncEntityType,
    entity: unknown,
    serverSeq: number,
  ): Promise<void> {
    switch (entityType) {
      case 'wallets': {
        const w = entity as Wallet;
        await client.query(
          `INSERT INTO wallets (id, user_id, name, type, initial_balance, currency, include_in_total, is_archived, icon, sort_order, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           ON CONFLICT (user_id, id) DO UPDATE SET
             name=EXCLUDED.name, type=EXCLUDED.type, initial_balance=EXCLUDED.initial_balance,
             currency=EXCLUDED.currency, include_in_total=EXCLUDED.include_in_total,
             is_archived=EXCLUDED.is_archived, icon=EXCLUDED.icon, sort_order=EXCLUDED.sort_order,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [
            w.id,
            userId,
            w.name,
            w.type,
            w.initialBalance,
            w.currency,
            w.includeInTotal,
            w.isArchived,
            w.icon,
            w.sortOrder,
            w.createdAt,
            w.updatedAt,
            w.deletedAt,
            serverSeq,
          ],
        );
        break;
      }
      case 'categories': {
        const c = entity as Category;
        await client.query(
          `INSERT INTO categories (id, user_id, name, type, icon, is_default, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (user_id, id) DO UPDATE SET
             name=EXCLUDED.name, type=EXCLUDED.type, icon=EXCLUDED.icon, is_default=EXCLUDED.is_default,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [c.id, userId, c.name, c.type, c.icon, c.isDefault, c.createdAt, c.updatedAt, c.deletedAt, serverSeq],
        );
        break;
      }
      case 'transactions': {
        const t = entity as Transaction;
        await client.query(
          `INSERT INTO transactions (id, user_id, type, amount, wallet_id, to_wallet_id, admin_fee, category_id, note, occurred_at, source, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (user_id, id) DO UPDATE SET
             type=EXCLUDED.type, amount=EXCLUDED.amount, wallet_id=EXCLUDED.wallet_id,
             to_wallet_id=EXCLUDED.to_wallet_id, admin_fee=EXCLUDED.admin_fee, category_id=EXCLUDED.category_id,
             note=EXCLUDED.note, occurred_at=EXCLUDED.occurred_at, source=EXCLUDED.source,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [
            t.id,
            userId,
            t.type,
            t.amount,
            t.walletId,
            t.toWalletId,
            t.adminFee,
            t.categoryId,
            t.note,
            t.occurredAt,
            t.source,
            t.createdAt,
            t.updatedAt,
            t.deletedAt,
            serverSeq,
          ],
        );
        break;
      }
      case 'budgets': {
        const b = entity as Budget;
        await client.query(
          `INSERT INTO budgets (id, user_id, category_id, month_key, limit_amount, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (user_id, id) DO UPDATE SET
             category_id=EXCLUDED.category_id, month_key=EXCLUDED.month_key, limit_amount=EXCLUDED.limit_amount,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [b.id, userId, b.categoryId, b.monthKey, b.limitAmount, b.createdAt, b.updatedAt, b.deletedAt, serverSeq],
        );
        break;
      }
      case 'savingsGoals': {
        const g = entity as SavingsGoal;
        await client.query(
          `INSERT INTO savings_goals (id, user_id, name, target_amount, current_amount, target_date, wallet_id, icon, status, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (user_id, id) DO UPDATE SET
             name=EXCLUDED.name, target_amount=EXCLUDED.target_amount, current_amount=EXCLUDED.current_amount,
             target_date=EXCLUDED.target_date, wallet_id=EXCLUDED.wallet_id, icon=EXCLUDED.icon, status=EXCLUDED.status,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [
            g.id,
            userId,
            g.name,
            g.targetAmount,
            g.currentAmount,
            g.targetDate,
            g.walletId,
            g.icon,
            g.status,
            g.createdAt,
            g.updatedAt,
            g.deletedAt,
            serverSeq,
          ],
        );
        break;
      }
      case 'debts': {
        const d = entity as Debt;
        await client.query(
          `INSERT INTO debts (id, user_id, type, person_name, total_amount, paid_amount, due_date, note, status, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           ON CONFLICT (user_id, id) DO UPDATE SET
             type=EXCLUDED.type, person_name=EXCLUDED.person_name, total_amount=EXCLUDED.total_amount,
             paid_amount=EXCLUDED.paid_amount, due_date=EXCLUDED.due_date, note=EXCLUDED.note, status=EXCLUDED.status,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [
            d.id,
            userId,
            d.type,
            d.personName,
            d.totalAmount,
            d.paidAmount,
            d.dueDate,
            d.note,
            d.status,
            d.createdAt,
            d.updatedAt,
            d.deletedAt,
            serverSeq,
          ],
        );
        break;
      }
      case 'debtPayments': {
        const p = entity as DebtPayment;
        await client.query(
          `INSERT INTO debt_payments (id, user_id, debt_id, amount, paid_at, wallet_id, transaction_id, note, created_at, updated_at, deleted_at, server_seq)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (user_id, id) DO UPDATE SET
             debt_id=EXCLUDED.debt_id, amount=EXCLUDED.amount, paid_at=EXCLUDED.paid_at,
             wallet_id=EXCLUDED.wallet_id, transaction_id=EXCLUDED.transaction_id, note=EXCLUDED.note,
             updated_at=EXCLUDED.updated_at, deleted_at=EXCLUDED.deleted_at, server_seq=EXCLUDED.server_seq`,
          [
            p.id,
            userId,
            p.debtId,
            p.amount,
            p.paidAt,
            p.walletId,
            p.transactionId,
            p.note,
            p.createdAt,
            p.updatedAt,
            p.deletedAt,
            serverSeq,
          ],
        );
        break;
      }
    }
  }

  async processSyncPush(
    userId: string,
    deviceId: string,
    operations: SyncOperation[],
  ): Promise<SyncPushResponse> {
    const client = await this.pool.connect();
    const results: SyncOperationResult[] = [];
    let latestCursor = 0;

    try {
      await client.query('BEGIN');

      for (const op of operations) {
        const dupRes = await client.query(
          'SELECT status, server_seq FROM sync_processed_ops WHERE operation_id = $1',
          [op.operationId],
        );
        if ((dupRes.rowCount ?? 0) > 0) {
          const seq = Number(dupRes.rows[0].server_seq);
          latestCursor = Math.max(latestCursor, seq);
          results.push({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'duplicate',
            serverSeq: seq,
          });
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

          const tableName = ENTITY_TO_TABLE[op.entityType];
          const existingRes = await client.query(
            `SELECT updated_at, server_seq FROM ${tableName} WHERE user_id = $1 AND id = $2`,
            [userId, op.entityId],
          );

          if ((existingRes.rowCount ?? 0) > 0) {
            const serverUpdated = new Date(existingRes.rows[0].updated_at).getTime();
            const clientUpdated = new Date(parsed.updatedAt).getTime();
            if (serverUpdated > clientUpdated) {
              const existingSeq = Number(existingRes.rows[0].server_seq);
              latestCursor = Math.max(latestCursor, existingSeq);
              await client.query(
                `INSERT INTO sync_processed_ops (operation_id, user_id, device_id, entity_type, entity_id, status, server_seq)
                 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                [op.operationId, userId, deviceId, op.entityType, op.entityId, 'conflict', existingSeq],
              );
              results.push({
                operationId: op.operationId,
                entityType: op.entityType,
                entityId: op.entityId,
                status: 'conflict',
                serverSeq: existingSeq,
                reason: 'Versi server lebih baru (LWW)',
              });
              continue;
            }
          }

          const seqRes = await client.query<{ nextval: string }>("SELECT nextval('sync_global_seq')");
          const nextSeq = Number(seqRes.rows[0].nextval);
          latestCursor = Math.max(latestCursor, nextSeq);

          await this.upsertEntityInTx(client, userId, op.entityType, parsed, nextSeq);
          await client.query(
            `INSERT INTO sync_processed_ops (operation_id, user_id, device_id, entity_type, entity_id, status, server_seq)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [op.operationId, userId, deviceId, op.entityType, op.entityId, 'accepted', nextSeq],
          );
          results.push({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'accepted',
            serverSeq: nextSeq,
          });
        } catch (err) {
          results.push({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'rejected',
            serverSeq: latestCursor,
            reason: err instanceof Error ? err.message : 'Payload tidak valid',
          });
        }
      }

      if (latestCursor === 0) {
        const curRes = await client.query<{ last_value: string }>(
          'SELECT last_value FROM sync_global_seq',
        );
        latestCursor = Number(curRes.rows[0]?.last_value ?? 0);
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return {
      serverTime: new Date().toISOString(),
      latestCursor,
      results,
    };
  }

  async pullSyncChanges(userId: string, cursor: number, limit: number): Promise<SyncPullResponse> {
    const tagged: Array<{ entityType: SyncEntityType; seq: number; item: unknown }> = [];

    const wRes = await this.pool.query(
      'SELECT * FROM wallets WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of wRes.rows) {
      tagged.push({
        entityType: 'wallets',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          name: r.name,
          type: r.type,
          initialBalance: Number(r.initial_balance),
          currency: r.currency,
          includeInTotal: r.include_in_total,
          isArchived: r.is_archived,
          icon: r.icon,
          sortOrder: Number(r.sort_order),
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies Wallet,
      });
    }

    const cRes = await this.pool.query(
      'SELECT * FROM categories WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of cRes.rows) {
      tagged.push({
        entityType: 'categories',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          name: r.name,
          type: r.type,
          icon: r.icon,
          isDefault: r.is_default,
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies Category,
      });
    }

    const tRes = await this.pool.query(
      'SELECT * FROM transactions WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of tRes.rows) {
      tagged.push({
        entityType: 'transactions',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          type: r.type,
          amount: Number(r.amount),
          walletId: r.wallet_id,
          toWalletId: r.to_wallet_id,
          adminFee: Number(r.admin_fee),
          categoryId: r.category_id,
          note: r.note,
          occurredAt: toIso(r.occurred_at),
          source: r.source,
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies Transaction,
      });
    }

    const bRes = await this.pool.query(
      'SELECT * FROM budgets WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of bRes.rows) {
      tagged.push({
        entityType: 'budgets',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          categoryId: r.category_id,
          monthKey: r.month_key,
          limitAmount: Number(r.limit_amount),
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies Budget,
      });
    }

    const gRes = await this.pool.query(
      'SELECT * FROM savings_goals WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of gRes.rows) {
      tagged.push({
        entityType: 'savingsGoals',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          name: r.name,
          targetAmount: Number(r.target_amount),
          currentAmount: Number(r.current_amount),
          targetDate: r.target_date,
          walletId: r.wallet_id,
          icon: r.icon,
          status: r.status,
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies SavingsGoal,
      });
    }

    const dRes = await this.pool.query(
      'SELECT * FROM debts WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of dRes.rows) {
      tagged.push({
        entityType: 'debts',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          type: r.type,
          personName: r.person_name,
          totalAmount: Number(r.total_amount),
          paidAmount: Number(r.paid_amount),
          dueDate: r.due_date,
          note: r.note,
          status: r.status,
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies Debt,
      });
    }

    const dpRes = await this.pool.query(
      'SELECT * FROM debt_payments WHERE user_id = $1 AND server_seq > $2 ORDER BY server_seq ASC LIMIT $3',
      [userId, cursor, limit + 1],
    );
    for (const r of dpRes.rows) {
      tagged.push({
        entityType: 'debtPayments',
        seq: Number(r.server_seq),
        item: {
          id: r.id,
          debtId: r.debt_id,
          amount: Number(r.amount),
          paidAt: toIso(r.paid_at),
          walletId: r.wallet_id,
          transactionId: r.transaction_id,
          note: r.note,
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          deletedAt: toNullableIso(r.deleted_at),
        } satisfies DebtPayment,
      });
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
    const queryCount = async (table: string) => {
      const r = await this.pool.query(
        `SELECT COUNT(*)::int AS cnt, COALESCE(MAX(server_seq), 0)::bigint AS max_seq FROM ${table} WHERE user_id = $1 AND deleted_at IS NULL`,
        [userId],
      );
      return { cnt: Number(r.rows[0].cnt), maxSeq: Number(r.rows[0].max_seq) };
    };

    const [wallets, categories, transactions, budgets, savingsGoals, debts, debtPayments] = await Promise.all([
      queryCount('wallets'),
      queryCount('categories'),
      queryCount('transactions'),
      queryCount('budgets'),
      queryCount('savings_goals'),
      queryCount('debts'),
      queryCount('debt_payments'),
    ]);

    const latestCursor = Math.max(
      wallets.maxSeq,
      categories.maxSeq,
      transactions.maxSeq,
      budgets.maxSeq,
      savingsGoals.maxSeq,
      debts.maxSeq,
      debtPayments.maxSeq,
    );

    return {
      latestCursor,
      counts: {
        wallets: wallets.cnt,
        categories: categories.cnt,
        transactions: transactions.cnt,
        budgets: budgets.cnt,
        savingsGoals: savingsGoals.cnt,
        debts: debts.cnt,
        debtPayments: debtPayments.cnt,
      },
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
