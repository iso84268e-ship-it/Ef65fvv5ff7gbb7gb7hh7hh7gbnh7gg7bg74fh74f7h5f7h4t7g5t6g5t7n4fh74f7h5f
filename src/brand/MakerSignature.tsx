import React from 'react';

export interface MakerSignatureProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  animate?: boolean;
  label?: string;
  writeDurationMs?: number;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MakerSignatureProps['size']>, string> = {
  sm: 'text-sm',
  md: 'text-lg',
  lg: 'text-2xl',
  xl: 'text-4xl sm:text-5xl',
};

export const MakerSignature: React.FC<MakerSignatureProps> = ({
  size = 'md',
  animate = false,
  label = 'بقلم إسلام رمضان',
  writeDurationMs = 4600,
  className = '',
}) => {
  const safeWriteMs = Math.max(600, Math.min(12000, writeDurationMs));
  const flourishMs = Math.max(800, Math.round(safeWriteMs * 0.52));
  const flourishDelayMs = Math.round(safeWriteMs * 0.44);

  const timingStyle = animate
    ? ({
        '--pen-write-ms': `${safeWriteMs}ms`,
        '--pen-write-delay-ms': '100ms',
        '--pen-flourish-ms': `${flourishMs}ms`,
        '--pen-flourish-delay-ms': `${flourishDelayMs}ms`,
      } as React.CSSProperties)
    : undefined;

  return (
    <div
      style={timingStyle}
      className={`inline-flex flex-col items-center gap-2 select-none ${className}`}
    >
      <div className="relative inline-block">
        <span
          className={`inline-block font-signature leading-relaxed text-[var(--primary)] whitespace-nowrap px-2 ${SIZE_CLASSES[size]} ${
            animate ? 'animate-pen-write' : ''
          }`}
        >
          {label}
        </span>

        {animate && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 inset-x-0 overflow-visible"
          >
            <span className="w-full h-full flex items-center animate-pen-tip">
              <span className="block w-1.5 h-1.5 rounded-full bg-[var(--gold)] shadow-[0_0_8px_var(--gold)] shrink-0" />
            </span>
          </span>
        )}
      </div>

      <svg
        viewBox="0 0 180 12"
        fill="none"
        aria-hidden="true"
        className={`h-2.5 text-[var(--gold)] ${
          size === 'sm'
            ? 'w-24'
            : size === 'xl'
              ? 'w-56 sm:w-72'
              : size === 'lg'
                ? 'w-44'
                : 'w-32'
        }`}
      >
        <path
          d="M174 4 C132 10, 62 10, 6 4"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          className={animate ? 'animate-pen-flourish' : ''}
        />
      </svg>
    </div>
  );
};
