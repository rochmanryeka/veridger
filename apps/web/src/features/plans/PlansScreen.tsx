import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  HandCoins,
  PiggyBank,
  Plus,
  Trash2,
  Wallet as WalletIcon,
} from 'lucide-react';
import {
  formatIdr,
  formatMonthLabelId,
  getMonthKey,
  shiftMonthKey,
  type Debt,
  type SavingsGoal,
  type Wallet,
} from '@veridger/shared';
import { db } from '../../db/database';
import {
  computeWalletBalances,
  contributeSavingsGoal,
  copyPreviousMonthBudgets,
  deleteBudget,
  deleteDebt,
  deleteSavingsGoal,
  deleteWallet,
  recordDebtPayment,
  saveBudget,
  saveDebt,
  saveSavingsGoal,
  saveWallet,
  updateWalletWithReconciliation,
} from '../../db/repository';
import { triggerHaptic } from '../../platform/runtime';
import { useApp } from '../../store/AppContext';
import { AmountInput } from '../../components/AmountInput';
import { BottomSheet } from '../../components/BottomSheet';
import { DomainIcon, walletTypeIconName, walletTypeLabel } from '../../components/DomainIcon';

type PlanSection = 'wallets' | 'budgets' | 'savings' | 'debts';

interface PendingDeleteTarget {
  kind: 'wallet' | 'budget' | 'goal' | 'debt';
  id: string;
  title: string;
  description: string;
}

