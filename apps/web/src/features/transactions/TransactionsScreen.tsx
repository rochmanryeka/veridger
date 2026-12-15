import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  List,
  Mic,
  ScanLine,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  formatDayHeadingId,
  formatIdr,
  formatMonthLabelId,
  formatTimeId,
  getMonthKey,
  shiftMonthKey,
  toLocalDateKey,
  type Transaction,
} from '@veridger/shared';
import { db } from '../../db/database';
import { useApp } from '../../store/AppContext';
import { DomainIcon } from '../../components/DomainIcon';
import { CalendarView } from './CalendarView';

export function TransactionsScreen() {
  const {
    activeMonth,
    setActiveMonth,
    txViewMode,
    setTxViewMode,
    hideBalances,
    openEditTransaction,
  } = useApp();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | Transaction['type']>('all');
  const [walletFilter, setWalletFilter] = useState<string>('all');

  const wallets = useLiveQuery(() => db.wallets.filter((w) => !w.deletedAt).sortBy('sortOrder'), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];
  const transactions = useLiveQuery(() => db.transactions.filter((t) => !t.deletedAt).toArray(), []) ?? [];

  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (getMonthKey(tx.occurredAt) !== activeMonth) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (walletFilter !== 'all' && tx.walletId !== walletFilter && tx.toWalletId !== walletFilter) return false;
        if (q) {
          const catName = tx.categoryId ? (categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? '') : '';
          const wName = walletMap.get(tx.walletId)?.name.toLowerCase() ?? '';
          const haystack = `${tx.note.toLowerCase()} ${catName} ${wName} ${tx.amount}`;
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  }, [transactions, activeMonth, typeFilter, walletFilter, search, categoryMap, walletMap]);

  const groupedByDay = useMemo(() => {
    const groups = new Map<string, { dateKey: string; income: number; expense: number; items: Transaction[] }>();
    for (const tx of filteredList) {
      const dateKey = toLocalDateKey(tx.occurredAt);
      const entry = groups.get(dateKey) ?? { dateKey, income: 0, expense: 0, items: [] };
      entry.items.push(tx);
      if (tx.type === 'income') entry.income += tx.amount;
      else if (tx.type === 'expense') entry.expense += tx.amount;
      groups.set(dateKey, entry);
    }
    return Array.from(groups.values());
  }, [filteredList]);

  return (
    <div className="pt-3 pb-4">
      {/* Top Segmented Toggle: Daftar | Kalender */}
      <div className="mb-3 flex items-center justify-between gap-2 px-4">
        <h1 className="font-display text-[19px] font-extrabold tracking-tight" style={{ color: 'var(--v-ink-primary)' }}>
          {txViewMode === 'calendar' ? 'Kalender Keuangan' : 'Riwayat Transaksi'}
        </h1>

        <div
          className="inline-flex rounded-full border p-0.5"
          style={{
            backgroundColor: 'var(--v-surface-2)',
            borderColor: 'var(--v-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => setTxViewMode('list')}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-bold transition-all"
            style={{
              backgroundColor: txViewMode === 'list' ? 'var(--v-surface-1)' : 'transparent',
              color: txViewMode === 'list' ? 'var(--v-accent)' : 'var(--v-ink-muted)',
              boxShadow: txViewMode === 'list' ? 'var(--v-shadow-card)' : undefined,
            }}
          >
            <List size={13} />
            <span>Daftar</span>
          </button>
          <button
            type="button"
            onClick={() => setTxViewMode('calendar')}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-bold transition-all"
            style={{
              backgroundColor: txViewMode === 'calendar' ? 'var(--v-surface-1)' : 'transparent',
              color: txViewMode === 'calendar' ? 'var(--v-accent)' : 'var(--v-ink-muted)',
              boxShadow: txViewMode === 'calendar' ? 'var(--v-shadow-card)' : undefined,
            }}
          >
            <CalendarDays size={13} />
            <span>Kalender</span>
          </button>
        </div>
      </div>

      {txViewMode === 'calendar' ? (
        <CalendarView
          monthKey={activeMonth}
          onChangeMonth={setActiveMonth}
          transactions={transactions}
          wallets={wallets}
          categories={categories}
        />
      ) : (
        <div className="space-y-3 px-4">
          {/* Month Switcher */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveMonth(shiftMonthKey(activeMonth, -1))}
                aria-label="Bulan sebelumnya"
                className="flex h-8 w-8 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline)',
                  color: 'var(--v-ink-secondary)',
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="min-w-[136px] text-center text-[13.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                {formatMonthLabelId(activeMonth)}
              </span>
              <button
                type="button"
                onClick={() => setActiveMonth(shiftMonthKey(activeMonth, 1))}
                aria-label="Bulan berikutnya"
                className="flex h-8 w-8 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline)',
                  color: 'var(--v-ink-secondary)',
                }}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <select
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
              aria-label="Filter dompet"
              className="max-w-[140px] rounded-lg border px-2 py-1.5 text-[11.5px] font-medium outline-none"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              <option value="all">Semua Dompet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {/* Search & Type Filter */}
          <div
            className="flex items-center gap-2 rounded-xl border px-3 py-2"
            style={{
              backgroundColor: 'var(--v-surface-1)',
              borderColor: 'var(--v-hairline)',
            }}
          >
            <Search size={15} style={{ color: 'var(--v-ink-muted)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari catatan, kategori, nominal..."
              className="w-full bg-transparent text-[13px] outline-none"
              style={{ color: 'var(--v-ink-primary)' }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} style={{ color: 'var(--v-ink-muted)' }}>
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'expense', label: 'Pengeluaran' },
                { id: 'income', label: 'Pemasukan' },
                { id: 'transfer', label: 'Transfer' },
              ] as const
            ).map((chip) => {
              const active = typeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setTypeFilter(chip.id)}
                  className="shrink-0 rounded-lg border px-3 py-1.5 text-[11.5px] font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--v-accent-soft)' : 'var(--v-surface-1)',
                    borderColor: active ? 'var(--v-accent-border)' : 'var(--v-hairline)',
                    color: active ? 'var(--v-accent)' : 'var(--v-ink-secondary)',
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Grouped Daily Transaction List */}
          {groupedByDay.length === 0 ? (
            <div
              className="v-card rounded-[20px] px-4 py-8 text-center text-[12.5px]"
              style={{
                color: 'var(--v-ink-muted)',
              }}
            >
              Tidak ada transaksi yang cocok di bulan ini.
            </div>
          ) : (
            <div className="space-y-3">
              {groupedByDay.map((group) => (
                <div
                  key={group.dateKey}
                  className="v-card overflow-hidden rounded-[20px]"
                >
                  <div
                    className="flex items-center justify-between border-b px-3.5 py-2 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--v-surface-2)',
                      borderColor: 'var(--v-hairline)',
                    }}
                  >
                    <span className="font-semibold" style={{ color: 'var(--v-ink-secondary)' }}>
                      {formatDayHeadingId(group.dateKey)}
                    </span>
                    <div className="font-mono-num flex items-center gap-2 text-[11px] font-medium">
                      {group.income > 0 && (
                        <span style={{ color: 'var(--v-income)' }}>
                          +{hideBalances ? '•••' : formatIdr(group.income)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span style={{ color: 'var(--v-expense)' }}>
                          -{hideBalances ? '•••' : formatIdr(group.expense)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="divide-y" style={{ borderColor: 'var(--v-hairline)' }}>
                    {group.items.map((tx) => {
                      const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                      const wallet = walletMap.get(tx.walletId);
                      const toWallet = tx.toWalletId ? walletMap.get(tx.toWalletId) : undefined;

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => openEditTransaction(tx)}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors active:opacity-80"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                              style={{
                                backgroundColor:
                                  tx.type === 'income' ? 'var(--v-income-soft)' : 'var(--v-surface-2)',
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
                                <span className="truncate text-[13px] font-medium" style={{ color: 'var(--v-ink-primary)' }}>
                                  {tx.note || cat?.name || 'Transfer'}
                                </span>
                                {tx.source === 'voice' && <Mic size={10.5} style={{ color: 'var(--v-accent)' }} />}
                                {tx.source === 'receipt' && (
                                  <ScanLine
                                    size={10.5}
                                    style={{ color: 'var(--v-accent)' }}
                                    aria-label="Dicatat via scan struk"
                                  />
                                )}
                                {tx.source === 'debt' && (
                                  <HandCoins
                                    size={10.5}
                                    style={{ color: 'var(--v-accent)' }}
                                    aria-label="Utang / Piutang"
                                  />
                                )}
                                {tx.source === 'adjustment' && (
                                  <SlidersHorizontal
                                    size={10.5}
                                    style={{ color: 'var(--v-ink-muted)' }}
                                    aria-label="Penyesuaian saldo"
                                  />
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
                            className="font-mono-num shrink-0 text-[12.5px] font-semibold"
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
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
