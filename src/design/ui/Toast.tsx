import React from 'react';
import { X } from 'lucide-react';
import { useUiStore, type ToastTone } from '../../stores/uiStore';

const TONE_CLASSES: Record<ToastTone, string> = {
  info: 'bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink)]',
  success: 'bg-[var(--surface)] border-[var(--success)] text-[var(--success)]',
  warning: 'bg-[var(--surface)] border-[var(--warning)] text-[var(--warning)]',
  danger: 'bg-[var(--surface)] border-[var(--danger)] text-[var(--danger)]',
};

export const ToastContainer: React.FC = () => {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 inset-x-0 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto max-w-md w-full rounded-md border px-4 py-3 shadow-[var(--shadow-md)] flex items-center justify-between gap-3 ${TONE_CLASSES[toast.tone]}`}
        >
          <p className="text-xs font-semibold text-[var(--ink)] text-start">{toast.text}</p>
          <button
            type="button"
            aria-label="إغلاق التنبيه"
            onClick={() => dismissToast(toast.id)}
            className="w-8 h-8 flex items-center justify-center rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};
