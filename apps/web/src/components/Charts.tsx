import { formatCompactIdr, formatIdr } from '@veridger/shared';

export interface MonthlyCashflowPoint {
  monthKey: string;
  label: string;
  income: number;
  expense: number;
}

export function CashflowBarChart({ data, hideBalances }: { data: MonthlyCashflowPoint[]; hideBalances: boolean }) {
  const rawMax = Math.max(0, ...data.flatMap((d) => [d.income, d.expense]));
  const maxVal = Math.max(1, rawMax);

  return (
    <div className="w-full">
      <div className="mb-3 flex items-center justify-between text-[11px]" style={{ color: 'var(--v-ink-secondary)' }}>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--v-income)' }} />
            Pemasukan
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--v-expense)' }} />
            Pengeluaran
          </span>
        </div>
        <span className="font-mono-num" style={{ color: 'var(--v-ink-muted)' }}>
          Maks {hideBalances ? '•••' : rawMax === 0 ? 'Rp 0' : formatCompactIdr(rawMax)}
        </span>
      </div>

      <svg viewBox="0 0 360 152" className="h-[152px] w-full overflow-visible" role="img" aria-label="Grafik arus kas 6 bulan">
        {/* Horizontal hairlines */}
        {[0, 0.5, 1].map((ratio, idx) => {
          const y = 12 + (1 - ratio) * 106;
          return (
            <line
              key={idx}
              x1="0"
              x2="360"
              y1={y}
              y2={y}
              stroke="var(--v-hairline)"
              strokeDasharray={ratio === 0 ? undefined : '3 4'}
              strokeWidth="1"
            />
          );
        })}

        {data.map((item, idx) => {
          const slotW = 360 / Math.max(1, data.length);
          const cx = idx * slotW + slotW / 2;
          const barW = 14;
          const incH = Math.max(item.income > 0 ? 6 : 0, (item.income / maxVal) * 102);
          const expH = Math.max(item.expense > 0 ? 6 : 0, (item.expense / maxVal) * 102);
          const baseY = 118;

          return (
            <g key={item.monthKey}>
              <rect
                x={cx - barW - 2.5}
                y={baseY - incH}
                width={barW}
                height={incH}
                rx="6"
                fill="var(--v-income)"
                opacity="0.92"
              />
              <rect
                x={cx + 2.5}
                y={baseY - expH}
                width={barW}
                height={expH}
                rx="6"
                fill="var(--v-expense)"
                opacity="0.82"
              />
              <text
                x={cx}
                y="140"
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="var(--v-ink-muted)"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface DailyTrendPoint {
  day: number;
  expense: number;
}

export function DailyExpenseSparkline({
  data,
  hideBalances,
}: {
  data: DailyTrendPoint[];
  hideBalances: boolean;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.expense));
  const width = 360;
  const height = 92;
  const padY = 10;
  const usableH = height - padY * 2;
  const stepX = data.length > 1 ? width / (data.length - 1) : width;

  const points = data.map((d, i) => {
    const x = i * stepX;
    const y = height - padY - (d.expense / maxVal) * usableH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - padY} L 0 ${height - padY} Z`
      : '';

  const peak = data.reduce((best, cur) => (cur.expense > best.expense ? cur : best), { day: 1, expense: 0 });

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
        <span>Tgl 1 – {data.length}</span>
        <span className="font-mono-num">
          Puncak Tgl {peak.day}: {hideBalances ? 'Rp •••' : formatIdr(peak.expense)}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[92px] w-full overflow-visible" role="img" aria-label="Tren pengeluaran harian">
        <defs>
          <linearGradient id="veridgerSparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--v-accent)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--v-accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <line x1="0" x2={width} y1={height - padY} y2={height - padY} stroke="var(--v-hairline)" strokeWidth="1" />
        {areaPath && <path d={areaPath} fill="url(#veridgerSparkFill)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--v-accent)"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
      </svg>
    </div>
  );
}