export function PlansScreen() {
  const { activeMonth, hideBalances, showToast } = useApp();
  const [section, setSection] = useState<PlanSection>('wallets');

  const wallets = useLiveQuery(() => db.wallets.filter((w) => !w.deletedAt).sortBy('sortOrder'), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];
  const transactions = useLiveQuery(() => db.transactions.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const budgets = useLiveQuery(
    () => db.budgets.where('monthKey').equals(activeMonth).filter((b) => !b.deletedAt).toArray(),
    [activeMonth],
  ) ?? [];
  const savingsGoals = useLiveQuery(() => db.savingsGoals.filter((g) => !g.deletedAt).toArray(), []) ?? [];
  const debts = useLiveQuery(() => db.debts.filter((d) => !d.deletedAt).toArray(), []) ?? [];

  const balanceMap = useMemo(() => computeWalletBalances(wallets, transactions), [wallets, transactions]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const expenseCategories = useMemo(() => categories.filter((c) => c.type === 'expense'), [categories]);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || getMonthKey(tx.occurredAt) !== activeMonth || !tx.categoryId) continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) ?? 0) + tx.amount);
    }
    return map;
  }, [transactions, activeMonth]);

  // Modal states
  const [walletModal, setWalletModal] = useState<{ open: boolean; editing: Wallet | null }>({ open: false, editing: null });
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState<Wallet['type']>('bank');
  const [wBalance, setWBalance] = useState(0);
  const [wBalanceTouched, setWBalanceTouched] = useState(false);
  const [wAdjustNote, setWAdjustNote] = useState('');
  const [wInclude, setWInclude] = useState(true);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [bCatId, setBCatId] = useState('cat-exp-food');
  const [bLimit, setBLimit] = useState(0);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState(0);
  const [gCurrent, setGCurrent] = useState(0);
  const [gDate, setGDate] = useState('');

  const [contribModal, setContribModal] = useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = useState(0);
  const [contribWalletId, setContribWalletId] = useState('');
  const [contribRecordTx, setContribRecordTx] = useState(true);

  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [dType, setDType] = useState<Debt['type']>('payable');
  const [dPerson, setDPerson] = useState('');
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      switch (pendingDelete.kind) {
        case 'wallet':
          await deleteWallet(pendingDelete.id);
          setWalletModal({ open: false, editing: null });
          break;
        case 'budget':
          await deleteBudget(pendingDelete.id);
          break;
        case 'goal':
          await deleteSavingsGoal(pendingDelete.id);
          break;
        case 'debt':
          await deleteDebt(pendingDelete.id);
          break;
      }
      triggerHaptic('light');
      showToast({ message: `${pendingDelete.title} telah dihapus.`, tone: 'default' });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };
  const [dAmount, setDAmount] = useState(0);
  const [dDueDate, setDDueDate] = useState('');
  const [dNote, setDNote] = useState('');
  const [dWalletId, setDWalletId] = useState('');

  const [payDebtModal, setPayDebtModal] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payWalletId, setPayWalletId] = useState('');
  const [payNote, setPayNote] = useState('');

  const mask = (n: number) => (hideBalances ? 'Rp ••••' : formatIdr(n));

  const openWalletForm = (editing: Wallet | null) => {
    setWalletModal({ open: true, editing });
    if (editing) {
      const currentBal = balanceMap.get(editing.id) ?? editing.initialBalance;
      setWName(editing.name);
      setWType(editing.type);
      setWBalance(Math.max(0, currentBal));
      setWBalanceTouched(false);
      setWAdjustNote('');
      setWInclude(editing.includeInTotal);
    } else {
      setWName('');
      setWType('ewallet');
      setWBalance(0);
      setWBalanceTouched(false);
      setWAdjustNote('');
      setWInclude(true);
    }
  };

  const editingCurrentBalance = walletModal.editing
    ? (balanceMap.get(walletModal.editing.id) ?? walletModal.editing.initialBalance)
    : 0;
  const effectiveTargetBalance =
    walletModal.editing && !wBalanceTouched && editingCurrentBalance < 0
      ? editingCurrentBalance
      : wBalance;
  const walletBalanceDiff = walletModal.editing
    ? effectiveTargetBalance - editingCurrentBalance
    : 0;

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) return;

    if (walletModal.editing) {
      const result = await updateWalletWithReconciliation({
        id: walletModal.editing.id,
        name: wName,
        type: wType,
        targetBalance: walletBalanceDiff !== 0 ? wBalance : undefined,
        adjustmentNote: wAdjustNote,
        includeInTotal: wInclude,
        icon: walletTypeIconName(wType),
      });
      triggerHaptic('success');
      if (result.adjustmentTransaction) {
        const signedDiff = formatIdr(result.diff, { signed: true });
        showToast({
          message: `Saldo disesuaikan (${signedDiff}) & tercatat sebagai transaksi.`,
          tone: 'success',
        });
      } else {
        showToast({ message: 'Dompet disimpan & masuk antrean sync.', tone: 'success' });
      }
    } else {
      await saveWallet({
        name: wName,
        type: wType,
        initialBalance: wBalance,
        includeInTotal: wInclude,
        icon: walletTypeIconName(wType),
      });
      triggerHaptic('success');
      showToast({ message: 'Dompet disimpan & masuk antrean sync.', tone: 'success' });
    }
    setWalletModal({ open: false, editing: null });
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bLimit <= 0) return;
    await saveBudget({ categoryId: bCatId, monthKey: activeMonth, limitAmount: bLimit });
    triggerHaptic('success');
    showToast({ message: 'Anggaran bulanan disimpan.', tone: 'success' });
    setBudgetModalOpen(false);
    setBLimit(0);
  };

  const handleCopyPrevBudget = async () => {
    const prev = shiftMonthKey(activeMonth, -1);
    const copied = await copyPreviousMonthBudgets(activeMonth, prev);
    showToast({
      message: copied > 0 ? `${copied} anggaran disalin dari ${formatMonthLabelId(prev)}.` : 'Tidak ada anggaran di bulan sebelumnya.',
      tone: copied > 0 ? 'success' : 'default',
    });
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gName.trim() || gTarget <= 0) return;
    await saveSavingsGoal({
      name: gName,
      targetAmount: gTarget,
      currentAmount: gCurrent,
      targetDate: gDate || null,
    });
    triggerHaptic('success');
    showToast({ message: 'Target tabungan ditambahkan.', tone: 'success' });
    setGoalModalOpen(false);
    setGName('');
    setGTarget(0);
    setGCurrent(0);
    setGDate('');
  };

  const handleContributeGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribModal || contribAmount <= 0) return;
    await contributeSavingsGoal({
      goalId: contribModal.id,
      amount: contribAmount,
      walletId: contribRecordTx ? contribWalletId || wallets[0]?.id : null,
      recordAsTransaction: contribRecordTx,
    });
    triggerHaptic('success');
    showToast({ message: `Setoran ke ${contribModal.name} tercatat.`, tone: 'success' });
    setContribModal(null);
    setContribAmount(0);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dPerson.trim() || dAmount <= 0) return;
    await saveDebt({
      type: dType,
      personName: dPerson,
      totalAmount: dAmount,
      dueDate: dDueDate || null,
      note: dNote,
      walletId: dWalletId || null,
    });
    triggerHaptic('success');
    showToast({
      message: dWalletId
        ? 'Catatan utang/piutang disimpan & saldo dompet diperbarui.'
        : 'Catatan utang/piutang disimpan.',
      tone: 'success',
    });
    setDebtModalOpen(false);
    setDPerson('');
    setDAmount(0);
    setDDueDate('');
    setDNote('');
    setDWalletId('');
  };

  const handlePayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebtModal || payAmount <= 0) return;
    await recordDebtPayment({
      debtId: payDebtModal.id,
      amount: payAmount,
      walletId: payWalletId || null,
      note: payNote,
    });
    triggerHaptic('success');
    showToast({ message: 'Pembayaran cicilan tercatat.', tone: 'success' });
    setPayDebtModal(null);
    setPayAmount(0);
    setPayNote('');
  };

  return (
    <div className="space-y-4 px-4 pt-3 pb-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="font-display text-[19px] font-extrabold tracking-tight" style={{ color: 'var(--v-ink-primary)' }}>
          Perencanaan
        </h1>

        <button
          type="button"
          onClick={() => {
            if (section === 'wallets') openWalletForm(null);
            else if (section === 'budgets') {
              setBCatId(expenseCategories[0]?.id ?? 'cat-exp-food');
              setBLimit(0);
              setBudgetModalOpen(true);
            } else if (section === 'savings') setGoalModalOpen(true);
            else setDebtModalOpen(true);
          }}
          className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-bold text-white"
          style={{ background: 'var(--v-hero-gradient)' }}
        >
          <Plus size={14} strokeWidth={2.4} />
          <span>Tambah</span>
        </button>
      </div>

      {/* 4-Section Segmented Bar */}
      <div className="grid grid-cols-4 gap-1 rounded-full p-1" style={{ backgroundColor: 'var(--v-surface-2)' }}>
        {(
          [
            { id: 'wallets', label: 'Dompet' },
            { id: 'budgets', label: 'Anggaran' },
            { id: 'savings', label: 'Tabungan' },
            { id: 'debts', label: 'Utang' },
          ] as const
        ).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className="rounded-full py-1.5 text-[11.5px] font-bold transition-all"
              style={{
                backgroundColor: active ? 'var(--v-surface-1)' : 'transparent',
                color: active ? 'var(--v-accent)' : 'var(--v-ink-muted)',
                boxShadow: active ? 'var(--v-shadow-card)' : undefined,
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* === WALLETS SECTION === */}
      {section === 'wallets' && (
        <div className="space-y-2.5">
          <div className="v-card divide-y overflow-hidden rounded-[22px]" style={{ borderColor: 'var(--v-hairline)' }}>
            {wallets.map((w) => {
              const bal = balanceMap.get(w.id) ?? 0;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => openWalletForm(w)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                    >
                      <DomainIcon name={w.icon || walletTypeIconName(w.type)} size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                        {w.name}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                        {walletTypeLabel(w.type)} {!w.includeInTotal ? '· Di luar total' : ''}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                    {mask(bal)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* === BUDGETS SECTION === */}
      {section === 'budgets' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Periode: {formatMonthLabelId(activeMonth)}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyPrevBudget()}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              <Copy size={12} />
              <span>Salin Bulan Lalu</span>
            </button>
          </div>

          {budgets.length === 0 ? (
            <div className="rounded-xl border px-4 py-8 text-center" style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}>
              <WalletIcon size={22} className="mx-auto mb-2" style={{ color: 'var(--v-ink-muted)' }} />
              <p className="text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                Belum ada batas anggaran
              </p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
                Atur batas pengeluaran per kategori agar keuangan bulanan tetap terkendali.
              </p>
            </div>
          ) : (
            <div className="divide-y overflow-hidden rounded-xl border" style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}>
              {budgets.map((b) => {
                const cat = categoryMap.get(b.categoryId);
                const spent = spentByCategory.get(b.categoryId) ?? 0;
                const pct = b.limitAmount > 0 ? Math.round((spent / b.limitAmount) * 100) : 0;
                const remaining = b.limitAmount - spent;
                const barColor =
                  pct > 100 ? 'var(--v-expense)' : pct >= 80 ? 'var(--v-warning)' : 'var(--v-accent)';

                return (
                  <div key={b.id} className="p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <DomainIcon name={cat?.icon ?? 'tag'} size={15} />
                        <span className="text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                          {cat?.name ?? 'Kategori'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'budget',
                            id: b.id,
                            title: `Anggaran ${cat?.name ?? 'Kategori'}`,
                            description: `Batas anggaran ${formatIdr(b.limitAmount)} untuk ${formatMonthLabelId(activeMonth)} akan dihapus dari perencanaan.`,
                          })
                        }
                        aria-label="Hapus anggaran"
                        style={{ color: 'var(--v-ink-muted)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--v-surface-2)' }}>
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }} />
                    </div>
                    <div className="font-mono-num mt-1.5 flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--v-ink-secondary)' }}>
                        Terpakai {mask(spent)} / {mask(b.limitAmount)}
                      </span>
                      <span className="font-semibold" style={{ color: barColor }}>
                        {remaining >= 0 ? `Sisa ${mask(remaining)}` : `Lebih ${mask(Math.abs(remaining))}`} ({pct}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* === SAVINGS GOALS SECTION === */}
      {section === 'savings' && (
        <div className="space-y-2.5">
          {savingsGoals.length === 0 ? (
            <div className="rounded-xl border px-4 py-8 text-center" style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}>
              <PiggyBank size={22} className="mx-auto mb-2" style={{ color: 'var(--v-ink-muted)' }} />
              <p className="text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                Belum ada target tabungan
              </p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
                Buat target seperti Dana Darurat, Laptop Baru, atau Liburan.
              </p>
            </div>
          ) : (
            savingsGoals.map((goal) => {
              const pct = goal.targetAmount > 0 ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100)) : 0;
              return (
                <div
                  key={goal.id}
                  className="rounded-xl border p-3.5"
                  style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[14px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                          {goal.name}
                        </span>
                        {goal.status === 'completed' && <CheckCircle2 size={14} style={{ color: 'var(--v-income)' }} />}
                      </div>
                      {goal.targetDate && (
                        <div className="font-mono-num text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                          Target: {goal.targetDate}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setContribModal(goal);
                          setContribAmount(0);
                          setContribWalletId(wallets[0]?.id ?? '');
                        }}
                        className="rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                        style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                      >
                        + Setor
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'goal',
                            id: goal.id,
                            title: `Target "${goal.name}"`,
                            description: `Target tabungan sebesar ${formatIdr(goal.targetAmount)} (terkumpul ${formatIdr(goal.currentAmount)}) akan dihapus.`,
                          })
                        }
                        aria-label="Hapus target"
                        className="p-1"
                        style={{ color: 'var(--v-ink-muted)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--v-surface-2)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: 'var(--v-accent)' }} />
                  </div>
                  <div className="font-mono-num mt-1.5 flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      {mask(goal.currentAmount)}
                    </span>
                    <span style={{ color: 'var(--v-ink-muted)' }}>
                      dari {mask(goal.targetAmount)} ({pct}%)
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* === DEBTS & RECEIVABLES SECTION === */}
      {section === 'debts' && (
        <div className="space-y-2.5">
          {debts.length === 0 ? (
            <div className="rounded-xl border px-4 py-8 text-center" style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}>
              <HandCoins size={22} className="mx-auto mb-2" style={{ color: 'var(--v-ink-muted)' }} />
              <p className="text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                Belum ada catatan utang atau piutang
              </p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
                Pantau pinjaman dan tagihan ke teman/rekan lengkap dengan cicilannya.
              </p>
            </div>
          ) : (
            debts.map((debt) => {
              const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
              const pct = debt.totalAmount > 0 ? Math.min(100, Math.round((debt.paidAmount / debt.totalAmount) * 100)) : 0;
              return (
                <div
                  key={debt.id}
                  className="rounded-xl border p-3.5"
                  style={{ backgroundColor: 'var(--v-surface-1)', borderColor: 'var(--v-hairline)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                          style={{
                            backgroundColor: debt.type === 'payable' ? 'var(--v-expense-soft)' : 'var(--v-income-soft)',
                            color: debt.type === 'payable' ? 'var(--v-expense)' : 'var(--v-income)',
                          }}
                        >
                          {debt.type === 'payable' ? 'Utang' : 'Piutang'}
                        </span>
                        <span className="text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                          {debt.personName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                        {debt.dueDate ? `Jatuh tempo: ${debt.dueDate}` : 'Tanpa tenggat'} {debt.note ? `· ${debt.note}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {debt.status !== 'settled' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayDebtModal(debt);
                            setPayAmount(remaining);
                            setPayWalletId(wallets[0]?.id ?? '');
                          }}
                          className="rounded-lg px-2.5 py-1 text-[11.5px] font-semibold"
                          style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                        >
                          Catat Bayar
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--v-income)' }}>
                          <CheckCircle2 size={13} />
                          Lunas
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'debt',
                            id: debt.id,
                            title: `${debt.type === 'payable' ? 'Utang' : 'Piutang'} · ${debt.personName}`,
                            description: `Catatan sebesar ${formatIdr(debt.totalAmount)} akan dihapus dari daftar utang/piutang.`,
                          })
                        }
                        aria-label="Hapus catatan"
                        className="p-1"
                        style={{ color: 'var(--v-ink-muted)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--v-surface-2)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: 'var(--v-accent)' }} />
                  </div>
                  <div className="font-mono-num mt-1.5 flex items-center justify-between text-[11.5px]">
                    <span style={{ color: 'var(--v-ink-secondary)' }}>
                      Terbayar {mask(debt.paidAmount)} / {mask(debt.totalAmount)}
                    </span>
                    <span className="font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      Sisa {mask(remaining)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* === MODALS === */}
      <BottomSheet
        open={walletModal.open}
        onClose={() => setWalletModal({ open: false, editing: null })}
        title={walletModal.editing ? 'Edit Dompet' : 'Tambah Dompet Baru'}
      >
        <form onSubmit={handleSaveWallet} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Nama Dompet / Rekening
            </label>
            <input
              type="text"
              required
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="Mis. BCA, GoPay, OVO, Dana Darurat"
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Tipe
            </label>
            <select
              value={wType}
              onChange={(e) => setWType(e.target.value as Wallet['type'])}
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            >
              <option value="cash">Tunai</option>
              <option value="bank">Rekening Bank</option>
              <option value="ewallet">E-Wallet</option>
              <option value="savings">Tabungan / Investasi</option>
              <option value="credit">Kartu Kredit</option>
            </select>
          </div>
          <AmountInput
            label={walletModal.editing ? 'Saldo Saat Ini (Rp)' : 'Saldo Awal (Rp)'}
            value={wBalance}
            onChange={(val) => {
              setWBalance(val);
              setWBalanceTouched(true);
            }}
            quickChips={[100000, 500000, 1000000]}
          />
          {walletModal.editing && (
            <div
              className="space-y-2 rounded-xl border px-3 py-2.5 text-[11.5px]"
              style={{
                backgroundColor: 'var(--v-surface-2)',
                borderColor: 'var(--v-hairline)',
              }}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--v-ink-secondary)' }}>Saldo tercatat</span>
                <span className="font-mono-num font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                  {formatIdr(editingCurrentBalance)}
                </span>
              </div>
              {walletBalanceDiff !== 0 ? (
                <>
                  <div
                    className="flex items-center justify-between border-t pt-2"
                    style={{ borderColor: 'var(--v-hairline)' }}
                  >
                    <span style={{ color: 'var(--v-ink-secondary)' }}>
                      Transaksi selisih ({walletBalanceDiff > 0 ? 'Pemasukan' : 'Pengeluaran'})
                    </span>
                    <span
                      className="font-mono-num font-bold"
                      style={{
                        color: walletBalanceDiff > 0 ? 'var(--v-income)' : 'var(--v-expense)',
                      }}
                    >
                      {formatIdr(walletBalanceDiff, { signed: true })}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug" style={{ color: 'var(--v-ink-muted)' }}>
                    Selisih otomatis dicatat sebagai transaksi penyesuaian tanpa mengubah saldo awal.
                  </p>
                </>
              ) : (
                <p className="text-[11px] leading-snug" style={{ color: 'var(--v-ink-muted)' }}>
                  Ubah nominal di atas jika saldo aktual berbeda untuk membuat transaksi selisih otomatis.
                </p>
              )}
            </div>
          )}
          {walletModal.editing && walletBalanceDiff !== 0 && (
            <div>
              <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
                Catatan Penyesuaian (Opsional)
              </label>
              <input
                type="text"
                value={wAdjustNote}
                onChange={(e) => setWAdjustNote(e.target.value)}
                placeholder="Penyesuaian saldo"
                maxLength={240}
                className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--v-surface-2)',
                  borderColor: 'var(--v-hairline-strong)',
                  color: 'var(--v-ink-primary)',
                }}
              />
            </div>
          )}
          <label className="flex items-center justify-between text-[12.5px]" style={{ color: 'var(--v-ink-primary)' }}>
            <span>Hitung ke Total Saldo Bersih</span>
            <input type="checkbox" checked={wInclude} onChange={(e) => setWInclude(e.target.checked)} className="h-4 w-4 accent-[var(--v-accent)]" />
          </label>
          <div className="flex gap-2 pt-1">
            {walletModal.editing && wallets.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    kind: 'wallet',
                    id: walletModal.editing!.id,
                    title: `Dompet "${walletModal.editing!.name}"`,
                    description:
                      'Dompet ini akan dihapus dari daftar perencanaan. Pastikan transaksi terkait sudah sesuai sebelum menghapus.',
                  })
                }
                className="h-11 rounded-xl px-4 text-[12.5px] font-semibold"
                style={{ backgroundColor: 'var(--v-expense-soft)', color: 'var(--v-expense)' }}
              >
                Hapus
              </button>
            )}
            <button
              type="submit"
              className="h-11 flex-1 rounded-xl text-[13.5px] font-semibold"
              style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
            >
              {walletModal.editing && walletBalanceDiff !== 0 ? 'Simpan & Sesuaikan Saldo' : 'Simpan Dompet'}
            </button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet open={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} title={`Atur Anggaran (${formatMonthLabelId(activeMonth)})`}>
        <form onSubmit={handleSaveBudget} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Kategori Pengeluaran
            </label>
            <select
              value={bCatId}
              onChange={(e) => setBCatId(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <AmountInput label="Batas Anggaran Bulanan" value={bLimit} onChange={setBLimit} quickChips={[500000, 1000000, 2000000]} />
          <button type="submit" className="h-11 w-full rounded-xl text-[13.5px] font-semibold" style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}>
            Simpan Anggaran
          </button>
        </form>
      </BottomSheet>

      <BottomSheet open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="Target Tabungan Baru">
        <form onSubmit={handleSaveGoal} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Nama Target
            </label>
            <input
              type="text"
              required
              value={gName}
              onChange={(e) => setGName(e.target.value)}
              placeholder="Mis. Dana Darurat 6 Bulan"
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            />
          </div>
          <AmountInput label="Target Nominal" value={gTarget} onChange={setGTarget} quickChips={[1000000, 5000000, 10000000]} />
          <AmountInput label="Sudah Terkumpul (Opsional)" value={gCurrent} onChange={setGCurrent} quickChips={[]} />
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Tenggat Waktu (Opsional)
            </label>
            <input
              type="date"
              value={gDate}
              onChange={(e) => setGDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            />
          </div>
          <button type="submit" className="h-11 w-full rounded-xl text-[13.5px] font-semibold" style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}>
            Buat Target
          </button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(contribModal)}
        onClose={() => setContribModal(null)}
        title={`Setor ke ${contribModal?.name ?? ''}`}
      >
        <form onSubmit={handleContributeGoal} className="space-y-3.5">
          <AmountInput label="Nominal Setoran" value={contribAmount} onChange={setContribAmount} quickChips={[100000, 250000, 500000]} />
          <label className="flex items-center justify-between text-[12.5px]" style={{ color: 'var(--v-ink-primary)' }}>
            <span>Potong dari saldo dompet (catat transaksi)</span>
            <input type="checkbox" checked={contribRecordTx} onChange={(e) => setContribRecordTx(e.target.checked)} className="h-4 w-4 accent-[var(--v-accent)]" />
          </label>
          {contribRecordTx && (
            <select
              value={contribWalletId}
              onChange={(e) => setContribWalletId(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="h-11 w-full rounded-xl text-[13.5px] font-semibold" style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}>
            Simpan Setoran
          </button>
        </form>
      </BottomSheet>

      <BottomSheet open={debtModalOpen} onClose={() => setDebtModalOpen(false)} title="Catat Utang / Piutang">
        <form onSubmit={handleSaveDebt} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-1 rounded-xl p-1" style={{ backgroundColor: 'var(--v-surface-2)' }}>
            {(
              [
                { id: 'payable', label: 'Saya Berutang' },
                { id: 'receivable', label: 'Orang Berutang' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDType(opt.id)}
                className="rounded-lg py-2 text-[12px] font-semibold"
                style={{
                  backgroundColor: dType === opt.id ? 'var(--v-surface-1)' : 'transparent',
                  color: dType === opt.id ? 'var(--v-accent)' : 'var(--v-ink-muted)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={dPerson}
            onChange={(e) => setDPerson(e.target.value)}
            placeholder="Nama orang / pihak terkait"
            className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
            style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
          />
          <AmountInput label="Nominal Total" value={dAmount} onChange={setDAmount} quickChips={[50000, 100000, 500000]} />
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Dompet Terkait (Opsional)
            </label>
            <select
              value={dWalletId}
              onChange={(e) => setDWalletId(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            >
              <option value="">Tidak perlu catat ke dompet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <input
            type="date"
            value={dDueDate}
            onChange={(e) => setDDueDate(e.target.value)}
            className="font-mono-num w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
            style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
          />
          <input
            type="text"
            value={dNote}
            onChange={(e) => setDNote(e.target.value)}
            placeholder="Catatan singkat (opsional)"
            className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
            style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
          />
          <button type="submit" className="h-11 w-full rounded-xl text-[13.5px] font-semibold" style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}>
            Simpan Catatan
          </button>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(payDebtModal)}
        onClose={() => setPayDebtModal(null)}
        title={`Catat Pembayaran · ${payDebtModal?.personName ?? ''}`}
      >
        <form onSubmit={handlePayDebt} className="space-y-3.5">
          <AmountInput label="Nominal Pembayaran" value={payAmount} onChange={setPayAmount} quickChips={[]} />
          <div>
            <label className="mb-1 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Dompet Terkait (Opsional)
            </label>
            <select
              value={payWalletId}
              onChange={(e) => setPayWalletId(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
            >
              <option value="">Tidak perlu catat ke dompet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
            placeholder="Catatan cicilan (opsional)"
            className="w-full rounded-xl border px-3 py-2.5 text-[13px] outline-none"
            style={{ backgroundColor: 'var(--v-surface-2)', borderColor: 'var(--v-hairline-strong)', color: 'var(--v-ink-primary)' }}
          />
          <button type="submit" className="h-11 w-full rounded-xl text-[13.5px] font-semibold" style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}>
            Simpan Pembayaran
          </button>
        </form>
      </BottomSheet>

      {/* Delete Confirmation Approval Sheet */}
      <BottomSheet
        open={Boolean(pendingDelete)}
        onClose={() => {
          if (!deleting) setPendingDelete(null);
        }}
        title="Konfirmasi Hapus"
        subtitle="Pastikan data yang dipilih memang ingin dihapus"
      >
        {pendingDelete && (
          <div className="space-y-4">
            <div
              className="flex items-start gap-3 rounded-2xl border p-3.5"
              style={{
                backgroundColor: 'var(--v-expense-soft)',
                borderColor: 'var(--v-expense)',
              }}
            >
              <AlertTriangle size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--v-expense)' }} />
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold" style={{ color: 'var(--v-ink-primary)' }}>
                  Hapus {pendingDelete.title}?
                </div>
                <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--v-ink-secondary)' }}>
                  {pendingDelete.description}
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="h-11 flex-1 rounded-xl border text-[13px] font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline-strong)',
                  color: 'var(--v-ink-primary)',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-11 flex-1 rounded-xl text-[13px] font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--v-expense)',
                  color: '#FFFFFF',
                }}
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
