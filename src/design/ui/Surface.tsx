import React from 'react';

export type SurfaceVariant = 'default' | 'elevated' | 'inset';
export type SurfacePadding = 'none' | 'sm' | 'md' | 'lg';

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SurfaceVariant;
  padding?: SurfacePadding;
}

const VARIANT_CLASSES: Record<SurfaceVariant, string> = {
  default: 'bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow-sm)]',
  elevated: 'bg-[var(--surface)] border border-[var(--line-strong)] shadow-[var(--shadow-md)]',
  inset: 'bg-[var(--surface-2)] border border-[var(--line)]',
};

const PADDING_CLASSES: Record<SurfacePadding, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5 sm:p-6',
};

export const Surface: React.FC<SurfaceProps> = ({
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={`rounded-md text-[var(--ink)] ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
