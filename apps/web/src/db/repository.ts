import {
  DEFAULT_CATEGORIES,
  formatIdr,
  getMonthKey,
  type Budget,
  type Category,
  type Debt,
  type DebtPayment,
  type SavingsGoal,
  type SyncAction,
  type SyncEntityType,
  type Transaction,
  type Wallet,
} from '@veridger/shared';
import { db, type SyncQueueItem, type VeridgerDatabase } from './database';

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `vg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

type SyncListener = () => void;
const mutationListeners = new Set<SyncListener>();

export function onLocalMutation(listener: SyncListener): () => void {
  mutationListeners.add(listener);
  return () => mutationListeners.delete(listener);
}

function emitMutation() {
  for (const listener of mutationListeners) {
    listener();
  }
}

async function enqueueInTx(
  database: VeridgerDatabase,
  entityType: SyncEntityType,
  entityId: string,
  action: SyncAction,
  payload: Record<string, unknown>,
  label: string,
  timestamp: string,
): Promise<void> {
  // Coalesce if an unsent pending item for the same entity already exists
  const existing = await database.syncQueue
    .where('entityId')
    .equals(entityId)
    .filter((item) => item.entityType === entityType && item.status === 'pending')
    .first();

  const queuePayload: Omit<SyncQueueItem, 'queueId'> = {
    operationId: createUuid(),
    entityType,
    entityId,
    action,
    payload,
    clientTimestamp: timestamp,
    label,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: 0,
    lastError: null,
  };

  if (existing?.queueId !== undefined) {
    await database.syncQueue.update(existing.queueId, queuePayload);
  } else {
    await database.syncQueue.add(queuePayload);
  }
}

export const SEED_EPOCH_ISO = '1970-01-01T00:00:00.000Z';

export async function ensureSeeded(database: VeridgerDatabase = db): Promise<void> {
  const [catCount, walletCount] = await Promise.all([database.categories.count(), database.wallets.count()]);
  const existingSeedFlag = await database.syncMeta.get('seeded_v1');
  if (existingSeedFlag && catCount > 0 && walletCount > 0) return;

  const now = new Date().toISOString();
  await database.transaction(
    'rw',
    [database.wallets, database.categories, database.syncMeta],
    async () => {
      const currentCatCount = await database.categories.count();
      if (currentCatCount === 0) {
        const categories: Category[] = DEFAULT_CATEGORIES.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
          icon: c.icon,
          isDefault: true,
          createdAt: SEED_EPOCH_ISO,
          updatedAt: SEED_EPOCH_ISO,
          deletedAt: null,
        }));
        await database.categories.bulkPut(categories);
      }

      const currentWalletCount = await database.wallets.count();
      if (currentWalletCount === 0) {
        const defaultWallets: Wallet[] = [
          {
            id: 'wallet-cash-default',
            name: 'Dompet Tunai',
            type: 'cash',
            initialBalance: 0,
            currency: 'IDR',
            includeInTotal: true,
            isArchived: false,
            icon: 'banknote',
            sortOrder: 0,
            createdAt: SEED_EPOCH_ISO,
            updatedAt: SEED_EPOCH_ISO,
            deletedAt: null,
          },
          {
            id: 'wallet-bank-default',
            name: 'Rekening Utama',
            type: 'bank',
            initialBalance: 0,
            currency: 'IDR',
            includeInTotal: true,
            isArchived: false,
            icon: 'landmark',
            sortOrder: 1,
            createdAt: SEED_EPOCH_ISO,
            updatedAt: SEED_EPOCH_ISO,
            deletedAt: null,
          },
        ];
        await database.wallets.bulkPut(defaultWallets);
      }

      await database.syncMeta.put({ key: 'seeded_v1', value: now });
    },
  );
}

const DEFAULT_WALLET_IDS = new Set(['wallet-cash-default', 'wallet-bank-default']);

export async function hasLocalUserData(database: VeridgerDatabase = db): Promise<boolean> {
  const [txCount, budgetCount, goalCount, debtCount, paymentCount, wallets, categories] = await Promise.all([
    database.transactions.count(),
    database.budgets.count(),
    database.savingsGoals.count(),
    database.debts.count(),
    database.debtPayments.count(),
    database.wallets.toArray(),
    database.categories.toArray(),
  ]);

  if (txCount > 0 || budgetCount > 0 || goalCount > 0 || debtCount > 0 || paymentCount > 0) {
    return true;
  }

  const hasCustomWallet = wallets.some(
    (w) => !DEFAULT_WALLET_IDS.has(w.id) || w.initialBalance !== 0 || w.updatedAt !== SEED_EPOCH_ISO,
  );
  if (hasCustomWallet) return true;

  const hasCustomCategory = categories.some((c) => !c.isDefault || c.updatedAt !== SEED_EPOCH_ISO);
  return hasCustomCategory;
}

export function computeWalletBalances(wallets: Wallet[], transactions: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const w of wallets) {
    if (!w.deletedAt) {
      map.set(w.id, w.initialBalance);
    }
  }
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === 'income') {
      map.set(tx.walletId, (map.get(tx.walletId) ?? 0) + tx.amount);
    } else if (tx.type === 'expense') {
      map.set(tx.walletId, (map.get(tx.walletId) ?? 0) - tx.amount);
    } else if (tx.type === 'transfer') {
      map.set(tx.walletId, (map.get(tx.walletId) ?? 0) - tx.amount - (tx.adminFee ?? 0));
      if (tx.toWalletId) {
        map.set(tx.toWalletId, (map.get(tx.toWalletId) ?? 0) + tx.amount);
      }
    }
  }
  return map;
}

// === TRANSACTIONS ===

export interface TransactionDraft {
  id?: string;
  type: Transaction['type'];
  amount: number;
  walletId: string;
  toWalletId?: string | null;
  adminFee?: number;
  categoryId?: string | null;
  note?: string;
  occurredAt: string;
  source?: Transaction['source'];
}

export async function saveTransaction(
  draft: TransactionDraft,
  database: VeridgerDatabase = db,
): Promise<Transaction> {
  const now = new Date().toISOString();
  const id = draft.id ?? createUuid();
  const existing = draft.id ? await database.transactions.get(draft.id) : undefined;

  const entity: Transaction = {
    id,
    type: draft.type,
    amount: Math.round(Math.abs(draft.amount)),
    walletId: draft.walletId,
    toWalletId: draft.type === 'transfer' ? (draft.toWalletId ?? null) : null,
    adminFee: draft.type === 'transfer' ? Math.max(0, Math.round(draft.adminFee ?? 0)) : 0,
    categoryId: draft.type === 'transfer' ? null : (draft.categoryId ?? null),
    note: (draft.note ?? '').trim(),
    occurredAt: draft.occurredAt,
    source: draft.source ?? existing?.source ?? 'manual',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  const label = `${entity.note || (entity.type === 'income' ? 'Pemasukan' : entity.type === 'transfer' ? 'Transfer' : 'Pengeluaran')} · ${formatIdr(entity.amount)}`;

  await database.transaction(
    'rw',
    [database.transactions, database.debtPayments, database.debts, database.syncQueue],
    async () => {
      await database.transactions.put(entity);
      await enqueueInTx(database, 'transactions', entity.id, 'upsert', entity, label, now);

      // If an existing transaction linked to a debt payment is converted back to a non-debt tx,
      // unlink the payment and revert the debt's paidAmount atomically.
      if (existing && entity.source !== 'debt') {
        const linkedPayment = await database.debtPayments
          .filter((p) => !p.deletedAt && p.transactionId === existing.id)
          .first();
        if (linkedPayment) {
          const tombstonePayment: DebtPayment = {
            ...linkedPayment,
            updatedAt: now,
            deletedAt: now,
          };
          await database.debtPayments.put(tombstonePayment);
          await enqueueInTx(
            database,
            'debtPayments',
            tombstonePayment.id,
            'delete',
            tombstonePayment,
            `Lepas cicilan dari transaksi`,
            now,
          );

          const parentDebt = await database.debts.get(linkedPayment.debtId);
          if (parentDebt && !parentDebt.deletedAt) {
            const nextPaid = Math.max(0, parentDebt.paidAmount - linkedPayment.amount);
            const revertedDebt: Debt = {
              ...parentDebt,
              paidAmount: nextPaid,
              status: nextPaid >= parentDebt.totalAmount ? 'settled' : 'open',
              updatedAt: now,
            };
            await database.debts.put(revertedDebt);
            await enqueueInTx(
              database,
              'debts',
              revertedDebt.id,
              'upsert',
              revertedDebt,
              `Perbarui utang/piutang: ${revertedDebt.personName}`,
              now,
            );
          }
        }
      }
    },
  );

  emitMutation();
  return entity;
}

export async function saveTransactionsBatch(
  drafts: TransactionDraft[],
  database: VeridgerDatabase = db,
): Promise<Transaction[]> {
  const now = new Date().toISOString();
  const created: Transaction[] = drafts.map((d) => ({
    id: d.id ?? createUuid(),
    type: d.type,
    amount: Math.round(Math.abs(d.amount)),
    walletId: d.walletId,
    toWalletId: d.type === 'transfer' ? (d.toWalletId ?? null) : null,
    adminFee: d.type === 'transfer' ? Math.max(0, Math.round(d.adminFee ?? 0)) : 0,
    categoryId: d.type === 'transfer' ? null : (d.categoryId ?? null),
    note: (d.note ?? '').trim(),
    occurredAt: d.occurredAt,
    source: d.source ?? 'voice',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));

  await database.transaction('rw', [database.transactions, database.syncQueue], async () => {
    for (const entity of created) {
      await database.transactions.put(entity);
      const label = `${entity.note || 'Transaksi Suara'} · ${formatIdr(entity.amount)}`;
      await enqueueInTx(database, 'transactions', entity.id, 'upsert', entity, label, now);
    }
  });

  emitMutation();
  return created;
}

export async function deleteTransaction(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.transactions.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const tombstone: Transaction = { ...existing, updatedAt: now, deletedAt: now };

  await database.transaction(
    'rw',
    [database.transactions, database.debtPayments, database.debts, database.syncQueue],
    async () => {
      await database.transactions.put(tombstone);
      await enqueueInTx(
        database,
        'transactions',
        tombstone.id,
        'delete',
        tombstone,
        `Hapus: ${existing.note || formatIdr(existing.amount)}`,
        now,
      );

      const linkedPayment = await database.debtPayments
        .filter((p) => !p.deletedAt && p.transactionId === existing.id)
        .first();
      if (linkedPayment) {
        const tombstonePayment: DebtPayment = {
          ...linkedPayment,
          updatedAt: now,
          deletedAt: now,
        };
        await database.debtPayments.put(tombstonePayment);
        await enqueueInTx(
          database,
          'debtPayments',
          tombstonePayment.id,
          'delete',
          tombstonePayment,
          `Hapus cicilan terkait transaksi`,
          now,
        );

        const parentDebt = await database.debts.get(linkedPayment.debtId);
        if (parentDebt && !parentDebt.deletedAt) {
          const nextPaid = Math.max(0, parentDebt.paidAmount - linkedPayment.amount);
          const revertedDebt: Debt = {
            ...parentDebt,
            paidAmount: nextPaid,
            status: nextPaid >= parentDebt.totalAmount ? 'settled' : 'open',
            updatedAt: now,
          };
          await database.debts.put(revertedDebt);
          await enqueueInTx(
            database,
            'debts',
            revertedDebt.id,
            'upsert',
            revertedDebt,
            `Perbarui utang/piutang: ${revertedDebt.personName}`,
            now,
          );
        }
      }
    },
  );

  emitMutation();
}

// === WALLETS ===

export async function saveWallet(
  input: {
    id?: string;
    name: string;
    type: Wallet['type'];
    initialBalance: number;
    includeInTotal?: boolean;
    isArchived?: boolean;
    icon?: string;
    sortOrder?: number;
  },
  database: VeridgerDatabase = db,
): Promise<Wallet> {
  const now = new Date().toISOString();
  const existing = input.id ? await database.wallets.get(input.id) : undefined;
  const count = await database.wallets.count();

  const entity: Wallet = {
    id: input.id ?? createUuid(),
    name: input.name.trim(),
    type: input.type,
    initialBalance: Math.round(input.initialBalance),
    currency: 'IDR',
    includeInTotal: input.includeInTotal ?? existing?.includeInTotal ?? true,
    isArchived: input.isArchived ?? existing?.isArchived ?? false,
    icon: input.icon ?? existing?.icon ?? 'wallet',
    sortOrder: input.sortOrder ?? existing?.sortOrder ?? count,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction('rw', [database.wallets, database.syncQueue], async () => {
    await database.wallets.put(entity);
    await enqueueInTx(database, 'wallets', entity.id, 'upsert', entity, `Dompet: ${entity.name}`, now);
  });
  emitMutation();
  return entity;
}

export interface ReconcileWalletResult {
  wallet: Wallet;
  adjustmentTransaction: Transaction | null;
  diff: number;
}

export async function updateWalletWithReconciliation(
  input: {
    id: string;
    name: string;
    type: Wallet['type'];
    targetBalance?: number;
    adjustmentNote?: string;
    includeInTotal?: boolean;
    isArchived?: boolean;
    icon?: string;
    sortOrder?: number;
  },
  database: VeridgerDatabase = db,
): Promise<ReconcileWalletResult> {
  const existing = await database.wallets.get(input.id);
  if (!existing || existing.deletedAt) {
    throw new Error('Dompet tidak ditemukan.');
  }

  const now = new Date().toISOString();
  const nextName = input.name.trim();
  const nextIncludeInTotal = input.includeInTotal ?? existing.includeInTotal;
  const nextIsArchived = input.isArchived ?? existing.isArchived;
  const nextIcon = input.icon ?? existing.icon;
  const nextSortOrder = input.sortOrder ?? existing.sortOrder;

  const metadataChanged =
    nextName !== existing.name ||
    input.type !== existing.type ||
    nextIncludeInTotal !== existing.includeInTotal ||
    nextIsArchived !== existing.isArchived ||
    nextIcon !== existing.icon ||
    nextSortOrder !== existing.sortOrder;

  const updatedWallet: Wallet = metadataChanged
    ? {
        ...existing,
        name: nextName,
        type: input.type,
        includeInTotal: nextIncludeInTotal,
        isArchived: nextIsArchived,
        icon: nextIcon,
        sortOrder: nextSortOrder,
        updatedAt: now,
        deletedAt: null,
      }
    : existing;

  let adjustmentTransaction: Transaction | null = null;
  let diff = 0;

  await database.transaction(
    'rw',
    [database.wallets, database.transactions, database.syncQueue],
    async () => {
      if (metadataChanged) {
        await database.wallets.put(updatedWallet);
        await enqueueInTx(
          database,
          'wallets',
          updatedWallet.id,
          'upsert',
          updatedWallet,
          `Dompet: ${updatedWallet.name}`,
          now,
        );
      }

      if (input.targetBalance !== undefined) {
        const activeTransactions = await database.transactions
          .filter((tx) => !tx.deletedAt)
          .toArray();
        const currentBalance =
          computeWalletBalances([existing], activeTransactions).get(existing.id) ??
          existing.initialBalance;
        diff = Math.round(input.targetBalance) - currentBalance;

        if (diff !== 0) {
          const isIncrease = diff > 0;
          const absDiff = Math.abs(diff);
          const note = (input.adjustmentNote?.trim() || 'Penyesuaian saldo').slice(0, 240);

          adjustmentTransaction = {
            id: createUuid(),
            type: isIncrease ? 'income' : 'expense',
            amount: absDiff,
            walletId: updatedWallet.id,
            toWalletId: null,
            adminFee: 0,
            categoryId: isIncrease ? 'cat-inc-other' : 'cat-exp-other',
            note,
            occurredAt: now,
            source: 'adjustment',
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };

          await database.transactions.put(adjustmentTransaction);
          await enqueueInTx(
            database,
            'transactions',
            adjustmentTransaction.id,
            'upsert',
            adjustmentTransaction,
            `${note} (${updatedWallet.name}) · ${isIncrease ? '+' : '-'}${formatIdr(absDiff)}`,
            now,
          );
        }
      }
    },
  );

  if (metadataChanged || adjustmentTransaction) {
    emitMutation();
  }

  return {
    wallet: updatedWallet,
    adjustmentTransaction,
    diff,
  };
}

export async function deleteWallet(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.wallets.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const tombstone: Wallet = { ...existing, updatedAt: now, deletedAt: now };

  await database.transaction('rw', [database.wallets, database.syncQueue], async () => {
    await database.wallets.put(tombstone);
    await enqueueInTx(database, 'wallets', tombstone.id, 'delete', tombstone, `Hapus dompet: ${existing.name}`, now);
  });
  emitMutation();
}

// === CATEGORIES ===

export async function saveCategory(
  input: { id?: string; name: string; type: Category['type']; icon?: string },
  database: VeridgerDatabase = db,
): Promise<Category> {
  const now = new Date().toISOString();
  const existing = input.id ? await database.categories.get(input.id) : undefined;
  const entity: Category = {
    id: input.id ?? createUuid(),
    name: input.name.trim(),
    type: input.type,
    icon: input.icon ?? existing?.icon ?? 'tag',
    isDefault: existing?.isDefault ?? false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction('rw', [database.categories, database.syncQueue], async () => {
    await database.categories.put(entity);
    await enqueueInTx(database, 'categories', entity.id, 'upsert', entity, `Kategori: ${entity.name}`, now);
  });
  emitMutation();
  return entity;
}

export async function deleteCategory(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.categories.get(id);
  if (!existing || existing.isDefault) return;
  const now = new Date().toISOString();
  const tombstone: Category = { ...existing, updatedAt: now, deletedAt: now };
  await database.transaction('rw', [database.categories, database.syncQueue], async () => {
    await database.categories.put(tombstone);
    await enqueueInTx(database, 'categories', tombstone.id, 'delete', tombstone, `Hapus kategori: ${existing.name}`, now);
  });
  emitMutation();
}

// === BUDGETS ===

export async function saveBudget(
  input: { id?: string; categoryId: string; monthKey: string; limitAmount: number },
  database: VeridgerDatabase = db,
): Promise<Budget> {
  const now = new Date().toISOString();
  const existingByPair = await database.budgets
    .where('[monthKey+categoryId]')
    .equals([input.monthKey, input.categoryId])
    .filter((b) => !b.deletedAt)
    .first();
  const existing = input.id ? await database.budgets.get(input.id) : existingByPair;

  const entity: Budget = {
    id: existing?.id ?? input.id ?? createUuid(),
    categoryId: input.categoryId,
    monthKey: input.monthKey,
    limitAmount: Math.round(Math.abs(input.limitAmount)),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction('rw', [database.budgets, database.syncQueue], async () => {
    await database.budgets.put(entity);
    await enqueueInTx(
      database,
      'budgets',
      entity.id,
      'upsert',
      entity,
      `Anggaran ${entity.monthKey} · ${formatIdr(entity.limitAmount)}`,
      now,
    );
  });
  emitMutation();
  return entity;
}

export async function deleteBudget(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.budgets.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const tombstone: Budget = { ...existing, updatedAt: now, deletedAt: now };
  await database.transaction('rw', [database.budgets, database.syncQueue], async () => {
    await database.budgets.put(tombstone);
    await enqueueInTx(database, 'budgets', tombstone.id, 'delete', tombstone, `Hapus anggaran ${existing.monthKey}`, now);
  });
  emitMutation();
}

// === SAVINGS GOALS ===

export async function saveSavingsGoal(
  input: {
    id?: string;
    name: string;
    targetAmount: number;
    currentAmount?: number;
    targetDate?: string | null;
    walletId?: string | null;
    icon?: string;
  },
  database: VeridgerDatabase = db,
): Promise<SavingsGoal> {
  const now = new Date().toISOString();
  const existing = input.id ? await database.savingsGoals.get(input.id) : undefined;
  const currentAmount = Math.max(0, Math.round(input.currentAmount ?? existing?.currentAmount ?? 0));
  const targetAmount = Math.max(1, Math.round(input.targetAmount));

  const entity: SavingsGoal = {
    id: input.id ?? createUuid(),
    name: input.name.trim(),
    targetAmount,
    currentAmount,
    targetDate: input.targetDate ?? existing?.targetDate ?? null,
    walletId: input.walletId ?? existing?.walletId ?? null,
    icon: input.icon ?? existing?.icon ?? 'target',
    status: currentAmount >= targetAmount ? 'completed' : 'active',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction('rw', [database.savingsGoals, database.syncQueue], async () => {
    await database.savingsGoals.put(entity);
    await enqueueInTx(database, 'savingsGoals', entity.id, 'upsert', entity, `Target: ${entity.name}`, now);
  });
  emitMutation();
  return entity;
}

export async function contributeSavingsGoal(
  input: { goalId: string; amount: number; walletId?: string | null; recordAsTransaction?: boolean },
  database: VeridgerDatabase = db,
): Promise<void> {
  const goal = await database.savingsGoals.get(input.goalId);
  if (!goal || goal.deletedAt) return;
  const now = new Date().toISOString();
  const nextCurrent = Math.max(0, goal.currentAmount + Math.round(input.amount));
  const updated: SavingsGoal = {
    ...goal,
    currentAmount: nextCurrent,
    status: nextCurrent >= goal.targetAmount ? 'completed' : 'active',
    updatedAt: now,
  };

  await database.transaction('rw', [database.savingsGoals, database.transactions, database.syncQueue], async () => {
    await database.savingsGoals.put(updated);
    await enqueueInTx(
      database,
      'savingsGoals',
      updated.id,
      'upsert',
      updated,
      `Setor ${goal.name} · ${formatIdr(Math.abs(input.amount))}`,
      now,
    );

    if (input.recordAsTransaction && input.walletId && input.amount !== 0) {
      const tx: Transaction = {
        id: createUuid(),
        type: input.amount > 0 ? 'expense' : 'income',
        amount: Math.abs(Math.round(input.amount)),
        walletId: input.walletId,
        toWalletId: null,
        adminFee: 0,
        categoryId: input.amount > 0 ? 'cat-exp-other' : 'cat-inc-other',
        note: `${input.amount > 0 ? 'Setor tabungan' : 'Tarik tabungan'}: ${goal.name}`,
        occurredAt: now,
        source: 'savings',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await database.transactions.put(tx);
      await enqueueInTx(database, 'transactions', tx.id, 'upsert', tx, tx.note, now);
    }
  });
  emitMutation();
}

export async function deleteSavingsGoal(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.savingsGoals.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const tombstone: SavingsGoal = { ...existing, updatedAt: now, deletedAt: now };
  await database.transaction('rw', [database.savingsGoals, database.syncQueue], async () => {
    await database.savingsGoals.put(tombstone);
    await enqueueInTx(database, 'savingsGoals', tombstone.id, 'delete', tombstone, `Hapus target: ${existing.name}`, now);
  });
  emitMutation();
}

// === DEBTS & PAYMENTS ===

export async function saveDebt(
  input: {
    id?: string;
    type: Debt['type'];
    personName: string;
    totalAmount: number;
    dueDate?: string | null;
    note?: string;
    walletId?: string | null;
    occurredAt?: string;
  },
  database: VeridgerDatabase = db,
): Promise<Debt> {
  const now = new Date().toISOString();
  const existing = input.id ? await database.debts.get(input.id) : undefined;
  const totalAmount = Math.max(1, Math.round(input.totalAmount));
  const paidAmount = existing?.paidAmount ?? 0;

  const entity: Debt = {
    id: input.id ?? createUuid(),
    type: input.type,
    personName: input.personName.trim(),
    totalAmount,
    paidAmount,
    dueDate: input.dueDate ?? existing?.dueDate ?? null,
    note: (input.note ?? existing?.note ?? '').trim(),
    status: paidAmount >= totalAmount ? 'settled' : 'open',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };

  const shouldRecordInitialTx = !existing && Boolean(input.walletId);

  await database.transaction(
    'rw',
    [database.debts, database.transactions, database.syncQueue],
    async () => {
      await database.debts.put(entity);
      await enqueueInTx(
        database,
        'debts',
        entity.id,
        'upsert',
        entity,
        `${entity.type === 'payable' ? 'Utang' : 'Piutang'}: ${entity.personName}`,
        now,
      );

      if (shouldRecordInitialTx && input.walletId) {
        const prefix =
          entity.type === 'payable'
            ? `Utang dari ${entity.personName}`
            : `Piutang ke ${entity.personName}`;
        const txNote = (entity.note ? `${prefix} (${entity.note})` : prefix).slice(0, 240);
        const tx: Transaction = {
          id: createUuid(),
          type: entity.type === 'payable' ? 'income' : 'expense',
          amount: totalAmount,
          walletId: input.walletId,
          toWalletId: null,
          adminFee: 0,
          categoryId: entity.type === 'payable' ? 'cat-inc-other' : 'cat-exp-other',
          note: txNote,
          occurredAt: input.occurredAt ?? now,
          source: 'debt',
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        await database.transactions.put(tx);
        await enqueueInTx(database, 'transactions', tx.id, 'upsert', tx, tx.note, now);
      }
    },
  );
  emitMutation();
  return entity;
}

export async function recordDebtPayment(
  input: {
    debtId: string;
    amount: number;
    walletId?: string | null;
    note?: string;
    paidAt?: string;
  },
  database: VeridgerDatabase = db,
): Promise<void> {
  const debt = await database.debts.get(input.debtId);
  if (!debt || debt.deletedAt) return;

  const now = new Date().toISOString();
  const effectivePaidAt = input.paidAt ?? now;
  const payAmount = Math.max(1, Math.round(input.amount));
  const nextPaid = Math.min(debt.totalAmount, debt.paidAmount + payAmount);
  const updatedDebt: Debt = {
    ...debt,
    paidAmount: nextPaid,
    status: nextPaid >= debt.totalAmount ? 'settled' : 'open',
    updatedAt: now,
  };

  const txId = input.walletId ? createUuid() : null;
  const payment: DebtPayment = {
    id: createUuid(),
    debtId: debt.id,
    amount: payAmount,
    paidAt: effectivePaidAt,
    walletId: input.walletId ?? null,
    transactionId: txId,
    note: (input.note ?? '').trim(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction(
    'rw',
    [database.debts, database.debtPayments, database.transactions, database.syncQueue],
    async () => {
      await database.debts.put(updatedDebt);
      await enqueueInTx(
        database,
        'debts',
        updatedDebt.id,
        'upsert',
        updatedDebt,
        `Cicilan ${debt.personName} · ${formatIdr(payAmount)}`,
        now,
      );

      await database.debtPayments.put(payment);
      await enqueueInTx(
        database,
        'debtPayments',
        payment.id,
        'upsert',
        payment,
        `Bayar ${debt.type === 'payable' ? 'utang' : 'piutang'} ${debt.personName}`,
        now,
      );

      if (input.walletId && txId) {
        const tx: Transaction = {
          id: txId,
          type: debt.type === 'payable' ? 'expense' : 'income',
          amount: payAmount,
          walletId: input.walletId,
          toWalletId: null,
          adminFee: 0,
          categoryId: debt.type === 'payable' ? 'cat-exp-other' : 'cat-inc-other',
          note: `${debt.type === 'payable' ? 'Bayar utang ke' : 'Terima piutang dari'} ${debt.personName}${payment.note ? ` (${payment.note})` : ''}`,
          occurredAt: effectivePaidAt,
          source: 'debt',
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        await database.transactions.put(tx);
        await enqueueInTx(database, 'transactions', tx.id, 'upsert', tx, tx.note, now);
      }
    },
  );
  emitMutation();
}

export async function linkOrUpdateDebtPaymentForTransaction(
  input: {
    transactionId: string;
    debtId: string;
    amount: number;
    walletId: string;
    occurredAt: string;
    note?: string;
  },
  database: VeridgerDatabase = db,
): Promise<void> {
  const existingTx = await database.transactions.get(input.transactionId);
  const targetDebt = await database.debts.get(input.debtId);
  if (!existingTx || existingTx.deletedAt || !targetDebt || targetDebt.deletedAt) return;

  const now = new Date().toISOString();
  const payAmount = Math.max(1, Math.round(input.amount));
  const cleanNote = (input.note ?? '').trim();

  await database.transaction(
    'rw',
    [database.debts, database.debtPayments, database.transactions, database.syncQueue],
    async () => {
      const existingPayment = await database.debtPayments
        .filter((p) => !p.deletedAt && p.transactionId === existingTx.id)
        .first();

      let currentTargetDebt = targetDebt;

      if (existingPayment) {
        if (existingPayment.debtId === targetDebt.id) {
          const nextPaid = Math.min(
            targetDebt.totalAmount,
            Math.max(0, targetDebt.paidAmount - existingPayment.amount + payAmount),
          );
          currentTargetDebt = {
            ...targetDebt,
            paidAmount: nextPaid,
            status: nextPaid >= targetDebt.totalAmount ? 'settled' : 'open',
            updatedAt: now,
          };
        } else {
          // Revert previous debt
          const prevDebt = await database.debts.get(existingPayment.debtId);
          if (prevDebt && !prevDebt.deletedAt) {
            const revertedPaid = Math.max(0, prevDebt.paidAmount - existingPayment.amount);
            const revertedDebt: Debt = {
              ...prevDebt,
              paidAmount: revertedPaid,
              status: revertedPaid >= prevDebt.totalAmount ? 'settled' : 'open',
              updatedAt: now,
            };
            await database.debts.put(revertedDebt);
            await enqueueInTx(
              database,
              'debts',
              revertedDebt.id,
              'upsert',
              revertedDebt,
              `Perbarui utang/piutang: ${revertedDebt.personName}`,
              now,
            );
          }

          const nextPaid = Math.min(targetDebt.totalAmount, targetDebt.paidAmount + payAmount);
          currentTargetDebt = {
            ...targetDebt,
            paidAmount: nextPaid,
            status: nextPaid >= targetDebt.totalAmount ? 'settled' : 'open',
            updatedAt: now,
          };
        }
      } else {
        const nextPaid = Math.min(targetDebt.totalAmount, targetDebt.paidAmount + payAmount);
        currentTargetDebt = {
          ...targetDebt,
          paidAmount: nextPaid,
          status: nextPaid >= targetDebt.totalAmount ? 'settled' : 'open',
          updatedAt: now,
        };
      }

      const payment: DebtPayment = {
        id: existingPayment?.id ?? createUuid(),
        debtId: currentTargetDebt.id,
        amount: payAmount,
        paidAt: input.occurredAt,
        walletId: input.walletId,
        transactionId: existingTx.id,
        note: cleanNote,
        createdAt: existingPayment?.createdAt ?? now,
        updatedAt: now,
        deletedAt: null,
      };

      const txNote = `${currentTargetDebt.type === 'payable' ? 'Bayar utang ke' : 'Terima piutang dari'} ${currentTargetDebt.personName}${cleanNote ? ` (${cleanNote})` : ''}`.slice(0, 240);
      const updatedTx: Transaction = {
        ...existingTx,
        type: currentTargetDebt.type === 'payable' ? 'expense' : 'income',
        amount: payAmount,
        walletId: input.walletId,
        toWalletId: null,
        adminFee: 0,
        categoryId: currentTargetDebt.type === 'payable' ? 'cat-exp-other' : 'cat-inc-other',
        note: txNote,
        occurredAt: input.occurredAt,
        source: 'debt',
        updatedAt: now,
        deletedAt: null,
      };

      await database.debts.put(currentTargetDebt);
      await enqueueInTx(
        database,
        'debts',
        currentTargetDebt.id,
        'upsert',
        currentTargetDebt,
        `Cicilan ${currentTargetDebt.personName} · ${formatIdr(payAmount)}`,
        now,
      );

      await database.debtPayments.put(payment);
      await enqueueInTx(
        database,
        'debtPayments',
        payment.id,
        'upsert',
        payment,
        `Bayar ${currentTargetDebt.type === 'payable' ? 'utang' : 'piutang'} ${currentTargetDebt.personName}`,
        now,
      );

      await database.transactions.put(updatedTx);
      await enqueueInTx(database, 'transactions', updatedTx.id, 'upsert', updatedTx, updatedTx.note, now);
    },
  );
  emitMutation();
}

export async function convertTransactionToNewDebt(
  input: {
    transactionId: string;
    type: Debt['type'];
    personName: string;
    totalAmount: number;
    dueDate?: string | null;
    note?: string;
    walletId: string;
    occurredAt: string;
  },
  database: VeridgerDatabase = db,
): Promise<Debt | null> {
  const existingTx = await database.transactions.get(input.transactionId);
  if (!existingTx || existingTx.deletedAt) return null;

  const now = new Date().toISOString();
  const totalAmount = Math.max(1, Math.round(input.totalAmount));
  const cleanNote = (input.note ?? '').trim();

  const debt: Debt = {
    id: createUuid(),
    type: input.type,
    personName: input.personName.trim(),
    totalAmount,
    paidAmount: 0,
    dueDate: input.dueDate ?? null,
    note: cleanNote,
    status: 'open',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await database.transaction(
    'rw',
    [database.debts, database.debtPayments, database.transactions, database.syncQueue],
    async () => {
      // If this transaction was previously linked to a debt payment, unlink & revert that debt first.
      const prevPayment = await database.debtPayments
        .filter((p) => !p.deletedAt && p.transactionId === existingTx.id)
        .first();
      if (prevPayment) {
        const tombstonePayment: DebtPayment = { ...prevPayment, updatedAt: now, deletedAt: now };
        await database.debtPayments.put(tombstonePayment);
        await enqueueInTx(database, 'debtPayments', tombstonePayment.id, 'delete', tombstonePayment, 'Lepas cicilan lama', now);

        const prevDebt = await database.debts.get(prevPayment.debtId);
        if (prevDebt && !prevDebt.deletedAt) {
          const revertedPaid = Math.max(0, prevDebt.paidAmount - prevPayment.amount);
          const revertedDebt: Debt = {
            ...prevDebt,
            paidAmount: revertedPaid,
            status: revertedPaid >= prevDebt.totalAmount ? 'settled' : 'open',
            updatedAt: now,
          };
          await database.debts.put(revertedDebt);
          await enqueueInTx(database, 'debts', revertedDebt.id, 'upsert', revertedDebt, `Perbarui utang/piutang: ${revertedDebt.personName}`, now);
        }
      }

      await database.debts.put(debt);
      await enqueueInTx(
        database,
        'debts',
        debt.id,
        'upsert',
        debt,
        `${debt.type === 'payable' ? 'Utang' : 'Piutang'}: ${debt.personName}`,
        now,
      );

      const prefix = debt.type === 'payable' ? `Utang dari ${debt.personName}` : `Piutang ke ${debt.personName}`;
      const txNote = (cleanNote ? `${prefix} (${cleanNote})` : prefix).slice(0, 240);
      const updatedTx: Transaction = {
        ...existingTx,
        type: debt.type === 'payable' ? 'income' : 'expense',
        amount: totalAmount,
        walletId: input.walletId,
        toWalletId: null,
        adminFee: 0,
        categoryId: debt.type === 'payable' ? 'cat-inc-other' : 'cat-exp-other',
        note: txNote,
        occurredAt: input.occurredAt,
        source: 'debt',
        updatedAt: now,
        deletedAt: null,
      };
      await database.transactions.put(updatedTx);
      await enqueueInTx(database, 'transactions', updatedTx.id, 'upsert', updatedTx, updatedTx.note, now);
    },
  );
  emitMutation();
  return debt;
}

export async function deleteDebt(id: string, database: VeridgerDatabase = db): Promise<void> {
  const existing = await database.debts.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const tombstone: Debt = { ...existing, updatedAt: now, deletedAt: now };
  await database.transaction('rw', [database.debts, database.syncQueue], async () => {
    await database.debts.put(tombstone);
    await enqueueInTx(database, 'debts', tombstone.id, 'delete', tombstone, `Hapus catatan: ${existing.personName}`, now);
  });
  emitMutation();
}

// === INITIAL CLOUD SYNC ENQUEUE ===

export async function enqueueAllLocalForCloudMerge(
  database: VeridgerDatabase = db,
  opts?: { skipUntouchedSeeds?: boolean },
): Promise<number> {
  const skipUntouchedSeeds = opts?.skipUntouchedSeeds ?? true;
  const now = new Date().toISOString();
  let queued = 0;

  await database.transaction(
    'rw',
    [
      database.wallets,
      database.categories,
      database.transactions,
      database.budgets,
      database.savingsGoals,
      database.debts,
      database.debtPayments,
      database.syncQueue,
    ],
    async () => {
      const enqueueTable = async <T extends { id: string; updatedAt: string; deletedAt: string | null }>(
        entityType: SyncEntityType,
        rows: T[],
        labelFn: (row: T) => string,
      ) => {
        for (const row of rows) {
          if (skipUntouchedSeeds && row.updatedAt === SEED_EPOCH_ISO) {
            continue;
          }
          await enqueueInTx(
            database,
            entityType,
            row.id,
            row.deletedAt ? 'delete' : 'upsert',
            row as unknown as Record<string, unknown>,
            labelFn(row),
            now,
          );
          queued++;
        }
      };

      await enqueueTable('wallets', await database.wallets.toArray(), (w) => `Dompet: ${w.name}`);
      await enqueueTable('categories', await database.categories.toArray(), (c) => `Kategori: ${c.name}`);
      await enqueueTable('transactions', await database.transactions.toArray(), (t) => `Transaksi: ${t.note || formatIdr(t.amount)}`);
      await enqueueTable('budgets', await database.budgets.toArray(), (b) => `Anggaran ${b.monthKey}`);
      await enqueueTable('savingsGoals', await database.savingsGoals.toArray(), (g) => `Tabungan: ${g.name}`);
      await enqueueTable('debts', await database.debts.toArray(), (d) => `Utang/Piutang: ${d.personName}`);
      await enqueueTable('debtPayments', await database.debtPayments.toArray(), () => 'Pembayaran utang/piutang');
    },
  );

  if (queued > 0) {
    emitMutation();
  }
  return queued;
}

// === BACKUP EXPORT / IMPORT ===

export async function exportFullBackupJson(database: VeridgerDatabase = db): Promise<string> {
  const [wallets, categories, transactions, budgets, savingsGoals, debts, debtPayments] = await Promise.all([
    database.wallets.toArray(),
    database.categories.toArray(),
    database.transactions.toArray(),
    database.budgets.toArray(),
    database.savingsGoals.toArray(),
    database.debts.toArray(),
    database.debtPayments.toArray(),
  ]);

  return JSON.stringify(
    {
      app: 'Veridger',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: { wallets, categories, transactions, budgets, savingsGoals, debts, debtPayments },
    },
    null,
    2,
  );
}

export async function importFullBackupJson(rawJson: string, database: VeridgerDatabase = db): Promise<number> {
  const parsed = JSON.parse(rawJson) as {
    data?: {
      wallets?: Wallet[];
      categories?: Category[];
      transactions?: Transaction[];
      budgets?: Budget[];
      savingsGoals?: SavingsGoal[];
      debts?: Debt[];
      debtPayments?: DebtPayment[];
    };
  };
  if (!parsed?.data) {
    throw new Error('Format file backup JSON Veridger tidak valid.');
  }

  let total = 0;
  await database.transaction(
    'rw',
    [
      database.wallets,
      database.categories,
      database.transactions,
      database.budgets,
      database.savingsGoals,
      database.debts,
      database.debtPayments,
    ],
    async () => {
      if (parsed.data?.wallets?.length) {
        await database.wallets.bulkPut(parsed.data.wallets);
        total += parsed.data.wallets.length;
      }
      if (parsed.data?.categories?.length) {
        await database.categories.bulkPut(parsed.data.categories);
        total += parsed.data.categories.length;
      }
      if (parsed.data?.transactions?.length) {
        await database.transactions.bulkPut(parsed.data.transactions);
        total += parsed.data.transactions.length;
      }
      if (parsed.data?.budgets?.length) {
        await database.budgets.bulkPut(parsed.data.budgets);
        total += parsed.data.budgets.length;
      }
      if (parsed.data?.savingsGoals?.length) {
        await database.savingsGoals.bulkPut(parsed.data.savingsGoals);
        total += parsed.data.savingsGoals.length;
      }
      if (parsed.data?.debts?.length) {
        await database.debts.bulkPut(parsed.data.debts);
        total += parsed.data.debts.length;
      }
      if (parsed.data?.debtPayments?.length) {
        await database.debtPayments.bulkPut(parsed.data.debtPayments);
        total += parsed.data.debtPayments.length;
      }
    },
  );

  await enqueueAllLocalForCloudMerge(database);
  return total;
}

export async function exportTransactionsCsv(database: VeridgerDatabase = db): Promise<string> {
  const [txs, wallets, categories] = await Promise.all([
    database.transactions.filter((t) => !t.deletedAt).reverse().sortBy('occurredAt'),
    database.wallets.toArray(),
    database.categories.toArray(),
  ]);
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const escapeCsv = (val: string) => {
    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ['Tanggal', 'Tipe', 'Nominal (IDR)', 'Kategori', 'Dompet', 'Dompet Tujuan', 'Biaya Admin', 'Catatan', 'Sumber'];
  const rows = txs.map((t) =>
    [
      t.occurredAt,
      t.type,
      String(t.amount),
      t.categoryId ? (catMap.get(t.categoryId) ?? '') : '',
      walletMap.get(t.walletId) ?? '',
      t.toWalletId ? (walletMap.get(t.toWalletId) ?? '') : '',
      String(t.adminFee ?? 0),
      t.note,
      t.source,
    ]
      .map(escapeCsv)
      .join(','),
  );
  return [header.join(','), ...rows].join('\r\n');
}

export async function copyPreviousMonthBudgets(
  targetMonthKey: string,
  prevMonthKey: string,
  database: VeridgerDatabase = db,
): Promise<number> {
  const prevBudgets = await database.budgets
    .where('monthKey')
    .equals(prevMonthKey)
    .filter((b) => !b.deletedAt)
    .toArray();
  let copied = 0;
  for (const pb of prevBudgets) {
    await saveBudget(
      {
        categoryId: pb.categoryId,
        monthKey: targetMonthKey,
        limitAmount: pb.limitAmount,
      },
      database,
    );
    copied++;
  }
  return copied;
}

export async function clearAllLocalData(database: VeridgerDatabase = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.wallets,
      database.categories,
      database.transactions,
      database.budgets,
      database.savingsGoals,
      database.debts,
      database.debtPayments,
      database.syncQueue,
      database.syncLog,
      database.syncMeta,
    ],
    async () => {
      await Promise.all([
        database.wallets.clear(),
        database.categories.clear(),
        database.transactions.clear(),
        database.budgets.clear(),
        database.savingsGoals.clear(),
        database.debts.clear(),
        database.debtPayments.clear(),
        database.syncQueue.clear(),
        database.syncLog.clear(),
        database.syncMeta.clear(),
      ]);
    },
  );
}

export { getMonthKey };
