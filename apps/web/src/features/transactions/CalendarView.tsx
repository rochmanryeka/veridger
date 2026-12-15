import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Flame,
  Mic,
  Plus,
  ScanLine,
} from 'lucide-react';
import {
  formatDayHeadingId,
  formatIdr,
  formatMonthLabelId,
  formatSignedCompactIdr,
  formatTimeId,
  getMonthGridDays,
  getMonthKey,
  shiftMonthKey,
  toLocalDateKey,
  type Category,
  type Transaction,
  type Wallet,
} from '@veridger/shared';
import { useApp } from '../../store/AppContext';
import { DomainIcon } from '../../components/DomainIcon';

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

interface CalendarViewProps {
  monthKey: string;
  onChangeMonth: (next: string) => void;
  transactions: Transaction[];
  wallets: Wallet[];
  categories: Category[];
}

export function CalendarView({
  monthKey,
  onChangeMonth,
  transactions,
  wallets,
  categories,
}: CalendarViewProps) {
  const { hideBalances, openNewTransaction, openEditTransaction } = useApp();
  const todayKey = toLocalDateKey(new Date());

  const [selectedDateKey, setSelectedDateKey] = useState<string>(() =>
    monthKey === getMonthKey(new Date()) ? todayKey : `${monthKey}-01`,
  );

  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const cells = useMemo(() => getMonthGridDays(monthKey, new Date()), [monthKey]);

  const { dailyMap, monthIncome, monthExpense, activeDaysCount } = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; items: Transaction[] }>();
    const activeMonthDays = new Set<string>();
    let inc = 0;
    let exp = 0;

    for (const tx of transactions) {
      const key = toLocalDateKey(tx.occurredAt);
      const entry = map.get(key) ?? { income: 0, expense: 0, items: [] };
      entry.items.push(tx);
      if (tx.type === 'income') entry.income += tx.amount;
      else if (tx.type === 'expense') entry.expense += tx.amount;
      map.set(key, entry);

      if (getMonthKey(tx.occurredAt) === monthKey) {
        activeMonthDays.add(key);
        if (tx.type === 'income') inc += tx.amount;
        else if (tx.type === 'expense') exp += tx.amount;
      }
    }

    for (const entry of map.values()) {
      entry.items.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
    }

    return { dailyMap: map, monthIncome: inc, monthExpense: exp, activeDaysCount: activeMonthDays.size };
  }, [transactions, monthKey]);

  const activeDateKey = selectedDateKey.startsWith(monthKey)
    ? selectedDateKey
    : monthKey === getMonthKey(new Date())
      ? todayKey
      : `${monthKey}-01`;

  const selectedDayData = dailyMap.get(activeDateKey) ?? { income: 0, expense: 0, items: [] };
  const monthNet = monthIncome - monthExpense;

  const maskFull = (amount: number, signed = false) =>
    hideBalances ? 'Rp ••••' : formatIdr(amount, { signed });

  return (
    <div className="space-y-3.5">
      {/* Month Navigator */}
      <div className="flex items-center justify-between px-4 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
            aria-label="Bulan sebelumnya"
            className="v-card flex h-8 w-8 items-center justify-center rounded-full"
            style={{ color: 'var(--v-ink-secondary)' }}
          >
            <ChevronLeft size={16} />
          </button>
          <span
            className="font-display min-w-[138px] text-center text-[15px] font-extrabold"
            style={{ color: 'var(--v-ink-primary)' }}
          >
            {formatMonthLabelId(monthKey)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
            aria-label="Bulan berikutnya"
            className="v-card flex h-8 w-8 items-center justify-center rounded-full"
            style={{ color: 'var(--v-ink-secondary)' }}
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onChangeMonth(getMonthKey(new Date()));
            setSelectedDateKey(todayKey);
          }}
          className="rounded-full px-3 py-1 text-[11.5px] font-bold"
          style={{
            backgroundColor: 'var(--v-accent-soft)',
            color: 'var(--v-accent)',
          }}
        >
          Hari Ini
        </button>
      </div>

      {/* Monthly Summary Strip above Calendar */}
      <div className="grid grid-cols-3 gap-2 px-4">
        <div className="v-card rounded-[16px] px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--v-ink-muted)' }}>
            Masuk
          </div>
          <div className="font-mono-num mt-0.5 truncate text-[12px] font-bold" style={{ color: 'var(--v-income)' }}>
            {maskFull(monthIncome)}
          </div>
        </div>
        <div className="v-card rounded-[16px] px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--v-ink-muted)' }}>
            Keluar
          </div>
          <div className="font-mono-num mt-0.5 truncate text-[12px] font-bold" style={{ color: 'var(--v-expense)' }}>
            {maskFull(monthExpense)}
          </div>
        </div>
        <div className="v-card rounded-[16px] px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--v-ink-muted)' }}>
            Selisih
          </div>
          <div
            className="font-mono-num mt-0.5 truncate text-[12px] font-bold"
            style={{
              color:
                monthNet > 0 ? 'var(--v-income)' : monthNet < 0 ? 'var(--v-expense)' : 'var(--v-ink-primary)',
            }}
          >
            {maskFull(monthNet, true)}
          </div>
        </div>
      </div>

      {/* 7-Column Calendar Grid with Inline Daily Income & Expense Summaries */}
      <div className="px-3">
        <div className="v-card overflow-hidden rounded-[22px]">
          {/* Weekday Headers */}
          <div
            className="grid grid-cols-7 border-b py-2 text-center text-[10.5px] font-bold uppercase tracking-wide"
            style={{
              backgroundColor: 'var(--v-surface-2)',
              borderColor: 'var(--v-hairline)',
              color: 'var(--v-ink-muted)',
            }}
          >
            {WEEKDAYS_ID.map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>

          {/* Date Cells */}
          <div className="grid grid-cols-7 gap-px" style={{ backgroundColor: 'var(--v-hairline)' }}>
            {cells.map((cell) => {
              const summary = dailyMap.get(cell.dateKey);
              const isSelected = cell.dateKey === activeDateKey;
              const incText =
                summary && summary.income > 0
                  ? hideBalances
                    ? '+••'
                    : formatSignedCompactIdr(summary.income, 'income')
                  : '';
              const expText =
                summary && summary.expense > 0
                  ? hideBalances
                    ? '-••'
                    : formatSignedCompactIdr(summary.expense, 'expense')
                  : '';

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDateKey(cell.dateKey);
                    if (!cell.inCurrentMonth) {
                      onChangeMonth(cell.dateKey.slice(0, 7));
                    }
                  }}
                  className="relative flex min-h-[58px] flex-col justify-between p-1 text-left transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--v-accent-soft)' : 'var(--v-surface-1)',
                    opacity: cell.inCurrentMonth ? 1 : 0.4,
                    boxShadow: isSelected ? 'inset 0 0 0 1.5px var(--v-accent)' : undefined,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono-num inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold leading-none"
                      style={{
                        backgroundColor: cell.isToday ? 'var(--v-accent)' : 'transparent',
                        color: cell.isToday
                          ? 'var(--v-accent-ink)'
                          : isSelected
                            ? 'var(--v-accent)'
                            : 'var(--v-ink-primary)',
                      }}
                    >
                      {cell.dayNumber}
                    </span>
                  </div>

                  {/* Inline Income & Expense Summaries */}
                  <div className="mt-0.5 flex flex-col gap-[1px] overflow-hidden leading-[1.12]">
                    {incText && (
                      <span
                        className="font-mono-num block truncate text-[9px] font-semibold"
                        style={{ color: 'var(--v-income)' }}
                      >
                        {incText}
                      </span>
                    )}
                    {expText && (
                      <span
                        className="font-mono-num block truncate text-[9px] font-semibold"
                        style={{ color: 'var(--v-expense)' }}
                      >
                        {expText}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Day Drilldown Panel */}
      <div className="px-4">
        <div className="v-card overflow-hidden rounded-[22px]">
          <div
            className="flex items-center justify-between gap-2 border-b px-4 py-3"
            style={{ borderColor: 'var(--v-hairline)' }}
          >
            <div className="min-w-0">
              <div
                className="font-display truncate text-[14px] font-extrabold"
                style={{ color: 'var(--v-ink-primary)' }}
              >
                {formatDayHeadingId(activeDateKey)}
              </div>
              <div className="font-mono-num mt-0.5 flex items-center gap-2.5 text-[11px] font-semibold">
                <span style={{ color: 'var(--v-income)' }}>+{maskFull(selectedDayData.income)}</span>
                <span style={{ color: 'var(--v-expense)' }}>-{maskFull(selectedDayData.expense)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openNewTransaction({ presetDateKey: activeDateKey })}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-bold text-white"
              style={{
                background: 'var(--v-hero-gradient)',
              }}
            >
              <Plus size={13} strokeWidth={2.4} />
              <span>Catat</span>
            </button>
          </div>

          {selectedDayData.items.length === 0 ? (
            <div className="px-4 py-5 text-center text-[12px]" style={{ color: 'var(--v-ink-muted)' }}>
              Tidak ada transaksi pada tanggal ini.
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--v-hairline)' }}>
              {selectedDayData.items.map((tx) => {
                const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                const wallet = walletMap.get(tx.walletId);
                const toWallet = tx.toWalletId ? walletMap.get(tx.toWalletId) : undefined;

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => openEditTransaction(tx)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:opacity-80"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px]"
                        style={{
                          backgroundColor: tx.type === 'income' ? 'var(--v-income-soft)' : 'var(--v-accent-soft)',
                          color: tx.type === 'income' ? 'var(--v-income)' : 'var(--v-accent)',
                        }}
                      >
                        {tx.type === 'transfer' ? (
                          <DomainIcon name="transfer" size={24} />
                        ) : tx.source === 'debt' ? (
                          <DomainIcon name="hand-coins" size={24} />
                        ) : (
                          <DomainIcon name={cat?.icon ?? 'tag'} size={24} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                            {tx.note || cat?.name || 'Transfer'}
                          </span>
                          {tx.source === 'voice' && <Mic size={10.5} style={{ color: 'var(--v-accent)' }} />}
                          {tx.source === 'receipt' && (
                            <ScanLine size={10.5} style={{ color: 'var(--v-accent)' }} aria-label="Dicatat via scan struk" />
                          )}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                          {tx.type === 'transfer'
                            ? `${wallet?.name ?? ''} → ${toWallet?.name ?? ''}`
                            : `${cat?.name ?? ''} · ${wallet?.name ?? ''}`}{' '}
                          · {formatTimeId(tx.occurredAt)}
                        </div>
                      </div>
                    </div>

                    <span
                      className="font-mono-num shrink-0 text-[12.5px] font-bold"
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
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Companion Recording Streak Banner (inspired by Study Streak card) */}
      <div className="px-4 pb-2">
        <div
          className="flex items-center justify-between rounded-[22px] px-4 py-3.5 text-white"
          style={{
            background: 'var(--v-streak-gradient)',
            boxShadow: 'var(--v-shadow-hero)',
          }}
        >
          <div>
            <div className="text-[11px] font-semibold text-white/80">Konsistensi Mencatat</div>
            <div className="font-display mt-0.5 text-[20px] font-extrabold leading-tight">
              {activeDaysCount} Hari Aktif
            </div>
            <div className="mt-0.5 text-[11px] text-white/80">
              di {formatMonthLabelId(monthKey)}
            </div>
          </div>
          <div
            className="flex h-11 w-11 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}
          >
            <Flame size={22} strokeWidth={2} className="text-white" />
          </div>
        </div>
      </div>
    </div>
  );
}
