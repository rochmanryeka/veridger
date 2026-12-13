import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatIdr,
  formatMonthLabelId,
  formatShortMonthId,
  getMonthKey,
  shiftMonthKey,
} from '@veridger/shared';
import { db } from '../../db/database';
import { useApp } from '../../store/AppContext';
import {
  CashflowBarChart,
  DailyExpenseSparkline,
  type DailyTrendPoint,
  type MonthlyCashflowPoint,
} from '../../components/Charts';
import { DomainIcon } from '../../components/DomainIcon';

export function ReportsScreen() {
  const { activeMonth, setActiveMonth, hideBalances } = useApp();

  const transactions = useLiveQuery(() => db.transactions.filter((t) => !t.deletedAt).toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const monthSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    const byCat = new Map<string, number>();

    for (const tx of transactions) {
      if (getMonthKey(tx.occurredAt) !== activeMonth) continue;
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') {
        expense += tx.amount;
        const key = tx.categoryId ?? 'cat-exp-other';
        byCat.set(key, (byCat.get(key) ?? 0) + tx.amount);
      }
    }

    const breakdown = Array.from(byCat.entries())
      .map(([catId, amount]) => ({
        catId,
        category: categoryMap.get(catId),
        amount,
        pct: expense > 0 ? Math.round((amount / expense) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : 0;
    return { income, expense, net: income - expense, savingsRate, breakdown };
  }, [transactions, activeMonth, categoryMap]);

  const sixMonthData = useMemo<MonthlyCashflowPoint[]>(() => {
    const keys: string[] = [];
    for (let i = 5; i >= 0; i--) {
      keys.push(shiftMonthKey(activeMonth, -i));
    }
    const map = new Map(
      keys.map((k) => [k, { monthKey: k, label: formatShortMonthId(k), income: 0, expense: 0 }]),
    );
    for (const tx of transactions) {
      const mk = getMonthKey(tx.occurredAt);
      const slot = map.get(mk);
      if (!slot) continue;
      if (tx.type === 'income') slot.income += tx.amount;
      else if (tx.type === 'expense') slot.expense += tx.amount;
    }
    return keys.map((k) => map.get(k)!);
  }, [transactions, activeMonth]);

  const dailyTrend = useMemo<DailyTrendPoint[]>(() => {
    const [year, month] = activeMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const totals = new Array<number>(daysInMonth).fill(0);

    for (const tx of transactions) {
      if (tx.type !== 'expense' || getMonthKey(tx.occurredAt) !== activeMonth) continue;
      const dayIdx = new Date(tx.occurredAt).getDate() - 1;
      if (dayIdx >= 0 && dayIdx < daysInMonth) {
        totals[dayIdx] += tx.amount;
      }
    }
    return totals.map((expense, i) => ({ day: i + 1, expense }));
  }, [transactions, activeMonth]);

  const mask = (n: number, signed = false) => (hideBalances ? 'Rp ••••' : formatIdr(n, { signed }));

  return (
    <div className="space-y-4 px-4 pt-3 pb-6">
      {/* Header & Month Selector */}
      <div className="flex items-center justify-between">
        <h1 className="text-[17px] font-bold tracking-tight" style={{ color: 'var(--v-ink-primary)' }}>
          Laporan Keuangan
        </h1>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveMonth(shiftMonthKey(activeMonth, -1))}
            aria-label="Bulan sebelumnya"
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
              color: 'var(--v-ink-secondary)',
            }}
          >
            <ChevronLeft size={15} />
          </button>
          <span className="min-w-[116px] text-center text-[12.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
            {formatMonthLabelId(activeMonth)}
          </span>
          <button
            type="button"
            onClick={() => setActiveMonth(shiftMonthKey(activeMonth, 1))}
            aria-label="Bulan berikutnya"
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
              color: 'var(--v-ink-secondary)',
            }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* 2x2 Summary KPI Strip */}
      <div
        className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--v-surface-1)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        <div className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
            Pemasukan
          </div>
          <div className="font-mono-num mt-1 truncate text-[15px] font-bold" style={{ color: 'var(--v-income)' }}>
            {mask(monthSummary.income)}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
            Pengeluaran
          </div>
          <div className="font-mono-num mt-1 truncate text-[15px] font-bold" style={{ color: 'var(--v-expense)' }}>
            {mask(monthSummary.expense)}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
            Arus Kas Bersih
          </div>
          <div
            className="font-mono-num mt-1 truncate text-[15px] font-bold"
            style={{ color: monthSummary.net >= 0 ? 'var(--v-income)' : 'var(--v-expense)' }}
          >
            {mask(monthSummary.net, true)}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--v-ink-muted)' }}>
            Rasio Tabungan
          </div>
          <div className="font-mono-num mt-1 text-[15px] font-bold" style={{ color: 'var(--v-ink-primary)' }}>
            {hideBalances ? '••%' : `${monthSummary.savingsRate}%`}
          </div>
        </div>
      </div>

      {/* 6-Month Cashflow Chart */}
      <section
        className="rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--v-surface-1)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        <h2 className="mb-3 text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
          Arus Kas 6 Bulan Terakhir
        </h2>
        <CashflowBarChart data={sixMonthData} hideBalances={hideBalances} />
      </section>

      {/* Daily Expense Trend */}
      <section
        className="rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--v-surface-1)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        <h2 className="mb-2 text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
          Tren Pengeluaran Harian
        </h2>
        <DailyExpenseSparkline data={dailyTrend} hideBalances={hideBalances} />
      </section>

      {/* Spending Breakdown by Category */}
      <section
        className="rounded-xl border p-4"
        style={{
          backgroundColor: 'var(--v-surface-1)',
          borderColor: 'var(--v-hairline)',
        }}
      >
        <h2 className="mb-3 text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
          Komposisi Pengeluaran
        </h2>

        {monthSummary.breakdown.length === 0 ? (
          <p className="py-4 text-center text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
            Belum ada pengeluaran di {formatMonthLabelId(activeMonth)}.
          </p>
        ) : (
          <div className="space-y-3">
            {monthSummary.breakdown.map((row, idx) => (
              <div key={row.catId}>
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                      style={{
                        backgroundColor: idx === 0 ? 'var(--v-accent-soft)' : 'var(--v-surface-2)',
                        color: idx === 0 ? 'var(--v-accent)' : 'var(--v-ink-secondary)',
                      }}
                    >
                      <DomainIcon name={row.category?.icon ?? 'tag'} size={13} />
                    </span>
                    <span className="truncate font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                      {row.category?.name ?? 'Lainnya'}
                    </span>
                  </div>
                  <div className="font-mono-num shrink-0 text-right">
                    <span className="font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      {mask(row.amount)}
                    </span>
                    <span className="ml-1.5 text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                      {row.pct}%
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--v-surface-2)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(3, row.pct)}%`,
                      backgroundColor: idx === 0 ? 'var(--v-accent)' : 'var(--v-ink-secondary)',
                      opacity: idx === 0 ? 1 : 0.45,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
