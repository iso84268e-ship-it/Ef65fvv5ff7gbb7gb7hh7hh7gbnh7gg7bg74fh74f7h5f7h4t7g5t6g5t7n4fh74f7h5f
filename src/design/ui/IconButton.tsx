import React from 'react';

export type IconButtonVariant = 'surface' | 'ghost' | 'primary' | 'tinted';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: IconButtonVariant;
  size?: 'md' | 'lg';
}

const VARIANT_CLASSES: Record<IconButtonVariant, string> = {
  surface:
    'bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] hover:border-[var(--primary)]',
  ghost:
    'bg-transparent text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] border border-transparent',
  primary:
    'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-deep)] border border-transparent shadow-sm',
  tinted:
    'bg-[var(--primary-tint)] text-[var(--primary)] border border-transparent hover:border-[var(--line-strong)]',
};

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const sizeClass = size === 'lg' ? 'w-12 h-12 min-w-[48px] min-h-[48px]' : 'w-11 h-11 min-w-[44px] min-h-[44px]';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded-full shrink-0 transition-colors duration-150 cursor-pointer select-none active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
