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

export function HomeScreen() {
  const {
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
    return { income, expense, net: income - expense, spentByCategory };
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

  const mask = (amount: number, signed = false) =>
    hideBalances ? 'Rp ••••••' : formatIdr(amount, { signed });

  return (
    <div className="divide-y" style={{ borderColor: 'var(--v-hairline)' }}>
      {/* Hero Net Worth & Monthly Summary */}
      <section className="px-4 pt-5 pb-4" style={{ backgroundColor: 'var(--v-surface-1)' }}>
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-medium uppercase tracking-[0.06em]" style={{ color: 'var(--v-ink-muted)' }}>
            Total Saldo Bersih
          </span>
          <button
            type="button"
            onClick={() => openCalendarForMonth(activeMonth)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium transition-colors"
            style={{ backgroundColor: 'var(--v-surface-2)', color: 'var(--v-ink-secondary)' }}
          >
            <CalendarDays size={12} strokeWidth={1.75} />
            <span>{formatMonthLabelId(activeMonth)}</span>
          </button>
        </div>

        <div className="font-mono-num mt-1.5 text-[30px] font-bold leading-tight tracking-tight" style={{ color: 'var(--v-ink-primary)' }}>
          {mask(totalNetWorth)}
        </div>

        {/* Monthly Cashflow Hairline Grid */}
        <div
          className="mt-4 grid grid-cols-3 divide-x rounded-xl border py-2.5"
          style={{
            backgroundColor: 'var(--v-bg)',
            borderColor: 'var(--v-hairline)',
          }}
        >
          <div className="px-3">
            <div className="flex items-center gap-1 text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              <ArrowDownLeft size={11} style={{ color: 'var(--v-income)' }} />
              <span>Masuk</span>
            </div>
            <div className="font-mono-num mt-0.5 truncate text-[12.5px] font-semibold" style={{ color: 'var(--v-income)' }}>
              {mask(monthStats.income)}
            </div>
          </div>

          <div className="px-3">
            <div className="flex items-center gap-1 text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              <ArrowUpRight size={11} style={{ color: 'var(--v-expense)' }} />
              <span>Keluar</span>
            </div>
            <div className="font-mono-num mt-0.5 truncate text-[12.5px] font-semibold" style={{ color: 'var(--v-expense)' }}>
              {mask(monthStats.expense)}
            </div>
          </div>

          <div className="px-3">
            <div className="text-[10.5px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
              Selisih
            </div>
            <div
              className="font-mono-num mt-0.5 truncate text-[12.5px] font-semibold"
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
        </div>

        {/* Direct Voice AI & Calendar Action Row */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={openVoiceSheet}
            className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition-colors active:scale-[0.99]"
            style={{
              backgroundColor: 'var(--v-accent)',
              borderColor: 'var(--v-accent)',
              color: 'var(--v-accent-ink)',
            }}
          >
            <Mic size={15} strokeWidth={2} />
            <span>Catat via Suara</span>
          </button>

          <button
            type="button"
            onClick={() => openCalendarForMonth(activeMonth)}
            className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] font-semibold transition-colors active:scale-[0.99]"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline-strong)',
              color: 'var(--v-ink-primary)',
            }}
          >
            <CalendarDays size={15} strokeWidth={1.8} style={{ color: 'var(--v-accent)' }} />
            <span>Lihat Kalender</span>
          </button>
        </div>
      </section>

      {/* Wallets Horizontal Strip */}
      <section className="px-4 py-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Dompet & Rekening
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className="inline-flex items-center gap-0.5 text-[12px] font-medium"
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
                className="flex w-[166px] shrink-0 flex-col justify-between rounded-xl border p-3"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline)',
                }}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-lg"
                    style={{ backgroundColor: 'var(--v-accent-soft)', color: 'var(--v-accent)' }}
                  >
                    <DomainIcon name={wallet.icon || walletTypeIconName(wallet.type)} size={14} />
                  </div>
                  <span className="truncate text-[12.5px] font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                    {wallet.name}
                  </span>
                </div>
                <div className="font-mono-num mt-3 truncate text-[14px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                  {mask(bal)}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveTab('plans')}
            className="flex w-[108px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-3 text-[11.5px] font-medium"
            style={{
              borderColor: 'var(--v-hairline-strong)',
              color: 'var(--v-ink-muted)',
            }}
          >
            <Plus size={16} />
            <span>Dompet</span>
          </button>
        </div>
      </section>

      {/* Top Budgets Preview (only shown when budgets exist) */}
      {topBudgets.length > 0 && (
        <section className="px-4 py-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
              Pantauan Anggaran
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className="inline-flex items-center gap-0.5 text-[12px] font-medium"
              style={{ color: 'var(--v-accent)' }}
            >
              <span>Semua</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div
            className="divide-y rounded-xl border"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
            }}
          >
            {topBudgets.map(({ budget, spent, pct, category }) => {
              const barColor =
                pct > 100 ? 'var(--v-expense)' : pct >= 80 ? 'var(--v-warning)' : 'var(--v-accent)';
              return (
                <div key={budget.id} className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                      {category?.name ?? 'Kategori'}
                    </span>
                    <span className="font-mono-num text-[11.5px]" style={{ color: 'var(--v-ink-secondary)' }}>
                      {hideBalances ? 'Rp •••' : formatIdr(spent)} / {hideBalances ? 'Rp •••' : formatIdr(budget.limitAmount)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--v-surface-2)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                      />
                    </div>
                    <span className="font-mono-num w-9 text-right text-[11px] font-semibold" style={{ color: barColor }}>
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
      <section className="px-4 py-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.05em]" style={{ color: 'var(--v-ink-secondary)' }}>
            Transaksi Terbaru
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className="inline-flex items-center gap-0.5 text-[12px] font-medium"
            style={{ color: 'var(--v-accent)' }}
          >
            <span>Lihat Semua</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div
            className="rounded-xl border px-4 py-7 text-center"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
            }}
          >
            <p className="text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
              Belum ada transaksi tercatat
            </p>
            <p className="mt-1 text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
              Tekan tombol + di bawah atau gunakan Mode Suara untuk mencatat pengeluaran harian Anda.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={openVoiceSheet}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12px] font-semibold"
                style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
              >
                <Mic size={14} />
                <span>Coba Catat Suara</span>
              </button>
              <button
                type="button"
                onClick={() => openNewTransaction()}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[12px] font-semibold"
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
          <div
            className="divide-y overflow-hidden rounded-xl border"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
            }}
          >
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
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors active:opacity-80"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: 'var(--v-surface-2)',
                        color:
                          tx.type === 'income'
                            ? 'var(--v-income)'
                            : tx.type === 'transfer'
                              ? 'var(--v-ink-secondary)'
                              : 'var(--v-ink-primary)',
                      }}
                    >
                      {tx.type === 'transfer' ? (
                        <ArrowLeftRight size={16} strokeWidth={1.7} />
                      ) : (
                        <DomainIcon name={cat?.icon ?? 'tag'} size={16} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                          {tx.note || cat?.name || (tx.type === 'transfer' ? 'Transfer Antar-Dompet' : 'Transaksi')}
                        </span>
                        {tx.source === 'voice' && (
                          <Mic size={11} style={{ color: 'var(--v-accent)' }} aria-label="Dicatat via suara" />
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
                    className="font-mono-num shrink-0 text-[13px] font-semibold"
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
