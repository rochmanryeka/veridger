import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="animate-sheet-up flex max-h-[92dvh] w-full max-w-[430px] flex-col rounded-t-[28px] border-t border-x"
        style={{
          backgroundColor: 'var(--v-surface-1)',
          borderColor: 'var(--v-hairline-strong)',
          boxShadow: 'var(--v-shadow-sheet)',
          paddingBottom: 'calc(16px + var(--safe-bottom))',
        }}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--v-hairline-strong)' }} />
        </div>

        {/* Sheet Header */}
        <div
          className="flex items-center justify-between gap-2 border-b px-4 py-2.5"
          style={{ borderColor: 'var(--v-hairline)' }}
        >
          <div className="min-w-0">
            <h2 className="font-display truncate text-[16.5px] font-extrabold tracking-tight" style={{ color: 'var(--v-ink-primary)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="truncate text-[11.5px]" style={{ color: 'var(--v-ink-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:opacity-80"
              style={{ backgroundColor: 'var(--v-surface-2)', color: 'var(--v-ink-secondary)' }}
            >
              <X size={16} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="overflow-y-auto px-4 pt-3.5 pb-2">{children}</div>
      </div>
    </div>
  );
}
