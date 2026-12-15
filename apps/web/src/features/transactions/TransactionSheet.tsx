import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Mic, Trash2 } from 'lucide-react';
import { formatIdr, toLocalDateKey, type Debt } from '@veridger/shared';
import { db } from '../../db/database';
import {
  convertTransactionToNewDebt,
  deleteTransaction,
  linkOrUpdateDebtPaymentForTransaction,
  recordDebtPayment,
  saveDebt,
  saveTransaction,
} from '../../db/repository';
import { triggerHaptic } from '../../platform/runtime';
import { useApp, type TransactionSheetType } from '../../store/AppContext';
import { AmountInput } from '../../components/AmountInput';
import { BottomSheet } from '../../components/BottomSheet';
import { DomainIcon } from '../../components/DomainIcon';

function toLocalDateTimeInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type DebtActionMode = 'pay' | 'new';

export function TransactionSheet() {
  const { txSheet, closeTxSheet, openVoiceSheet, showToast } = useApp();

  const wallets = useLiveQuery(() => db.wallets.filter((w) => !w.deletedAt && !w.isArchived).sortBy('sortOrder'), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];
  const debts = useLiveQuery(() => db.debts.filter((d) => !d.deletedAt).toArray(), []) ?? [];
  const debtPayments = useLiveQuery(() => db.debtPayments.filter((p) => !p.deletedAt).toArray(), []) ?? [];

  const editingPayment = useMemo(() => {
    if (!txSheet.editing) return null;
    return debtPayments.find((p) => p.transactionId === txSheet.editing!.id) ?? null;
  }, [txSheet.editing, debtPayments]);

  const selectableDebts = useMemo(() => {
    return debts
      .filter((d) => d.status !== 'settled' || d.id === editingPayment?.debtId)
      .sort((a, b) => {
        if (a.id === editingPayment?.debtId) return -1;
        if (b.id === editingPayment?.debtId) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [debts, editingPayment?.debtId]);

  const knownPersonNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const d of debts) {
      const trimmed = d.personName.trim();
      const key = trimmed.toLowerCase();
      if (trimmed && !seen.has(key)) {
        seen.add(key);
        list.push(trimmed);
      }
    }
    return list.slice(0, 6);
  }, [debts]);

  const [type, setType] = useState<TransactionSheetType>('expense');
  const [amount, setAmount] = useState(0);
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [adminFee, setAdminFee] = useState(0);
  const [categoryId, setCategoryId] = useState('');
  const [occurredAtLocal, setOccurredAtLocal] = useState('');
  const [note, setNote] = useState('');

  // Debt mode states (supports both paying existing Perencanaan debts & creating new ones)
  const [debtMode, setDebtMode] = useState<DebtActionMode>('new');
  const [selectedDebtId, setSelectedDebtId] = useState('');
  const [debtType, setDebtType] = useState<Debt['type']>('payable');
  const [debtPerson, setDebtPerson] = useState('');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [debtRecordWallet, setDebtRecordWallet] = useState(true);
  const [saving, setSaving] = useState(false);

  const hydratedEditingIdRef = useRef<string | null>(null);

  const filteredCategories = useMemo(() => {
    const priorityIds = ['cat-exp-food', 'cat-exp-transport', 'cat-exp-shopping', 'cat-inc-salary', 'cat-inc-business'];
    return categories
      .filter((c) => (type === 'income' ? c.type === 'income' : c.type === 'expense'))
      .sort((a, b) => {
        const pa = priorityIds.indexOf(a.id);
        const pb = priorityIds.indexOf(b.id);
        if (pa !== -1 || pb !== -1) {
          return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
        }
        return a.name.localeCompare(b.name, 'id');
      });
  }, [categories, type]);

  const selectedDebt = useMemo(
    () => selectableDebts.find((d) => d.id === selectedDebtId) ?? null,
    [selectableDebts, selectedDebtId],
  );

  // Initialize form whenever sheet opens
  useEffect(() => {
    if (!txSheet.open) {
      hydratedEditingIdRef.current = null;
      return;
    }

    if (txSheet.editing) {
      const tx = txSheet.editing;
      const linked = debtPayments.find((p) => p.transactionId === tx.id) ?? null;

      // Only run initial hydration once per opened transaction (or when linked payment arrives from Dexie)
      const hydrateKey = `${tx.id}:${linked?.id ?? 'none'}`;
      if (hydratedEditingIdRef.current === hydrateKey) return;
      hydratedEditingIdRef.current = hydrateKey;

      setAmount(tx.amount);
      setWalletId(tx.walletId);
      setToWalletId(tx.toWalletId ?? '');
      setAdminFee(tx.adminFee ?? 0);
      setCategoryId(tx.categoryId ?? '');
      setOccurredAtLocal(toLocalDateTimeInputValue(tx.occurredAt));
      setDebtRecordWallet(true);
      setDebtDueDate('');
      setDebtPerson('');
      setDebtType(tx.type === 'income' ? 'payable' : 'receivable');

      if (linked) {
        setType('debt');
        setDebtMode('pay');
        setSelectedDebtId(linked.debtId);
        setNote(linked.note);
      } else {
        setType(tx.type);
        setDebtMode(selectableDebts.length > 0 ? 'pay' : 'new');
        setSelectedDebtId(selectableDebts[0]?.id ?? '');
        setNote(tx.note);
      }
    } else {
      if (hydratedEditingIdRef.current === 'new') return;
      hydratedEditingIdRef.current = 'new';

      const nextType = txSheet.presetType ?? 'expense';
      setType(nextType);
      setAmount(0);
      setWalletId(wallets[0]?.id ?? '');
      setToWalletId(wallets[1]?.id ?? wallets[0]?.id ?? '');
      setAdminFee(0);
      const firstCat = categories.find((c) => c.type === (nextType === 'income' ? 'income' : 'expense'));
      setCategoryId(firstCat?.id ?? '');
      if (txSheet.presetDateKey) {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        setOccurredAtLocal(`${txSheet.presetDateKey}T${hh}:${mm}`);
      } else {
        setOccurredAtLocal(toLocalDateTimeInputValue(new Date().toISOString()));
      }
      setNote('');
      setDebtMode(selectableDebts.length > 0 ? 'pay' : 'new');
      setSelectedDebtId(selectableDebts[0]?.id ?? '');
      setDebtType('payable');
      setDebtPerson('');
      setDebtDueDate('');
      setDebtRecordWallet(true);
    }
  }, [
    txSheet.open,
    txSheet.editing,
    txSheet.presetDateKey,
    txSheet.presetType,
    wallets.length,
    categories.length,
    debtPayments,
    selectableDebts,
  ]);

  // Ensure walletId gets populated if Dexie wallets load slightly after open
  useEffect(() => {
    if (txSheet.open && !walletId && wallets.length > 0) {
      setWalletId(wallets[0].id);
      if (!toWalletId) setToWalletId(wallets[1]?.id ?? wallets[0].id);
    }
  }, [txSheet.open, walletId, toWalletId, wallets]);

  // Ensure selectedDebtId points to a valid debt when switching to pay mode
  useEffect(() => {
    if (type === 'debt' && debtMode === 'pay' && selectableDebts.length > 0) {
      const valid = selectableDebts.some((d) => d.id === selectedDebtId);
      if (!valid) {
        setSelectedDebtId(selectableDebts[0].id);
      }
    }
  }, [type, debtMode, selectableDebts, selectedDebtId]);

  useEffect(() => {
    if (type !== 'transfer' && type !== 'debt' && filteredCategories.length > 0) {
      const valid = filteredCategories.some((c) => c.id === categoryId);
      if (!valid) setCategoryId(filteredCategories[0].id);
    }
  }, [type, filteredCategories, categoryId]);

  const handleSelectDebt = (debt: Debt) => {
    setSelectedDebtId(debt.id);
    if (!txSheet.editing) {
      const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
      if (remaining > 0) setAmount(remaining);
    }
  };

  const handleSwitchDebtMode = (nextMode: DebtActionMode) => {
    setDebtMode(nextMode);
    if (nextMode === 'pay' && !txSheet.editing && amount === 0) {
      const first = selectableDebts.find((d) => d.id === selectedDebtId) ?? selectableDebts[0];
      if (first) {
        setSelectedDebtId(first.id);
        const remaining = Math.max(0, first.totalAmount - first.paidAmount);
        if (remaining > 0) setAmount(remaining);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) {
      showToast({ message: 'Masukkan nominal lebih dari Rp 0.', tone: 'error' });
      return;
    }

    const iso = occurredAtLocal ? new Date(occurredAtLocal).toISOString() : new Date().toISOString();

    if (type === 'debt') {
      if (debtMode === 'pay') {
        if (!selectedDebtId) {
          showToast({ message: 'Pilih catatan utang/piutang dari Perencanaan terlebih dahulu.', tone: 'error' });
          return;
        }
        if ((txSheet.editing || debtRecordWallet) && !walletId) {
          showToast({ message: 'Pilih dompet terlebih dahulu.', tone: 'error' });
          return;
        }

        setSaving(true);
        try {
          if (txSheet.editing) {
            await linkOrUpdateDebtPaymentForTransaction({
              transactionId: txSheet.editing.id,
              debtId: selectedDebtId,
              amount,
              walletId,
              occurredAt: iso,
              note,
            });
            triggerHaptic('success');
            showToast({
              message: editingPayment
                ? 'Pembayaran utang/piutang diperbarui & disinkronkan.'
                : 'Transaksi ditautkan ke pembayaran utang/piutang.',
              tone: 'success',
            });
          } else {
            await recordDebtPayment({
              debtId: selectedDebtId,
              amount,
              walletId: debtRecordWallet ? walletId : null,
              note,
              paidAt: iso,
            });
            triggerHaptic('success');
            showToast({
              message: debtRecordWallet
                ? 'Pembayaran tercatat & saldo dompet diperbarui.'
                : 'Pembayaran tercatat di menu Rencana → Utang.',
              tone: 'success',
            });
          }
          closeTxSheet();
        } finally {
          setSaving(false);
        }
        return;
      }

      // debtMode === 'new'
      if (!debtPerson.trim()) {
        showToast({ message: 'Masukkan nama orang atau pihak terkait.', tone: 'error' });
        return;
      }
      if ((txSheet.editing || debtRecordWallet) && !walletId) {
        showToast({ message: 'Pilih dompet terlebih dahulu.', tone: 'error' });
        return;
      }

      setSaving(true);
      try {
        const label = debtType === 'payable' ? 'Utang' : 'Piutang';
        if (txSheet.editing) {
          await convertTransactionToNewDebt({
            transactionId: txSheet.editing.id,
            type: debtType,
            personName: debtPerson,
            totalAmount: amount,
            dueDate: debtDueDate || null,
            note,
            walletId,
            occurredAt: iso,
          });
          triggerHaptic('success');
          showToast({
            message: `Transaksi diubah menjadi ${label} & masuk menu Rencana → Utang.`,
            tone: 'success',
          });
        } else {
          await saveDebt({
            type: debtType,
            personName: debtPerson,
            totalAmount: amount,
            dueDate: debtDueDate || null,
            note,
            walletId: debtRecordWallet ? walletId : null,
            occurredAt: iso,
          });
          triggerHaptic('success');
          showToast({
            message: debtRecordWallet
              ? `${label} tercatat & saldo dompet diperbarui.`
              : `${label} tercatat di menu Rencana → Utang.`,
            tone: 'success',
          });
        }
        closeTxSheet();
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!walletId) {
      showToast({ message: 'Pilih dompet terlebih dahulu.', tone: 'error' });
      return;
    }
    if (type === 'transfer' && (!toWalletId || toWalletId === walletId)) {
      showToast({ message: 'Dompet tujuan transfer harus berbeda dari dompet asal.', tone: 'error' });
      return;
    }

    setSaving(true);
    try {
      await saveTransaction({
        id: txSheet.editing?.id,
        type,
        amount,
        walletId,
        toWalletId: type === 'transfer' ? toWalletId : null,
        adminFee: type === 'transfer' ? adminFee : 0,
        categoryId: type === 'transfer' ? null : categoryId || null,
        note,
        occurredAt: iso,
        source: editingPayment ? 'manual' : (txSheet.editing?.source ?? 'manual'),
      });
      triggerHaptic('success');
      showToast({
        message: txSheet.editing ? 'Transaksi diperbarui & masuk antrean sync.' : 'Transaksi tercatat & masuk antrean sync.',
        tone: 'success',
      });
      closeTxSheet();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!txSheet.editing) return;
    await deleteTransaction(txSheet.editing.id);
    triggerHaptic('light');
    showToast({
      message: editingPayment
        ? 'Transaksi & cicilan utang terkait dihapus.'
        : 'Transaksi dihapus.',
      tone: 'default',
    });
    closeTxSheet();
  };

  const todayKey = toLocalDateKey(new Date());

  const submitLabel = (() => {
    if (saving) return 'Menyimpan...';
    if (type === 'debt') {
      if (debtMode === 'pay') {
        return txSheet.editing ? 'Simpan Pembayaran' : 'Catat Pembayaran';
      }
      if (txSheet.editing) {
        return debtType === 'payable' ? 'Ubah ke Utang' : 'Ubah ke Piutang';
      }
      return debtType === 'payable' ? 'Simpan Utang' : 'Simpan Piutang';
    }
    return txSheet.editing ? 'Simpan Perubahan' : 'Simpan Transaksi';
  })();

  return (
    <BottomSheet
      open={txSheet.open}
      onClose={closeTxSheet}
      title={txSheet.editing ? 'Edit Transaksi' : 'Catat Transaksi'}
      subtitle={
        editingPayment
          ? 'Terhubung dengan cicilan di Rencana → Utang'
          : txSheet.editing
            ? 'Perubahan otomatis masuk antrean sinkronisasi'
            : undefined
      }
      headerRight={
        !txSheet.editing ? (
          <button
            type="button"
            onClick={() => {
              closeTxSheet();
              openVoiceSheet();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11.5px] font-semibold"
            style={{
              backgroundColor: 'var(--v-accent-soft)',
              borderColor: 'var(--v-accent-border)',
              color: 'var(--v-accent)',
            }}
          >
            <Mic size={13} />
            <span>Suara AI</span>
          </button>
        ) : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Transaction Type (all 4 modes available for both create & edit) */}
        <div
          className="grid grid-cols-4 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--v-surface-2)' }}
        >
          {(
            [
              { id: 'expense', label: 'Pengeluaran' },
              { id: 'income', label: 'Pemasukan' },
              { id: 'transfer', label: 'Transfer' },
              { id: 'debt', label: 'Utang' },
            ] as const
          ).map((item) => {
            const active = type === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setType(item.id);
                  if (item.id === 'debt' && selectableDebts.length > 0 && !selectedDebtId) {
                    setSelectedDebtId(selectableDebts[0].id);
                  }
                }}
                className="rounded-lg py-2 text-[11.5px] font-semibold transition-all"
                style={{
                  backgroundColor: active ? 'var(--v-surface-1)' : 'transparent',
                  color: active
                    ? item.id === 'expense'
                      ? 'var(--v-expense)'
                      : item.id === 'income'
                        ? 'var(--v-income)'
                        : item.id === 'debt'
                          ? 'var(--v-accent)'
                          : 'var(--v-ink-primary)'
                    : 'var(--v-ink-muted)',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Debt / Receivable Section */}
        {type === 'debt' && (
          <div className="space-y-3">
            {/* Mode Switch: Pay existing from Perencanaan vs Create New */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl p-1"
              style={{ backgroundColor: 'var(--v-surface-2)' }}
            >
              {(
                [
                  {
                    id: 'pay',
                    label:
                      selectableDebts.length > 0
                        ? `Bayar / Cicil (${selectableDebts.length})`
                        : 'Bayar / Cicil',
                  },
                  { id: 'new', label: 'Utang Baru' },
                ] as const
              ).map((opt) => {
                const active = debtMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSwitchDebtMode(opt.id)}
                    className="rounded-lg py-2 text-[11.5px] font-semibold transition-all"
                    style={{
                      backgroundColor: active ? 'var(--v-surface-1)' : 'transparent',
                      color: active ? 'var(--v-accent)' : 'var(--v-ink-muted)',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {debtMode === 'pay' ? (
              <div className="space-y-2">
                <label className="block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                  Pilih dari Perencanaan → Utang
                </label>
                {selectableDebts.length === 0 ? (
                  <div
                    className="rounded-xl border px-3.5 py-4 text-center"
                    style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline)' }}
                  >
                    <p className="text-[12.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      Belum ada utang/piutang aktif di Perencanaan
                    </p>
                    <p className="mt-1 text-[11.5px]" style={{ color: 'var(--v-ink-muted)' }}>
                      Buat catatan baru lewat tab Utang Baru di atas.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDebtMode('new')}
                      className="mt-2.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold"
                      style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                    >
                      + Buat Utang / Piutang Baru
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[176px] space-y-1.5 overflow-y-auto pr-0.5">
                    {selectableDebts.map((debt) => {
                      const active = debt.id === selectedDebtId;
                      const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
                      return (
                        <button
                          key={debt.id}
                          type="button"
                          onClick={() => handleSelectDebt(debt)}
                          className="flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--v-accent-soft)' : 'var(--v-surface-1)',
                            borderColor: active ? 'var(--v-accent-border)' : 'var(--v-hairline)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                                style={{
                                  backgroundColor:
                                    debt.type === 'payable' ? 'var(--v-expense-soft)' : 'var(--v-income-soft)',
                                  color: debt.type === 'payable' ? 'var(--v-expense)' : 'var(--v-income)',
                                }}
                              >
                                {debt.type === 'payable' ? 'Utang' : 'Piutang'}
                              </span>
                              <span
                                className="truncate text-[13px] font-semibold"
                                style={{ color: 'var(--v-ink-primary)' }}
                              >
                                {debt.personName}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                              {debt.dueDate ? `Tempo ${debt.dueDate}` : 'Tanpa tenggat'}
                              {debt.note ? ` · ${debt.note}` : ''}
                            </div>
                          </div>
                          <div className="font-mono-num shrink-0 text-right">
                            <div
                              className="text-[12px] font-bold"
                              style={{ color: active ? 'var(--v-accent)' : 'var(--v-ink-primary)' }}
                            >
                              Sisa {formatIdr(remaining)}
                            </div>
                            <div className="text-[10px]" style={{ color: 'var(--v-ink-muted)' }}>
                              dari {formatIdr(debt.totalAmount)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl p-1"
                  style={{ backgroundColor: 'var(--v-surface-2)' }}
                >
                  {(
                    [
                      { id: 'payable', label: 'Saya Berutang (Utang)' },
                      { id: 'receivable', label: 'Orang Berutang (Piutang)' },
                    ] as const
                  ).map((opt) => {
                    const active = debtType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDebtType(opt.id)}
                        className="rounded-lg py-2 text-[11.5px] font-semibold transition-all"
                        style={{
                          backgroundColor: active ? 'var(--v-surface-1)' : 'transparent',
                          color: active
                            ? opt.id === 'payable'
                              ? 'var(--v-expense)'
                              : 'var(--v-income)'
                            : 'var(--v-ink-muted)',
                          boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : undefined,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                    Nama Orang / Pihak Terkait
                  </label>
                  <input
                    type="text"
                    required
                    value={debtPerson}
                    onChange={(e) => setDebtPerson(e.target.value)}
                    placeholder="Mis. Budi, Toko Sinar, Rekan Kantor..."
                    maxLength={80}
                    className="w-full rounded-xl border px-3.5 py-2.5 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--v-surface-2)',
                      borderColor: 'var(--v-hairline-strong)',
                      color: 'var(--v-ink-primary)',
                    }}
                  />
                  {knownPersonNames.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {knownPersonNames.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => setDebtPerson(name)}
                          className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor:
                              debtPerson.trim().toLowerCase() === name.toLowerCase()
                                ? 'var(--v-accent-soft)'
                                : 'var(--v-surface-2)',
                            borderColor:
                              debtPerson.trim().toLowerCase() === name.toLowerCase()
                                ? 'var(--v-accent-border)'
                                : 'var(--v-hairline)',
                            color:
                              debtPerson.trim().toLowerCase() === name.toLowerCase()
                                ? 'var(--v-accent)'
                                : 'var(--v-ink-secondary)',
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Amount */}
        <AmountInput
          label={type === 'debt' && debtMode === 'pay' ? 'Nominal Pembayaran' : 'Nominal'}
          value={amount}
          onChange={setAmount}
          autoFocus={!txSheet.editing && type !== 'debt'}
        />

        {/* Wallets */}
        {type === 'debt' ? (
          <div className="space-y-2.5">
            {!txSheet.editing && (
              <label className="flex items-center justify-between text-[12.5px]" style={{ color: 'var(--v-ink-primary)' }}>
                <span>Catat mutasi ke saldo dompet</span>
                <input
                  type="checkbox"
                  checked={debtRecordWallet}
                  onChange={(e) => setDebtRecordWallet(e.target.checked)}
                  className="h-4 w-4 accent-[var(--v-accent)]"
                />
              </label>
            )}
            {(txSheet.editing || debtRecordWallet) && (
              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                  {debtMode === 'pay'
                    ? selectedDebt?.type === 'receivable'
                      ? 'Masuk ke Dompet / Rekening'
                      : 'Bayar dari Dompet / Rekening'
                    : debtType === 'payable'
                      ? 'Masuk ke Dompet / Rekening'
                      : 'Keluar dari Dompet / Rekening'}
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] font-medium outline-none"
                  style={{
                    backgroundColor: 'var(--v-surface-2)',
                    borderColor: 'var(--v-hairline-strong)',
                    color: 'var(--v-ink-primary)',
                  }}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--v-ink-muted)' }}>
                  {debtMode === 'pay'
                    ? selectedDebt?.type === 'receivable'
                      ? `Penerimaan piutang dari ${selectedDebt.personName} tercatat sebagai Pemasukan & mengurangi sisa piutang.`
                      : selectedDebt
                        ? `Pembayaran utang ke ${selectedDebt.personName} tercatat sebagai Pengeluaran & mengurangi sisa utang.`
                        : 'Pilih catatan utang/piutang dari Perencanaan di atas.'
                    : debtType === 'payable'
                      ? 'Saldo dompet bertambah (uang pinjaman masuk) dan tagihan tercatat di Rencana → Utang.'
                      : 'Saldo dompet berkurang (uang dipinjamkan) dan piutang tercatat di Rencana → Utang.'}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className={type === 'transfer' ? 'grid grid-cols-2 gap-2.5' : ''}>
            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                {type === 'transfer' ? 'Dari Dompet' : 'Dompet / Rekening'}
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2.5 text-[13px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--v-surface-2)',
                  borderColor: 'var(--v-hairline-strong)',
                  color: 'var(--v-ink-primary)',
                }}
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            {type === 'transfer' && (
              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                  Ke Dompet
                </label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2.5 text-[13px] font-medium outline-none"
                  style={{
                    backgroundColor: 'var(--v-surface-2)',
                    borderColor: 'var(--v-hairline-strong)',
                    color: 'var(--v-ink-primary)',
                  }}
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {type === 'transfer' && (
          <AmountInput
            label="Biaya Admin (Opsional)"
            value={adminFee}
            onChange={setAdminFee}
            quickChips={[2500, 6500]}
          />
        )}

        {/* Categories */}
        {type !== 'transfer' && type !== 'debt' && (
          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Kategori
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {filteredCategories.map((cat) => {
                const selected = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    className="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--v-accent-soft)' : 'var(--v-surface-1)',
                      borderColor: selected ? 'var(--v-accent-border)' : 'var(--v-hairline)',
                      color: selected ? 'var(--v-accent)' : 'var(--v-ink-primary)',
                    }}
                  >
                    <DomainIcon name={cat.icon} size={20} />
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Date & Note */}
        <div className="grid grid-cols-1 gap-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                Tanggal & Waktu
              </label>
              <button
                type="button"
                onClick={() => setOccurredAtLocal(`${todayKey}T${toLocalDateTimeInputValue(new Date().toISOString()).slice(11)}`)}
                className="text-[11px] font-semibold"
                style={{ color: 'var(--v-accent)' }}
              >
                Sekarang
              </button>
            </div>
            <input
              type="datetime-local"
              value={occurredAtLocal}
              onChange={(e) => setOccurredAtLocal(e.target.value)}
              className="font-mono-num w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--v-surface-2)',
                borderColor: 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
              }}
            />
          </div>

          {type === 'debt' && debtMode === 'new' && (
            <div>
              <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                Jatuh Tempo (Opsional)
              </label>
              <input
                type="date"
                value={debtDueDate}
                onChange={(e) => setDebtDueDate(e.target.value)}
                className="font-mono-num w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--v-surface-2)',
                  borderColor: 'var(--v-hairline-strong)',
                  color: 'var(--v-ink-primary)',
                }}
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Catatan
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                type === 'debt'
                  ? debtMode === 'pay'
                    ? 'Mis. Cicilan ke-1, pelunasan via transfer...'
                    : 'Mis. Pinjam buat bayar servis motor...'
                  : 'Mis. Makan siang nasi padang, isi bensin...'
              }
              maxLength={240}
              className="w-full rounded-xl border px-3.5 py-2.5 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--v-surface-2)',
                borderColor: 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
              }}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          {txSheet.editing && (
            <button
              type="button"
              onClick={handleDelete}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[12.5px] font-semibold"
              style={{
                borderColor: 'var(--v-expense-soft)',
                backgroundColor: 'var(--v-expense-soft)',
                color: 'var(--v-expense)',
              }}
            >
              <Trash2 size={15} />
              <span>Hapus</span>
            </button>
          )}

          <button
            type="submit"
            disabled={saving}
            className="h-11 flex-1 rounded-xl text-[13.5px] font-semibold transition-opacity disabled:opacity-60"
            style={{
              backgroundColor: 'var(--v-accent)',
              color: 'var(--v-accent-ink)',
            }}
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
