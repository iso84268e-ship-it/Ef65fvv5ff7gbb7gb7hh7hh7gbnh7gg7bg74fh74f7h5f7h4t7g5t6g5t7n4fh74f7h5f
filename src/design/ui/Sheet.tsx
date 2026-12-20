import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

export const Sheet: React.FC<SheetProps> = ({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidthClass = 'md:max-w-lg',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'نافذة خيارات'}
    >
      <div
        className="fixed inset-0 bg-[var(--ink)]/45 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88dvh] flex flex-col bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] rounded-t-lg md:rounded-lg shadow-[var(--shadow-lg)] overflow-hidden`}
      >
        <div className="pt-2.5 pb-1 flex justify-center md:hidden" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[var(--line-strong)]" />
        </div>

        {(title || true) && (
          <div className="px-5 py-3 flex items-center justify-between gap-3 border-b border-[var(--line)]">
            <h2 className="font-amiri text-lg font-bold text-[var(--ink)] truncate">
              {title || ''}
            </h2>
            <IconButton label="إغلاق" variant="ghost" onClick={onClose}>
              <X className="w-5 h-5" />
            </IconButton>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">{children}</div>

        {footer && (
          <div className="px-5 py-3 border-t border-[var(--line)] bg-[var(--surface)] pb-safe">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
