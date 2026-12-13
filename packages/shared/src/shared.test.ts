import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  formatCompactIdr,
  formatIdr,
  getMonthGridDays,
  parseIdrInput,
  parseIndonesianNaturalText,
  toLocalDateKey,
} from './index.js';

describe('@veridger/shared currency & calendar helpers', () => {
  it('formats Rupiah cleanly', () => {
    expect(formatIdr(1250000)).toBe('Rp 1.250.000');
    expect(formatIdr(-45000)).toBe('-Rp 45.000');
    expect(formatIdr(25000, { signed: true })).toBe('+Rp 25.000');
    expect(parseIdrInput('Rp 24.000')).toBe(24000);
  });

  it('formats compact Rupiah for mobile calendar cells', () => {
    expect(formatCompactIdr(10000)).toBe('10rb');
    expect(formatCompactIdr(24000)).toBe('24rb');
    expect(formatCompactIdr(24500)).toBe('24,5rb');
    expect(formatCompactIdr(1500000)).toBe('1,5jt');
    expect(formatCompactIdr(250000)).toBe('250rb');
  });

  it('generates Monday-first month grid with accurate day alignment', () => {
    const grid = getMonthGridDays('2026-12', new Date('2026-12-13T12:00:00+07:00'));
    expect(grid.length === 35 || grid.length === 42).toBe(true);
    const dec13 = grid.find((c) => c.dateKey === '2026-12-13');
    expect(dec13?.inCurrentMonth).toBe(true);
    expect(dec13?.isToday).toBe(true);
    // Dec 1, 2026 is Tuesday, so cell index 1 should be 2026-12-01 (index 0 = Mon Nov 30)
    expect(grid[0].dateKey).toBe('2026-11-30');
    expect(grid[1].dateKey).toBe('2026-12-01');
  });
});

describe('@veridger/shared Indonesian natural voice parser', () => {
  const wallets = [
    { id: 'w-cash', name: 'Dompet Tunai', type: 'cash' },
    { id: 'w-bca', name: 'Rekening BCA', type: 'bank' },
    { id: 'w-gopay', name: 'GoPay', type: 'ewallet' },
  ];
  const categories = DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name, type: c.type }));
  const refIso = '2026-12-13T13:30:00+07:00';

  it('parses "hari ini beli nasi padang 10rb"', () => {
    const res = parseIndonesianNaturalText({
      text: 'hari ini beli nasi padang 10rb',
      referenceIso: refIso,
      wallets,
      categories,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].type).toBe('expense');
    expect(res.items[0].amount).toBe(10000);
    expect(res.items[0].categoryId).toBe('cat-exp-food');
    expect(toLocalDateKey(res.items[0].occurredAt)).toBe('2026-12-13');
    expect(res.items[0].note.toLowerCase()).toContain('nasi padang');
  });

  it('parses "kemarin beli mie ayam 24rb"', () => {
    const res = parseIndonesianNaturalText({
      text: 'kemarin beli mie ayam 24rb',
      referenceIso: refIso,
      wallets,
      categories,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].type).toBe('expense');
    expect(res.items[0].amount).toBe(24000);
    expect(res.items[0].categoryId).toBe('cat-exp-food');
    expect(toLocalDateKey(res.items[0].occurredAt)).toBe('2026-12-12');
    expect(res.items[0].dateLabel).toBe('Kemarin');
  });

  it('parses multiple transactions with mixed dates and wallets in one utterance', () => {
    const res = parseIndonesianNaturalText({
      text: 'hari ini beli nasi padang 10rb pake GoPay, kemarin beli mie ayam 24rb, 2 hari lalu terima gaji 8,5jt masuk BCA',
      referenceIso: refIso,
      wallets,
      categories,
    });
    expect(res.items).toHaveLength(3);
    expect(res.items[0]).toMatchObject({ type: 'expense', amount: 10000, walletId: 'w-gopay', categoryId: 'cat-exp-food' });
    expect(toLocalDateKey(res.items[0].occurredAt)).toBe('2026-12-13');
    expect(res.items[1]).toMatchObject({ type: 'expense', amount: 24000, categoryId: 'cat-exp-food' });
    expect(toLocalDateKey(res.items[1].occurredAt)).toBe('2026-12-12');
    expect(res.items[2]).toMatchObject({ type: 'income', amount: 8500000, walletId: 'w-bca', categoryId: 'cat-inc-salary' });
    expect(toLocalDateKey(res.items[2].occurredAt)).toBe('2026-12-11');
  });

  it('handles Indonesian slang and transfers', () => {
    const res = parseIndonesianNaturalText({
      text: 'tadi parkir goceng dan transfer 500rb dari BCA ke GoPay',
      referenceIso: refIso,
      wallets,
      categories,
    });
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({ type: 'expense', amount: 5000, categoryId: 'cat-exp-transport' });
    expect(res.items[1]).toMatchObject({ type: 'transfer', amount: 500000, walletId: 'w-bca', toWalletId: 'w-gopay' });
  });

  it('dynamically matches newly created custom wallets and custom categories without hardcoding', () => {
    const customWallets = [
      ...wallets,
      { id: 'w-jago', name: 'Bank Jago', type: 'bank' },
      { id: 'w-seabank', name: 'SeaBank Tabungan', type: 'savings' },
    ];
    const customCategories = [
      ...categories,
      { id: 'cat-custom-kpr', name: 'Cicilan Rumah', type: 'expense' as const },
      { id: 'cat-custom-royalti', name: 'Royalti Konten', type: 'income' as const },
    ];

    // Exact custom wallet match on income: "pemasukan bank jago 1jt"
    const incomeRes = parseIndonesianNaturalText({
      text: 'pemasukan bank jago 1jt',
      referenceIso: refIso,
      wallets: customWallets,
      categories: customCategories,
    });
    expect(incomeRes.items).toHaveLength(1);
    expect(incomeRes.items[0]).toMatchObject({
      type: 'income',
      amount: 1000000,
      walletId: 'w-jago',
    });

    // Distinctive token match ("jago") + custom category ("Cicilan Rumah")
    const expenseRes = parseIndonesianNaturalText({
      text: 'bayar cicilan rumah 3jt pakai jago',
      referenceIso: refIso,
      wallets: customWallets,
      categories: customCategories,
    });
    expect(expenseRes.items).toHaveLength(1);
    expect(expenseRes.items[0]).toMatchObject({
      type: 'expense',
      amount: 3000000,
      walletId: 'w-jago',
      categoryId: 'cat-custom-kpr',
    });

    // Custom income category + another custom wallet
    const customIncRes = parseIndonesianNaturalText({
      text: 'terima royalti konten 750rb ke seabank',
      referenceIso: refIso,
      wallets: customWallets,
      categories: customCategories,
    });
    expect(customIncRes.items).toHaveLength(1);
    expect(customIncRes.items[0]).toMatchObject({
      type: 'income',
      amount: 750000,
      walletId: 'w-seabank',
      categoryId: 'cat-custom-royalti',
    });
  });
});
