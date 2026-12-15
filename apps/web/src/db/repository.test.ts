import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { VeridgerDatabase } from './database';
import {
  computeWalletBalances,
  convertTransactionToNewDebt,
  deleteTransaction,
  ensureSeeded,
  linkOrUpdateDebtPaymentForTransaction,
  recordDebtPayment,
  saveDebt,
  saveTransaction,
  saveWallet,
  updateWalletWithReconciliation,
} from './repository';

describe('@veridger/web wallet reconciliation', () => {
  it('creates an income adjustment transaction when target balance is higher and preserves initialBalance', async () => {
    const testDb = new VeridgerDatabase(`veridger_wallet_test_${Date.now()}_1`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      {
        name: 'BCA Utama',
        type: 'bank',
        initialBalance: 1_000_000,
      },
      testDb,
    );

    await saveTransaction(
      {
        type: 'expense',
        amount: 200_000,
        walletId: wallet.id,
        categoryId: 'cat-exp-food',
        note: 'Belanja bulanan',
        occurredAt: '2026-12-14T08:00:00.000Z',
      },
      testDb,
    );

    // Current balance is 800,000. Reconcile up to 950,000 -> +150,000 income diff
    await testDb.syncQueue.clear();
    const result = await updateWalletWithReconciliation(
      {
        id: wallet.id,
        name: wallet.name,
        type: wallet.type,
        targetBalance: 950_000,
      },
      testDb,
    );

    expect(result.diff).toBe(150_000);
    expect(result.wallet.initialBalance).toBe(1_000_000);
    expect(result.adjustmentTransaction).not.toBeNull();
    expect(result.adjustmentTransaction?.type).toBe('income');
    expect(result.adjustmentTransaction?.amount).toBe(150_000);
    expect(result.adjustmentTransaction?.source).toBe('adjustment');
    expect(result.adjustmentTransaction?.categoryId).toBe('cat-inc-other');
    expect(result.adjustmentTransaction?.note).toBe('Penyesuaian saldo');

    const wallets = await testDb.wallets.toArray();
    const transactions = await testDb.transactions.toArray();
    const balances = computeWalletBalances(wallets, transactions);
    expect(balances.get(wallet.id)).toBe(950_000);

    // Metadata did not change, so only the adjustment transaction should be enqueued
    const queue = await testDb.syncQueue.toArray();
    expect(queue).toHaveLength(1);
    expect(queue[0]?.entityType).toBe('transactions');
    expect(queue[0]?.entityId).toBe(result.adjustmentTransaction?.id);

    await testDb.delete();
  });

  it('creates an expense adjustment transaction when target balance is lower with custom note', async () => {
    const testDb = new VeridgerDatabase(`veridger_wallet_test_${Date.now()}_2`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      {
        name: 'Dompet Harian',
        type: 'cash',
        initialBalance: 500_000,
      },
      testDb,
    );

    await testDb.syncQueue.clear();
    const result = await updateWalletWithReconciliation(
      {
        id: wallet.id,
        name: 'Dompet Saku',
        type: 'cash',
        targetBalance: 425_000,
        adjustmentNote: 'Rekonsiliasi uang fisik',
      },
      testDb,
    );

    expect(result.diff).toBe(-75_000);
    expect(result.wallet.name).toBe('Dompet Saku');
    expect(result.wallet.initialBalance).toBe(500_000);
    expect(result.adjustmentTransaction).not.toBeNull();
    expect(result.adjustmentTransaction?.type).toBe('expense');
    expect(result.adjustmentTransaction?.amount).toBe(75_000);
    expect(result.adjustmentTransaction?.source).toBe('adjustment');
    expect(result.adjustmentTransaction?.categoryId).toBe('cat-exp-other');
    expect(result.adjustmentTransaction?.note).toBe('Rekonsiliasi uang fisik');

    const wallets = await testDb.wallets.toArray();
    const transactions = await testDb.transactions.toArray();
    const balances = computeWalletBalances(wallets, transactions);
    expect(balances.get(wallet.id)).toBe(425_000);

    // Both wallet metadata and adjustment transaction should be enqueued
    const queue = await testDb.syncQueue.toArray();
    expect(queue).toHaveLength(2);
    expect(queue.map((q) => q.entityType).sort()).toEqual(['transactions', 'wallets']);

    await testDb.delete();
  });

  it('does not create any adjustment transaction when balance is unchanged', async () => {
    const testDb = new VeridgerDatabase(`veridger_wallet_test_${Date.now()}_3`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      {
        name: 'GoPay',
        type: 'ewallet',
        initialBalance: 300_000,
      },
      testDb,
    );

    await testDb.syncQueue.clear();
    const result = await updateWalletWithReconciliation(
      {
        id: wallet.id,
        name: 'GoPay Utama',
        type: 'ewallet',
        targetBalance: 300_000,
      },
      testDb,
    );

    expect(result.diff).toBe(0);
    expect(result.adjustmentTransaction).toBeNull();
    expect(result.wallet.name).toBe('GoPay Utama');
    expect(result.wallet.initialBalance).toBe(300_000);

    expect(await testDb.transactions.count()).toBe(0);
    const queue = await testDb.syncQueue.toArray();
    expect(queue).toHaveLength(1);
    expect(queue[0]?.entityType).toBe('wallets');

    await testDb.delete();
  });
});

