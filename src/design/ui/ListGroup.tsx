import React from 'react';
import { ChevronLeft } from 'lucide-react';

export interface ListGroupProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export const ListGroup: React.FC<ListGroupProps> = ({
  title,
  children,
  className = '',
}) => {
  return (
    <section className={`space-y-2 min-w-0 max-w-full ${className}`}>
      {title && (
        <h3 className="px-1 text-xs font-semibold text-[var(--ink-2)] text-start">
          {title}
        </h3>
      )}
      <div className="w-full max-w-full min-w-0 rounded-md bg-[var(--surface)] border border-[var(--line)] overflow-hidden divide-y divide-[var(--line)]">
        {children}
      </div>
    </section>
  );
};

export interface ListRowProps {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  showChevron?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const ListRow: React.FC<ListRowProps> = ({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
  showChevron = false,
  disabled = false,
  className = '',
  ariaLabel,
}) => {
  const interactive = Boolean(onClick) && !disabled;
  const content = (
    <>
      {leading && (
        <span className="shrink-0 flex items-center justify-center text-[var(--primary)]">
          {leading}
        </span>
      )}
      <span className="min-w-0 flex-1 text-start">
        <span className="block text-sm font-semibold text-[var(--ink)] truncate">
          {title}
        </span>
        {subtitle && (
          <span className="block text-xs text-[var(--ink-2)] truncate mt-0.5">
            {subtitle}
          </span>
        )}
      </span>
      {(trailing || showChevron) && (
        <span className="shrink-0 flex items-center gap-2 text-xs text-[var(--ink-2)]">
          {trailing}
          {showChevron && <ChevronLeft className="w-4 h-4 text-[var(--ink-2)] shrink-0" />}
        </span>
      )}
    </>
  );

  if (onClick && trailing) {
    return (
      <div
        className={`w-full min-h-[56px] px-4 py-3 flex items-center gap-3 transition-colors duration-150 ${
          interactive
            ? 'hover:bg-[var(--surface-2)] active:bg-[var(--primary-tint)]'
            : 'opacity-55'
        } ${className}`}
      >
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={ariaLabel}
          className={`min-w-0 flex-1 flex items-center gap-3 text-start focus-visible:outline-2 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-2 rounded-sm ${
            interactive ? 'cursor-pointer' : 'cursor-not-allowed'
          }`}
        >
          {leading && (
            <span className="shrink-0 flex items-center justify-center text-[var(--primary)]">
              {leading}
            </span>
          )}
          <span className="min-w-0 flex-1 text-start">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">
              {title}
            </span>
            {subtitle && (
              <span className="block text-xs text-[var(--ink-2)] truncate mt-0.5">
                {subtitle}
              </span>
            )}
          </span>
        </button>
        <div className="shrink-0 flex items-center gap-2 text-xs text-[var(--ink-2)]">
          {trailing}
          {showChevron && (
            <ChevronLeft
              aria-hidden="true"
              className="w-4 h-4 text-[var(--ink-2)] shrink-0 pointer-events-none"
            />
          )}
        </div>
      </div>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel}
        className={`w-full min-h-[56px] px-4 py-3 flex items-center gap-3 transition-colors duration-150 ${
          interactive
            ? 'hover:bg-[var(--surface-2)] active:bg-[var(--primary-tint)] cursor-pointer'
            : 'opacity-55 cursor-not-allowed'
        } ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`w-full min-h-[56px] px-4 py-3 flex items-center gap-3 ${className}`}
    >
      {content}
    </div>
  );
};
