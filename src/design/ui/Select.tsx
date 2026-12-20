import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { normalizeArabicForSearch } from '../../utils/arabicNumbers';
import { IconButton } from './IconButton';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  subtitle?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  id?: string;
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  label?: string;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  emptyLabel?: string;
}

/**
 * Custom identity-matching select control replacing all native browser <select> popups.
 * Renders a crisp RTL bottom sheet on mobile or long/searchable lists, and a portaled
 * anchored popover on desktop for short inline pickers so it is never clipped.
 */
export function Select<T extends string = string>({
  id,
  value,
  onChange,
  options,
  placeholder = 'اختر…',
  label,
  ariaLabel,
  searchable,
  searchPlaceholder = 'ابحث…',
  size = 'md',
  disabled = false,
  className = '',
  emptyLabel = 'لا توجد نتائج مطابقة',
}: SelectProps<T>) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const shouldSearch = searchable ?? options.length > 8;
  const useSheet = isMobile || options.length > 10 || shouldSearch;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = normalizeArabicForSearch(query);
    if (!q) return options;
    return options.filter((opt) => {
      const hay = normalizeArabicForSearch(`${opt.label} ${opt.subtitle || ''} ${opt.value}`);
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    const checkViewport = () => setIsMobile(window.innerWidth < 640);
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);

    if (shouldSearch) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredOptions.length > 0 ? (prev + 1) % filteredOptions.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredOptions.length > 0
            ? (prev - 1 + filteredOptions.length) % filteredOptions.length
            : 0
        );
      } else if (e.key === 'Enter' && document.activeElement !== triggerRef.current) {
        const picked = filteredOptions[activeIndex];
        if (picked && !picked.disabled) {
          e.preventDefault();
          onChange(picked.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filteredOptions, activeIndex, value, onChange, shouldSearch]);

  useEffect(() => {
    if (!open || useSheet) {
      setPopoverStyle(null);
      return;
    }

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const estimatedHeight = Math.min(320, options.length * 44 + 20);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const openAbove = spaceBelow < estimatedHeight && rect.top > spaceBelow;
      const width = Math.max(rect.width, 180);
      const maxLeft = window.innerWidth - width - 12;
      const left = Math.max(12, Math.min(rect.left, maxLeft));

      setPopoverStyle({
        position: 'fixed',
        left,
        width,
        maxHeight: Math.min(320, openAbove ? rect.top - 16 : spaceBelow),
        top: openAbove ? undefined : rect.bottom + 6,
        bottom: openAbove ? window.innerHeight - rect.top + 6 : undefined,
        zIndex: 80,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, useSheet, options.length]);

  const handleSelect = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const heightCls = size === 'sm' ? 'min-h-[36px] px-2.5 text-xs' : 'min-h-[44px] px-3 text-sm';

  const renderOptions = () => {
    if (filteredOptions.length === 0) {
      return (
        <div className="py-8 px-4 text-center text-xs text-[var(--ink-2)]">
          {emptyLabel}
        </div>
      );
    }
    return filteredOptions.map((opt, idx) => {
      const isSelected = opt.value === value;
      const isActive = idx === activeIndex;
      return (
        <button
          key={opt.value === '' ? '__empty__' : opt.value}
          type="button"
          role="option"
          aria-selected={isSelected}
          disabled={opt.disabled}
          onMouseEnter={() => setActiveIndex(idx)}
          onClick={() => handleSelect(opt)}
          className={`w-full text-start px-3.5 py-2.5 rounded-sm flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            isSelected
              ? 'bg-[var(--primary-tint)] text-[var(--primary)] font-semibold'
              : isActive
              ? 'bg-[var(--surface-2)] text-[var(--ink)]'
              : 'text-[var(--ink)] hover:bg-[var(--surface-2)]'
          }`}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm leading-snug">{opt.label}</span>
            {opt.subtitle && (
              <span className="block truncate text-xs text-[var(--ink-2)] mt-0.5 font-normal">
                {opt.subtitle}
              </span>
            )}
          </span>
          {isSelected && (
            <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-[var(--on-primary)] flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
            </span>
          )}
        </button>
      );
    });
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel || label || placeholder}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full ${heightCls} rounded-sm bg-[var(--surface-2)] border transition-colors flex items-center justify-between gap-2 text-start cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
          open
            ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30'
            : 'border-[var(--line)] hover:border-[var(--line-strong)]'
        } ${className}`}
      >
        <span
          className={`truncate font-medium ${
            selectedOption ? 'text-[var(--ink)]' : 'text-[var(--ink-2)]'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--ink-2)] shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--primary)]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          useSheet ? (
            <div
              className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel || label || placeholder}
            >
              <div
                className="fixed inset-0 bg-[var(--ink)]/45 transition-opacity"
                onClick={() => setOpen(false)}
                aria-hidden="true"
              />
              <div className="relative z-10 w-full sm:max-w-md max-h-[82dvh] flex flex-col bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] rounded-t-lg sm:rounded-lg shadow-[var(--shadow-lg)] overflow-hidden">
                <div className="pt-2.5 pb-1 flex justify-center sm:hidden" aria-hidden="true">
                  <span className="w-10 h-1 rounded-full bg-[var(--line-strong)]" />
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[var(--line)]">
                  <h3 className="font-amiri text-base font-bold text-[var(--ink)] truncate">
                    {label || ariaLabel || placeholder}
                  </h3>
                  <IconButton label="إغلاق القائمة" variant="ghost" onClick={() => setOpen(false)}>
                    <X className="w-4 h-4" />
                  </IconButton>
                </div>

                {shouldSearch && (
                  <div className="px-4 py-2.5 border-b border-[var(--line)] bg-[var(--surface)]">
                    <div className="relative">
                      <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setActiveIndex(0);
                        }}
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        className="w-full h-10 ps-9 pe-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] focus-visible:outline-none focus-visible:border-[var(--primary)]"
                      />
                    </div>
                  </div>
                )}

                <div
                  ref={listRef}
                  role="listbox"
                  aria-label={ariaLabel || label || placeholder}
                  className="flex-1 overflow-y-auto p-2 space-y-1 pb-safe"
                >
                  {renderOptions()}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                className="fixed inset-0 z-[79]"
                onClick={() => setOpen(false)}
                aria-hidden="true"
              />
              <div
                style={popoverStyle || undefined}
                role="listbox"
                aria-label={ariaLabel || label || placeholder}
                className="bg-[var(--surface)] text-[var(--ink)] border border-[var(--line-strong)] rounded-md shadow-[var(--shadow-lg)] overflow-y-auto p-1.5 space-y-0.5"
              >
                {renderOptions()}
              </div>
            </>
          ),
          document.body
        )}
    </>
  );
}