describe('@veridger/web debt & receivable wallet recording', () => {
  it('records payable debt as income transaction on wallet and balances out when settled', async () => {
    const testDb = new VeridgerDatabase(`veridger_debt_test_${Date.now()}_1`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      { name: 'Dompet Tunai', type: 'cash', initialBalance: 500_000 },
      testDb,
    );
    await testDb.syncQueue.clear();

    const debt = await saveDebt(
      {
        type: 'payable',
        personName: 'Budi',
        totalAmount: 200_000,
        note: 'Pinjam servis motor',
        walletId: wallet.id,
        occurredAt: '2026-12-15T10:00:00.000Z',
      },
      testDb,
    );

    const txsAfterCreate = await testDb.transactions.toArray();
    expect(txsAfterCreate).toHaveLength(1);
    expect(txsAfterCreate[0]?.type).toBe('income');
    expect(txsAfterCreate[0]?.amount).toBe(200_000);
    expect(txsAfterCreate[0]?.source).toBe('debt');
    expect(txsAfterCreate[0]?.note).toBe('Utang dari Budi (Pinjam servis motor)');

    const balancesAfterBorrow = computeWalletBalances(await testDb.wallets.toArray(), txsAfterCreate);
    expect(balancesAfterBorrow.get(wallet.id)).toBe(700_000);

    const queue = await testDb.syncQueue.toArray();
    expect(queue.map((q) => q.entityType).sort()).toEqual(['debts', 'transactions']);

    // Settling the debt subtracts 200,000 back from wallet -> net 500,000
    await recordDebtPayment({ debtId: debt.id, amount: 200_000, walletId: wallet.id }, testDb);
    const balancesAfterSettle = computeWalletBalances(
      await testDb.wallets.toArray(),
      await testDb.transactions.toArray(),
    );
    expect(balancesAfterSettle.get(wallet.id)).toBe(500_000);

    await testDb.delete();
  });

  it('records receivable debt as expense transaction on wallet and skips tx when walletId is null', async () => {
    const testDb = new VeridgerDatabase(`veridger_debt_test_${Date.now()}_2`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      { name: 'BCA', type: 'bank', initialBalance: 1_000_000 },
      testDb,
    );

    await saveDebt(
      {
        type: 'receivable',
        personName: 'Siti',
        totalAmount: 150_000,
        walletId: wallet.id,
        occurredAt: '2026-12-15T11:00:00.000Z',
      },
      testDb,
    );

    await saveDebt(
      {
        type: 'payable',
        personName: 'Andi',
        totalAmount: 50_000,
        walletId: null,
      },
      testDb,
    );

    const txs = await testDb.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0]?.type).toBe('expense');
    expect(txs[0]?.amount).toBe(150_000);
    expect(txs[0]?.note).toBe('Piutang ke Siti');

    const balances = computeWalletBalances(await testDb.wallets.toArray(), txs);
    expect(balances.get(wallet.id)).toBe(850_000);
    expect(await testDb.debts.count()).toBe(2);

    await testDb.delete();
  });

  it('links existing transaction to Perencanaan debt, updates amount/target debt, and reverts on delete', async () => {
    const testDb = new VeridgerDatabase(`veridger_debt_test_${Date.now()}_3`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      { name: 'BCA', type: 'bank', initialBalance: 1_000_000 },
      testDb,
    );
    const debtA = await saveDebt(
      { type: 'payable', personName: 'Budi', totalAmount: 300_000, walletId: null },
      testDb,
    );
    const debtB = await saveDebt(
      { type: 'payable', personName: 'Citra', totalAmount: 250_000, walletId: null },
      testDb,
    );

    // Existing regular expense transaction
    const tx = await saveTransaction(
      {
        type: 'expense',
        amount: 100_000,
        walletId: wallet.id,
        categoryId: 'cat-exp-other',
        note: 'Transfer ke Budi',
        occurredAt: '2026-12-15T09:00:00.000Z',
      },
      testDb,
    );

    // 1. Link existing tx to debtA (no duplicate tx)
    await linkOrUpdateDebtPaymentForTransaction(
      {
        transactionId: tx.id,
        debtId: debtA.id,
        amount: 100_000,
        walletId: wallet.id,
        occurredAt: '2026-12-15T09:00:00.000Z',
        note: 'Cicilan 1',
      },
      testDb,
    );

    expect(await testDb.transactions.count()).toBe(1);
    const updatedTx = await testDb.transactions.get(tx.id);
    expect(updatedTx?.source).toBe('debt');
    expect(updatedTx?.note).toBe('Bayar utang ke Budi (Cicilan 1)');
    expect((await testDb.debts.get(debtA.id))?.paidAmount).toBe(100_000);

    // 2. Edit linked tx: change amount to 150,000 and switch to debtB
    await linkOrUpdateDebtPaymentForTransaction(
      {
        transactionId: tx.id,
        debtId: debtB.id,
        amount: 150_000,
        walletId: wallet.id,
        occurredAt: '2026-12-15T09:30:00.000Z',
        note: 'Pindah ke Citra',
      },
      testDb,
    );

    expect((await testDb.debts.get(debtA.id))?.paidAmount).toBe(0);
    expect((await testDb.debts.get(debtB.id))?.paidAmount).toBe(150_000);
    expect((await testDb.transactions.get(tx.id))?.amount).toBe(150_000);

    // 3. Delete linked tx: reverts debtB.paidAmount back to 0 and soft-deletes payment
    await deleteTransaction(tx.id, testDb);
    expect((await testDb.debts.get(debtB.id))?.paidAmount).toBe(0);
    const activePayments = await testDb.debtPayments.filter((p) => !p.deletedAt).toArray();
    expect(activePayments).toHaveLength(0);

    await testDb.delete();
  });

  it('converts an existing transaction into a new debt in-place without duplicating transaction', async () => {
    const testDb = new VeridgerDatabase(`veridger_debt_test_${Date.now()}_4`);
    await ensureSeeded(testDb);

    const wallet = await saveWallet(
      { name: 'Tunai', type: 'cash', initialBalance: 500_000 },
      testDb,
    );
    const tx = await saveTransaction(
      {
        type: 'expense',
        amount: 120_000,
        walletId: wallet.id,
        categoryId: 'cat-exp-other',
        note: 'Talangin makan tim',
        occurredAt: '2026-12-15T12:00:00.000Z',
      },
      testDb,
    );

    const createdDebt = await convertTransactionToNewDebt(
      {
        transactionId: tx.id,
        type: 'receivable',
        personName: 'Doni',
        totalAmount: 120_000,
        dueDate: '2026-12-25',
        note: 'Talangin makan tim',
        walletId: wallet.id,
        occurredAt: '2026-12-15T12:00:00.000Z',
      },
      testDb,
    );

    expect(createdDebt).not.toBeNull();
    expect(createdDebt?.type).toBe('receivable');
    expect(createdDebt?.personName).toBe('Doni');
    expect(await testDb.transactions.count()).toBe(1);
    const updatedTx = await testDb.transactions.get(tx.id);
    expect(updatedTx?.source).toBe('debt');
    expect(updatedTx?.type).toBe('expense');
    expect(updatedTx?.note).toBe('Piutang ke Doni (Talangin makan tim)');

    await testDb.delete();
  });
});
