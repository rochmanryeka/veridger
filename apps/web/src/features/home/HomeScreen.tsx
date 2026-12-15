import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Mic,
  Plus,
  ScanLine,
  SlidersHorizontal,
} from 'lucide-react';
import {
  formatDayHeadingId,
  formatIdr,
  formatMonthLabelId,
  getMonthKey,
  toLocalDateKey,
} from '@veridger/shared';
import { db } from '../../db/database';
import { computeWalletBalances } from '../../db/repository';
import { useApp } from '../../store/AppContext';
import { DomainIcon, walletTypeIconName } from '../../components/DomainIcon';
import { VeridgerMascot } from '../../components/VeridgerMascot';

export function HomeScreen() {
  const {
    session,
    hideBalances,
    activeMonth,
    setActiveTab,
    openCalendarForMonth,
    openEditTransaction,
    openNewTransaction,
    openVoiceSheet,
  } = useApp();

  const wallets = useLiveQuery(() => db.wallets.filter((w) => !w.deletedAt && !w.isArchived).sortBy('sortOrder'), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];
  const transactions = useLiveQuery(() => db.transactions.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const budgets = useLiveQuery(
    () => db.budgets.where('monthKey').equals(activeMonth).filter((b) => !b.deletedAt).toArray(),
    [activeMonth],
  ) ?? [];

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const balanceMap = useMemo(() => computeWalletBalances(wallets, transactions), [wallets, transactions]);

  const totalNetWorth = useMemo(() => {
    let sum = 0;
    for (const w of wallets) {
      if (w.includeInTotal) {
        sum += balanceMap.get(w.id) ?? 0;
      }
    }
    return sum;
  }, [wallets, balanceMap]);

  const monthStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    const spentByCategory = new Map<string, number>();

    for (const tx of transactions) {
      if (getMonthKey(tx.occurredAt) !== activeMonth) continue;
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') {
        expense += tx.amount;
        if (tx.categoryId) {
          spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount);
        }
      }
    }
    const savingsRatio = income > 0 ? Math.max(0, Math.min(100, Math.round(((income - expense) / income) * 100))) : 0;
    return { income, expense, net: income - expense, savingsRatio, spentByCategory };
  }, [transactions, activeMonth]);

  const recentTransactions = useMemo(() => {
    return [...transactions]
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
      .slice(0, 6);
  }, [transactions]);

  const topBudgets = useMemo(() => {
    return budgets
      .map((b) => {
        const spent = monthStats.spentByCategory.get(b.categoryId) ?? 0;
        const pct = b.limitAmount > 0 ? Math.round((spent / b.limitAmount) * 100) : 0;
        return { budget: b, spent, pct, category: categoryMap.get(b.categoryId) };
      })
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3);
  }, [budgets, monthStats.spentByCategory, categoryMap]);

  const firstName = session?.user.name?.trim().split(/\s+/)[0] || 'Teman';

  const mask = (amount: number, signed = false) =>
    hideBalances ? 'Rp ••••••' : formatIdr(amount, { signed });

  return (
    <div className="space-y-5 px-4 pt-2 pb-6">
      {/* Warm Companion Greeting Header */}
      <section className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="font-display truncate text-[21px] leading-tight font-extrabold tracking-tight"
            style={{ color: 'var(--v-ink-primary)' }}
          >
            Halo, {firstName}!
          </h1>
          <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--v-ink-secondary)' }}>
            Siap jaga arus kas tetap rapi hari ini?
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCalendarForMonth(activeMonth)}
          className="v-card inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition-transform active:scale-95"
          style={{ color: 'var(--v-accent)' }}
        >
          <CalendarDays size={13} strokeWidth={2} />
          <span>{formatMonthLabelId(activeMonth)}</span>
        </button>
      </section>

      {/* Hero Emerald Botanical Card with Chibi Mascot */}
      <section
        className="relative overflow-hidden rounded-[24px] p-5 text-white"
        style={{
          background: 'var(--v-hero-gradient)',
          boxShadow: 'var(--v-shadow-hero)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-semibold tracking-[0.06em] text-white/80 uppercase">
              Total Saldo Bersih
            </span>
            <div className="font-mono-num mt-1 truncate text-[28px] leading-tight font-bold tracking-tight text-white">
              {mask(totalNetWorth)}
            </div>

            {/* Subtle Savings Ratio Progress */}
            <div className="mt-3.5 max-w-[205px]">
              <div className="flex items-center justify-between text-[11px] font-medium text-white/85">
                <span>Rasio Tabungan</span>
                <span className="font-mono-num font-bold text-white">
                  {hideBalances ? '••%' : `${monthStats.savingsRatio}%`}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${Math.max(monthStats.savingsRatio, 6)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="-mr-1 -mt-1 shrink-0">
            <VeridgerMascot size={86} mood="cheer" className="animate-mascot-float drop-shadow-sm" />
          </div>
        </div>

        <div className="mt-3.5 border-t border-white/18 pt-2.5 text-[11.5px] italic text-white/85">
          "Langkah kecil mencatat setiap hari membawa ketenangan finansial."
        </div>
      </section>

      {/* Monthly Cashflow Soft Cards */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="v-card rounded-[18px] p-3">
          <div className="flex items-center gap-1 text-[10.5px] font-semibold" style={{ color: 'var(--v-ink-muted)' }}>
            <span
              className="flex h-4 w-4 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--v-income-soft)', color: 'var(--v-income)' }}
            >
              <ArrowDownLeft size={10} strokeWidth={2.4} />
            </span>
            <span>Masuk</span>
          </div>
          <div className="font-mono-num mt-1.5 truncate text-[12.5px] font-bold" style={{ color: 'var(--v-income)' }}>
            {mask(monthStats.income)}
          </div>
        </div>

        <div className="v-card rounded-[18px] p-3">
          <div className="flex items-center gap-1 text-[10.5px] font-semibold" style={{ color: 'var(--v-ink-muted)' }}>
            <span
              className="flex h-4 w-4 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--v-expense-soft)', color: 'var(--v-expense)' }}
            >
              <ArrowUpRight size={10} strokeWidth={2.4} />
            </span>
            <span>Keluar</span>
          </div>
          <div className="font-mono-num mt-1.5 truncate text-[12.5px] font-bold" style={{ color: 'var(--v-expense)' }}>
            {mask(monthStats.expense)}
          </div>
        </div>

        <div className="v-card rounded-[18px] p-3">
          <div className="text-[10.5px] font-semibold" style={{ color: 'var(--v-ink-muted)' }}>
            Selisih
          </div>
          <div
            className="font-mono-num mt-1.5 truncate text-[12.5px] font-bold"
            style={{
              color:
                monthStats.net > 0
                  ? 'var(--v-income)'
                  : monthStats.net < 0
                    ? 'var(--v-expense)'
                    : 'var(--v-ink-primary)',
            }}
          >
            {mask(monthStats.net, true)}
          </div>
        </div>
      </section>

      {/* Direct Voice AI & Receipt Scan Pill Actions */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => openVoiceSheet('voice')}
          className="flex items-center justify-center gap-2 rounded-2xl px-3.5 py-3 text-[12.5px] font-bold text-white transition-transform active:scale-[0.98]"
          style={{
            background: 'var(--v-hero-gradient)',
            boxShadow: 'var(--v-shadow-cta)',
          }}
        >
          <Mic size={15} strokeWidth={2.2} />
          <span>Catat via Suara</span>
        </button>

        <button
          type="button"
          onClick={() => openVoiceSheet('receipt')}
          className="v-card flex items-center justify-center gap-2 rounded-2xl px-3.5 py-3 text-[12.5px] font-bold transition-transform active:scale-[0.98]"
          style={{ color: 'var(--v-ink-primary)' }}
        >
          <ScanLine size={15} strokeWidth={2} style={{ color: 'var(--v-accent)' }} />
          <span>Scan Struk</span>
        </button>
      </section>

      {/* Wallets Horizontal Strip */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h3
            className="font-display text-[14.5px] font-extrabold tracking-tight"
            style={{ color: 'var(--v-ink-primary)' }}
          >
            Dompet & Rekening
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className="inline-flex items-center gap-0.5 text-[12px] font-semibold"
            style={{ color: 'var(--v-accent)' }}
          >
            <span>Kelola</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          {wallets.map((wallet) => {
            const bal = balanceMap.get(wallet.id) ?? 0;
            return (
              <div
                key={wallet.id}
                className="v-card flex w-[166px] shrink-0 flex-col justify-between rounded-[20px] p-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ backgroundColor: 'var(--v-accent-soft)' }}
                  >
                    <DomainIcon name={wallet.icon || walletTypeIconName(wallet.type)} size={23} />
                  </div>
                  <span className="truncate text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                    {wallet.name}
                  </span>
                </div>
                <div
                  className="font-mono-num mt-3.5 truncate text-[14.5px] font-bold"
                  style={{ color: 'var(--v-ink-primary)' }}
                >
                  {mask(bal)}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className="flex w-[108px] shrink-0 flex-col items-center justify-center gap-1 rounded-[20px] border border-dashed p-3 text-[12px] font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--v-surface-2)',
              borderColor: 'var(--v-accent-border)',
              color: 'var(--v-accent)',
            }}
          >
            <Plus size={17} />
            <span>Dompet</span>
          </button>
        </div>
      </section>

      {/* Top Budgets Preview */}
      {topBudgets.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h3
              className="font-display text-[14.5px] font-extrabold tracking-tight"
              style={{ color: 'var(--v-ink-primary)' }}
            >
              Pantauan Anggaran
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className="inline-flex items-center gap-0.5 text-[12px] font-semibold"
              style={{ color: 'var(--v-accent)' }}
            >
              <span>Semua</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="v-card divide-y overflow-hidden rounded-[20px]" style={{ borderColor: 'var(--v-hairline)' }}>
            {topBudgets.map(({ budget, spent, pct, category }) => {
              const barColor =
                pct > 100 ? 'var(--v-expense)' : pct >= 80 ? 'var(--v-warning)' : 'var(--v-accent)';
              return (
                <div key={budget.id} className="px-4 py-3">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      {category?.name ?? 'Kategori'}
                    </span>
                    <span className="font-mono-num text-[11.5px]" style={{ color: 'var(--v-ink-secondary)' }}>
                      {hideBalances ? 'Rp •••' : formatIdr(spent)} /{' '}
                      {hideBalances ? 'Rp •••' : formatIdr(budget.limitAmount)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2.5">
                    <div
                      className="h-2 flex-1 overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--v-surface-2)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                      />
                    </div>
                    <span className="font-mono-num w-9 text-right text-[11px] font-bold" style={{ color: barColor }}>
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Transactions */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h3
            className="font-display text-[14.5px] font-extrabold tracking-tight"
            style={{ color: 'var(--v-ink-primary)' }}
          >
            Transaksi Terbaru
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className="inline-flex items-center gap-0.5 text-[12px] font-semibold"
            style={{ color: 'var(--v-accent)' }}
          >
            <span>Lihat Semua</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="v-card rounded-[22px] px-5 py-7 text-center">
            <div className="mx-auto mb-2 flex justify-center">
              <VeridgerMascot size={68} mood="happy" />
            </div>
            <p className="font-display text-[15px] font-extrabold" style={{ color: 'var(--v-ink-primary)' }}>
              Belum ada transaksi tercatat
            </p>
            <p className="mt-1 text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
              Tekan tombol + di bawah atau gunakan Mode Suara untuk mencatat pengeluaran harian Anda.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => openVoiceSheet('voice')}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12px] font-bold text-white"
                style={{ background: 'var(--v-hero-gradient)' }}
              >
                <Mic size={14} />
                <span>Coba Catat Suara</span>
              </button>
              <button
                type="button"
                onClick={() => openNewTransaction()}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[12px] font-semibold"
                style={{
                  backgroundColor: 'var(--v-surface-2)',
                  borderColor: 'var(--v-hairline)',
                  color: 'var(--v-ink-primary)',
                }}
              >
                <Plus size={14} />
                <span>Manual</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {recentTransactions.map((tx) => {
              const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const wallet = walletMap.get(tx.walletId);
              const toWallet = tx.toWalletId ? walletMap.get(tx.toWalletId) : undefined;
              const dayLabel = formatDayHeadingId(toLocalDateKey(tx.occurredAt));

              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => openEditTransaction(tx)}
                  className="v-card flex w-full items-center justify-between gap-3 rounded-[18px] px-3.5 py-3 text-left transition-transform active:scale-[0.99]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
                      style={{
                        backgroundColor:
                          tx.type === 'income'
                            ? 'var(--v-income-soft)'
                            : tx.type === 'expense'
                              ? 'var(--v-accent-soft)'
                              : 'var(--v-surface-2)',
                        color:
                          tx.type === 'income'
                            ? 'var(--v-income)'
                            : tx.type === 'transfer'
                              ? 'var(--v-ink-secondary)'
                              : 'var(--v-accent)',
                      }}
                    >
                      {tx.type === 'transfer' ? (
                        <DomainIcon name="transfer" size={26} />
                      ) : tx.source === 'debt' ? (
                        <DomainIcon name="hand-coins" size={26} />
                      ) : (
                        <DomainIcon name={cat?.icon ?? 'tag'} size={26} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                          {tx.note || cat?.name || (tx.type === 'transfer' ? 'Transfer Antar-Dompet' : 'Transaksi')}
                        </span>
                        {tx.source === 'voice' && (
                          <Mic size={11} style={{ color: 'var(--v-accent)' }} aria-label="Dicatat via suara" />
                        )}
                        {tx.source === 'receipt' && (
                          <ScanLine size={11} style={{ color: 'var(--v-accent)' }} aria-label="Dicatat via scan struk" />
                        )}
                        {tx.source === 'adjustment' && (
                          <SlidersHorizontal
                            size={11}
                            style={{ color: 'var(--v-ink-muted)' }}
                            aria-label="Penyesuaian saldo"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                        {tx.type === 'transfer'
                          ? `${wallet?.name ?? 'Dompet'} → ${toWallet?.name ?? 'Tujuan'}`
                          : `${cat?.name ?? 'Tanpa kategori'} · ${wallet?.name ?? 'Dompet'}`}{' '}
                        · {dayLabel.split('·')[0].trim()}
                      </div>
                    </div>
                  </div>

                  <div
                    className="font-mono-num shrink-0 text-[13px] font-bold"
                    style={{
                      color:
                        tx.type === 'income'
                          ? 'var(--v-income)'
                          : tx.type === 'expense'
                            ? 'var(--v-expense)'
                            : 'var(--v-ink-secondary)',
                    }}
                  >
                    {hideBalances
                      ? 'Rp •••'
                      : `${tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}${formatIdr(tx.amount)}`}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
