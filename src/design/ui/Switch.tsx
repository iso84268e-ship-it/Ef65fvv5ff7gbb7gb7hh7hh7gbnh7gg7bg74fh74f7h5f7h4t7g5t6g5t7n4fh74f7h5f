import React from 'react';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  className = '',
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex items-center w-12 h-7 min-w-[48px] min-h-[28px] p-0.5 rounded-full transition-colors duration-150 cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--surface-2)] border border-[var(--line)]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full bg-[var(--surface)] shadow-[var(--shadow-sm)] transition-transform duration-150 ${
          checked ? '-translate-x-5 rtl:-translate-x-5 ltr:translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
};
