import React from 'react';

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
}

export const Slider: React.FC<SliderProps> = ({
  value,
  min,
  max,
  step = 1,
  disabled = false,
  onChange,
  ariaLabel,
  className = '',
}) => {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`w-full h-2 min-h-[44px] bg-transparent accent-[var(--primary)] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
    />
  );
};
