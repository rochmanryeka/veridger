const idrFormatter = new Intl.NumberFormat('id-ID');

export function formatIdr(amount: number, opts?: { withSymbol?: boolean; signed?: boolean }): string {
  const withSymbol = opts?.withSymbol ?? true;
  const signed = opts?.signed ?? false;
  const rounded = Math.round(amount);
  const absFormatted = idrFormatter.format(Math.abs(rounded));
  const prefix = rounded < 0 ? '-' : signed && rounded > 0 ? '+' : '';
  return withSymbol ? `${prefix}Rp ${absFormatted}` : `${prefix}${absFormatted}`;
}

/**
 * Compact Rupiah format tuned for tight mobile calendar cells (390px / 7 cols).
 * Examples: 950 -> "950", 10000 -> "10rb", 24500 -> "24,5rb", 1500000 -> "1,5jt", 1200000000 -> "1,2M"
 */
export function formatCompactIdr(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const sign = amount < 0 ? '-' : '';

  const trimDecimal = (val: number, decimals: number): string => {
    const fixed = val.toFixed(decimals);
    if (!fixed.includes('.')) return fixed;
    return fixed.replace(/\.?0+$/, '').replace('.', ',');
  };

  if (abs >= 1_000_000_000) {
    return `${sign}${trimDecimal(abs / 1_000_000_000, abs >= 10_000_000_000 ? 0 : 1)}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${trimDecimal(abs / 1_000_000, abs >= 100_000_000 ? 0 : 1)}jt`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const decimals = abs >= 100_000 || abs % 1_000 === 0 ? 0 : 1;
    return `${sign}${trimDecimal(k, decimals)}rb`;
  }
  return `${sign}${abs}`;
}

export function formatSignedCompactIdr(amount: number, type: 'income' | 'expense'): string {
  const abs = Math.abs(Math.round(amount));
  if (abs === 0) return '';
  return `${type === 'income' ? '+' : '-'}${formatCompactIdr(abs)}`;
}

export function parseIdrInput(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMonthKey(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1);
  return getMonthKey(d);
}

export function formatMonthLabelId(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(d);
}

export function formatShortMonthId(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  return new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(d);
}

export function formatDayHeadingId(dateKey: string, now: Date = new Date()): string {
  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  const [y, m, d] = dateKey.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const full = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(target);

  if (dateKey === todayKey) return `Hari Ini · ${full}`;
  if (dateKey === yesterdayKey) return `Kemarin · ${full}`;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  }).format(target);
}

export function formatTimeId(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Generates a Monday-first (Sen - Min) 35 or 42 cell calendar grid for a YYYY-MM monthKey.
 */
export function getMonthGridDays(monthKey: string, now: Date = new Date()): CalendarCell[] {
  const [year, month] = monthKey.split('-').map(Number);
  const firstOfMonth = new Date(year, month - 1, 1);
  const lastOfMonth = new Date(year, month, 0);
  const todayKey = toLocalDateKey(now);

  // Convert JS getDay() (0=Sun..6=Sat) to Monday-first offset (0=Mon..6=Sun)
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const totalDaysInMonth = lastOfMonth.getDate();
  const totalCells = startOffset + totalDaysInMonth <= 35 ? 35 : 42;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, month - 1, 1 - startOffset + i);
    const dateKey = toLocalDateKey(cellDate);
    cells.push({
      dateKey,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === month - 1 && cellDate.getFullYear() === year,
      isToday: dateKey === todayKey,
    });
  }
  return cells;
}
