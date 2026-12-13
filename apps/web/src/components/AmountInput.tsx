import { formatIdr, parseIdrInput } from '@veridger/shared';

interface AmountInputProps {
  value: number;
  onChange: (amount: number) => void;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
  quickChips?: number[];
}

export function AmountInput({
  value,
  onChange,
  label = 'Nominal (Rp)',
  placeholder = '0',
  autoFocus = false,
  quickChips = [10000, 25000, 50000, 100000],
}: AmountInputProps) {
  const formatted = value > 0 ? formatIdr(value, { withSymbol: false }) : '';

  return (
    <div>
      {label && (
        <label className="mb-1.5 block text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
          {label}
        </label>
      )}
      <div
        className="flex items-center rounded-xl border px-3.5 py-2.5 focus-within:ring-1"
        style={{
          backgroundColor: 'var(--v-surface-2)',
          borderColor: 'var(--v-hairline-strong)',
        }}
      >
        <span className="font-mono-num mr-2 text-[15px] font-semibold" style={{ color: 'var(--v-ink-muted)' }}>
          Rp
        </span>
        <input
          type="text"
          inputMode="numeric"
          autoFocus={autoFocus}
          value={formatted}
          placeholder={placeholder}
          onChange={(e) => onChange(parseIdrInput(e.target.value))}
          className="font-mono-num w-full bg-transparent text-[22px] font-semibold outline-none placeholder:opacity-35"
          style={{ color: 'var(--v-ink-primary)' }}
        />
        {value > 0 && (
          <button
            type="button"
            onClick={() => onChange(0)}
            className="ml-2 rounded-md px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: 'var(--v-surface-3)', color: 'var(--v-ink-secondary)' }}
          >
            Reset
          </button>
        )}
      </div>

      {quickChips.length > 0 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onChange(value + chip)}
              className="font-mono-num shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: 'var(--v-surface-1)',
                borderColor: 'var(--v-hairline)',
                color: 'var(--v-ink-secondary)',
              }}
            >
              +{chip >= 1000 ? `${chip / 1000}rb` : chip}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
