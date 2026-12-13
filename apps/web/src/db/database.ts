import Dexie, { type Table } from 'dexie';
import type {
  Budget,
  Category,
  Debt,
  DebtPayment,
  SavingsGoal,
  SyncAction,
  SyncEntityType,
  Transaction,
  Wallet,
} from '@veridger/shared';

export interface SyncQueueItem {
  queueId?: number;
  operationId: string;
  entityType: SyncEntityType;
  entityId: string;
  action: SyncAction;
  payload: Record<string, unknown>;
  clientTimestamp: string;
  label: string;
  status: 'pending' | 'processing' | 'failed';
  retryCount: number;
  nextRetryAt: number;
  lastError: string | null;
}

export interface SyncLogEntry {
  logId?: number;
  timestamp: string;
  kind: 'push' | 'pull' | 'error' | 'info';
  message: string;
  count: number;
}

export interface SyncMetaRecord {
  key: string;
  value: string;
}

export class VeridgerDatabase extends Dexie {
  wallets!: Table<Wallet, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  budgets!: Table<Budget, string>;
  savingsGoals!: Table<SavingsGoal, string>;
  debts!: Table<Debt, string>;
  debtPayments!: Table<DebtPayment, string>;
  syncQueue!: Table<SyncQueueItem, number>;
  syncLog!: Table<SyncLogEntry, number>;
  syncMeta!: Table<SyncMetaRecord, string>;

  constructor(dbName = 'veridger_v1') {
    super(dbName);
    this.version(1).stores({
      wallets: 'id, updatedAt, deletedAt, sortOrder',
      categories: 'id, type, updatedAt, deletedAt',
      transactions: 'id, occurredAt, walletId, toWalletId, categoryId, type, updatedAt, deletedAt',
      budgets: 'id, monthKey, categoryId, [monthKey+categoryId], updatedAt, deletedAt',
      savingsGoals: 'id, status, updatedAt, deletedAt',
      debts: 'id, type, status, dueDate, updatedAt, deletedAt',
      debtPayments: 'id, debtId, paidAt, updatedAt, deletedAt',
      syncQueue: '++queueId, operationId, entityType, entityId, status, nextRetryAt',
      syncLog: '++logId, timestamp',
      syncMeta: 'key',
    });
  }
}

export const db = new VeridgerDatabase();
