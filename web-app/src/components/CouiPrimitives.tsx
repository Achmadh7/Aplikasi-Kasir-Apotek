import React from 'react';

export const CouiSwitch: React.FC<{
  checked: boolean;
  onToggle: () => void;
  ariaLabel: string;
}> = ({ checked, onToggle, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={onToggle}
    className={`relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 ease-[cubic-bezier(0.22,1.25,0.36,1)] ${
      checked ? 'bg-[#059669]' : 'bg-[#CBD5E1]'
    }`}
  >
    <span
      className={`inline-block h-5 w-5 rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.22)] transition-transform duration-200 ease-[cubic-bezier(0.22,1.25,0.36,1)] ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

export interface SegmentedOption<T extends string> {
  id: T;
  label: React.ReactNode;
  badge?: React.ReactNode;
}

export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  compact = false,
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 rounded-full bg-[#F1F5F9]/90 border border-[#0F172A]/[0.08] p-1 shadow-[inset_0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`btn-press ${
              compact ? 'min-h-[38px] px-3 py-1.5' : 'min-h-[42px] px-3.5 py-2'
            } rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              active
                ? 'bg-white text-[#047857] font-bold shadow-[0_4px_12px_-3px_rgba(15,23,42,0.14),0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-[#0F172A]/[0.06]'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums leading-none ${
                  active ? 'bg-[#10B981]/15 text-[#047857]' : 'bg-[#E2E8F0]/80 text-[#475569]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export type BadgeTone = 'emerald' | 'blue' | 'amber' | 'red' | 'neutral';

const BADGE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-[#10B981]/[0.13] text-[#047857]',
  blue: 'bg-[#007AFF]/[0.12] text-[#0369A1]',
  amber: 'bg-[#F59E0B]/[0.15] text-[#92400E]',
  red: 'bg-[#EF4444]/[0.13] text-[#991B1B]',
  neutral: 'bg-[#0F172A]/[0.06] text-[#475569]',
};

export const CapsuleBadge: React.FC<{
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold leading-none whitespace-nowrap ${BADGE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);
