import React from 'react';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  icon?: React.ReactNode;
}

export const Chip: React.FC<ChipProps> = ({
  active = false,
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`min-h-[40px] px-4 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer ${
        active
          ? 'bg-[var(--primary)] text-[var(--on-primary)] border-transparent'
          : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:border-[var(--primary)] hover:text-[var(--ink)]'
      } ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
