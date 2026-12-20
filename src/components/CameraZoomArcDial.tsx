import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatArabicClock } from '../utils/arabicNumbers';
import { triggerHaptic } from '../platform';

export interface ArcDialMilestone {
  value: number;
  label: string;
}

interface CameraZoomArcDialProps {
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (nextValue: number) => void;
  formatValue: (val: number) => string;
  unitLabel?: string;
  mode?: 'bounded' | 'timeline';
  milestones?: ArcDialMilestone[];
  boundedTickCount?: number;
  enableHapticTick?: boolean;
  size?: 'full' | 'compact';
  ariaLabel: string;
  onScrubStateChange?: (isScrubbing: boolean) => void;
}

function snapToStep(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  const snapped = min + Math.round((clamped - min) / step) * step;
  const bounded = Math.min(max, Math.max(min, snapped));
  return Number(bounded.toFixed(3));
}

export const CameraZoomArcDial: React.FC<CameraZoomArcDialProps> = ({
  min,
  max,
  step,
  value,
  onChange,
  formatValue,
  unitLabel,
  mode = 'bounded',
  milestones = [],
  boundedTickCount = 60,
  size = 'full',
  enableHapticTick = true,
  ariaLabel,
  onScrubStateChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startValue: number;
    lastX: number;
    lastTime: number;
    velocityPxPerMs: number;
    lastDetentKey: number;
  }>({
    active: false,
    startX: 0,
    startValue: value,
    lastX: 0,
    lastTime: 0,
    velocityPxPerMs: 0,
    lastDetentKey: Math.round(value / Math.max(step, 0.01)),
  });

  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  const isCompact = size === 'compact';
  const vbWidth = 360;
  const vbHeight = isCompact ? 124 : 184;
  const cx = 180;
  const radius = isCompact ? 206 : 212;
  const rimTopY = isCompact ? 38 : 54;
  const cy = rimTopY + radius;
  const visibleHalfDeg = isCompact ? 44 : 58;

  const timelineWindowSec = useMemo(() => {
    const span = Math.max(10, max - min);
    if (span <= 45) return 24;
    if (span <= 150) return 45;
    if (span <= 420) return 90;
    return 180;
  }, [min, max]);

  const degPerUnit = useMemo(() => {
    if (mode === 'timeline') {
      return (visibleHalfDeg * 1.75) / Math.max(10, timelineWindowSec);
    }
    const span = Math.max(0.01, max - min);
    const totalWheelSpanDeg = isCompact ? 116 : 148;
    return totalWheelSpanDeg / span;
  }, [mode, max, min, timelineWindowSec, visibleHalfDeg, isCompact]);

  const unitsPerPixel = useMemo(() => {
    const pxWidth = containerRef.current?.getBoundingClientRect().width || 320;
    const degPerPx = (visibleHalfDeg * 1.6) / Math.max(180, pxWidth);
    return degPerPx / Math.max(0.0001, degPerUnit);
  }, [degPerUnit, visibleHalfDeg, isDragging]);

  const emitValue = (rawNext: number) => {
    const snapped = snapToStep(rawNext, min, max, step);
    const detentStep = mode === 'timeline' ? Math.max(1, step * 5) : step;
    const key = Math.round(snapped / detentStep);
    if (key !== dragStateRef.current.lastDetentKey) {
      dragStateRef.current.lastDetentKey = key;
      if (enableHapticTick) {
        triggerHaptic('light', true);
      }
    }
    onChange(snapped);
    return snapped;
  };

  const cancelAnimation = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  };

  const animateToTarget = (targetVal: number) => {
    cancelAnimation();
    const startVal = value;
    const clampedTarget = snapToStep(targetVal, min, max, step);
    const startAt = performance.now();
    const durationMs = 220;

    const frame = (now: number) => {
      const t = Math.min(1, (now - startAt) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (clampedTarget - startVal) * eased;
      onChange(t >= 1 ? clampedTarget : Number(next.toFixed(3)));
      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(frame);
      } else {
        animFrameRef.current = null;
      }
    };
    animFrameRef.current = requestAnimationFrame(frame);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-arc-milestone="true"]')) {
      return;
    }
    cancelAnimation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startValue: value,
      lastX: e.clientX,
      lastTime: now,
      velocityPxPerMs: 0,
      lastDetentKey: Math.round(value / Math.max(step, 0.01)),
    };
    setIsDragging(true);
    onScrubStateChange?.(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const now = performance.now();
    const dt = Math.max(1, now - dragStateRef.current.lastTime);
    const dxStep = e.clientX - dragStateRef.current.lastX;
    dragStateRef.current.velocityPxPerMs = dxStep / dt;
    dragStateRef.current.lastX = e.clientX;
    dragStateRef.current.lastTime = now;

    const totalDx = e.clientX - dragStateRef.current.startX;
    const nextVal = dragStateRef.current.startValue - totalDx * unitsPerPixel;
    emitValue(nextVal);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    let velocityUnitsPerMs = -dragStateRef.current.velocityPxPerMs * unitsPerPixel;
    if (Math.abs(velocityUnitsPerMs) > 0.0005) {
      let currentVal = snapToStep(
        dragStateRef.current.startValue - (e.clientX - dragStateRef.current.startX) * unitsPerPixel,
        min,
        max,
        step
      );
      let lastFrame = performance.now();
      const glide = (now: number) => {
        const dt = Math.min(32, now - lastFrame);
        lastFrame = now;
        currentVal += velocityUnitsPerMs * dt;
        velocityUnitsPerMs *= Math.pow(0.91, dt / 16);

        if (currentVal <= min || currentVal >= max || Math.abs(velocityUnitsPerMs) < 0.00025) {
          emitValue(currentVal);
          onScrubStateChange?.(false);
          animFrameRef.current = null;
          return;
        }
        onChange(snapToStep(currentVal, min, max, step));
        animFrameRef.current = requestAnimationFrame(glide);
      };
      animFrameRef.current = requestAnimationFrame(glide);
    } else {
      onScrubStateChange?.(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const deltaDir = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const stepMul = mode === 'timeline' ? Math.max(step, 0.5) : step;
    emitValue(value + (deltaDir > 0 ? stepMul : -stepMul));
  };

  const polarOnArc = (angleDeg: number, rOffset = 0) => {
    const rad = (angleDeg * Math.PI) / 180;
    const r = radius + rOffset;
    return {
      x: cx + r * Math.sin(rad),
      y: cy - r * Math.cos(rad),
    };
  };

  const { ticks, renderedMilestones } = useMemo(() => {
    const tickItems: Array<{
      key: string;
      angleDeg: number;
      major: boolean;
      medium: boolean;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      opacity: number;
      nearCenter: boolean;
    }> = [];

    const labelItems: Array<{
      value: number;
      label: string;
      angleDeg: number;
      x: number;
      y: number;
      opacity: number;
      isFocused: boolean;
    }> = [];

    if (mode === 'bounded') {
      const span = Math.max(0.01, max - min);
      const totalTicks = Math.max(20, boundedTickCount);

      for (let i = 0; i <= totalTicks; i++) {
        const tickVal = min + (i / totalTicks) * span;
        const angleDeg = (tickVal - value) * degPerUnit;
        if (Math.abs(angleDeg) > visibleHalfDeg + 4) continue;

        const isMajor = i % 10 === 0;
        const isMedium = !isMajor && i % 5 === 0;
        const innerOff = isMajor ? -18 : isMedium ? -13 : -9;
        const p1 = polarOnArc(angleDeg, 0);
        const p2 = polarOnArc(angleDeg, innerOff);
        const edgeRatio = Math.min(1, Math.abs(angleDeg) / visibleHalfDeg);
        const opacity = Math.max(0.08, 1 - Math.pow(edgeRatio, 2.2));

        tickItems.push({
          key: `bt-${i}`,
          angleDeg,
          major: isMajor,
          medium: isMedium,
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          opacity,
          nearCenter: Math.abs(angleDeg) < 4.5,
        });
      }

      for (const m of milestones) {
        const angleDeg = (m.value - value) * degPerUnit;
        if (Math.abs(angleDeg) > visibleHalfDeg + 8) continue;
        const pt = polarOnArc(angleDeg, isCompact ? -29 : -35);
        const edgeRatio = Math.min(1, Math.abs(angleDeg) / (visibleHalfDeg + 4));
        const opacity = Math.max(0.12, 1 - Math.pow(edgeRatio, 2.1));
        labelItems.push({
          value: m.value,
          label: m.label,
          angleDeg,
          x: pt.x,
          y: pt.y,
          opacity,
          isFocused: Math.abs(m.value - value) <= step * 0.75,
        });
      }
    } else {
      const span = Math.max(1, max - min);
      const majorInterval =
        span <= 45 ? 5 : span <= 150 ? 15 : span <= 420 ? 30 : 60;
      const minorInterval = majorInterval / 5;

      const halfSec = (visibleHalfDeg + 5) / degPerUnit;
      const startSec = Math.max(min, Math.floor((value - halfSec) / minorInterval) * minorInterval);
      const endSec = Math.min(max, Math.ceil((value + halfSec) / minorInterval) * minorInterval);

      const count = Math.min(160, Math.round((endSec - startSec) / minorInterval) + 1);
      for (let idx = 0; idx < count; idx++) {
        const tickSec = Number((startSec + idx * minorInterval).toFixed(2));
        if (tickSec < min - 0.001 || tickSec > max + 0.001) continue;
        const angleDeg = (tickSec - value) * degPerUnit;
        if (Math.abs(angleDeg) > visibleHalfDeg + 3) continue;

        const modMajor = Math.abs(tickSec % majorInterval);
        const isMajor = modMajor < 0.05 || Math.abs(modMajor - majorInterval) < 0.05;
        const innerOff = isMajor ? -16 : -9;
        const p1 = polarOnArc(angleDeg, 0);
        const p2 = polarOnArc(angleDeg, innerOff);
        const edgeRatio = Math.min(1, Math.abs(angleDeg) / visibleHalfDeg);
        const opacity = Math.max(0.08, 1 - Math.pow(edgeRatio, 2.2));

        tickItems.push({
          key: `tt-${tickSec}`,
          angleDeg,
          major: isMajor,
          medium: false,
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          opacity,
          nearCenter: Math.abs(angleDeg) < 4,
        });

        if (isMajor) {
          const pt = polarOnArc(angleDeg, isCompact ? -28 : -34);
          labelItems.push({
            value: tickSec,
            label: formatArabicClock(tickSec),
            angleDeg,
            x: pt.x,
            y: pt.y,
            opacity,
            isFocused: Math.abs(tickSec - value) < minorInterval * 0.65,
          });
        }
      }
    }

    return { ticks: tickItems, renderedMilestones: labelItems };
  }, [
    mode,
    min,
    max,
    step,
    value,
    degPerUnit,
    visibleHalfDeg,
    boundedTickCount,
    milestones,
    isCompact,
    radius,
    cx,
    cy,
  ]);

  const outerLeft = polarOnArc(-visibleHalfDeg - 4, 8);
  const outerRight = polarOnArc(visibleHalfDeg + 4, 8);
  const rimLeft = polarOnArc(-visibleHalfDeg - 2, 0);
  const rimRight = polarOnArc(visibleHalfDeg + 2, 0);
  const innerLeft = polarOnArc(-visibleHalfDeg, isCompact ? -36 : -44);
  const innerRight = polarOnArc(visibleHalfDeg, isCompact ? -36 : -44);

  const sectorPath = `M ${outerLeft.x} ${outerLeft.y} A ${radius + 8} ${radius + 8} 0 0 1 ${outerRight.x} ${outerRight.y} L ${vbWidth} ${vbHeight} L 0 ${vbHeight} Z`;
  const rimArcPath = `M ${rimLeft.x} ${rimLeft.y} A ${radius} ${radius} 0 0 1 ${rimRight.x} ${rimRight.y}`;
  const innerArcPath = `M ${innerLeft.x} ${innerLeft.y} A ${radius - (isCompact ? 36 : 44)} ${radius - (isCompact ? 36 : 44)} 0 0 1 ${innerRight.x} ${innerRight.y}`;

  const uid = useMemo(() => Math.random().toString(36).slice(2, 8), []);

  return (
    <div
      ref={containerRef}
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onWheel={handleWheel}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          emitValue(value + step);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          emitValue(value - step);
        }
      }}
      className="relative w-full select-none touch-none cursor-grab active:cursor-grabbing overflow-hidden rounded-lg bg-[var(--surface-2)]/70 border border-[var(--line)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
    >
      <div className="pt-2.5 px-3 flex flex-col items-center justify-center pointer-events-none relative z-10">
        <div
          className={`inline-flex items-center gap-1.5 rounded-md border transition-transform duration-150 ${
            isDragging
              ? 'scale-105 bg-[var(--primary)] text-[var(--on-primary)] border-[var(--gold)] shadow-md'
              : 'bg-[var(--surface)] text-[var(--primary)] border-[var(--line-strong)] shadow-xs'
          } ${isCompact ? 'px-3 py-1' : 'px-4 py-1.5'}`}
        >
          <span
            className={`font-naskh font-bold tabular-nums leading-none ${
              isCompact ? 'text-sm sm:text-base' : 'text-xl sm:text-2xl'
            }`}
          >
            {formatValue(value)}
          </span>
          {unitLabel && (
            <span
              className={`text-xs font-semibold ${
                isDragging ? 'text-[var(--gold-soft)]' : 'text-[var(--ink-2)]'
              }`}
            >
              {unitLabel}
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto block overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`arcFace-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--surface)" stopOpacity="0.96" />
            <stop offset="100%" stopColor="var(--surface-2)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`arcRim-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--gold)" stopOpacity="0.15" />
            <stop offset="50%" stopColor="var(--gold)" stopOpacity="0.9" />
            <stop offset="100%" stopColor="var(--gold)" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={`edgeFade-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="16%" stopColor="white" stopOpacity="1" />
            <stop offset="84%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id={`arcMask-${uid}`}>
            <rect x="0" y="0" width={vbWidth} height={vbHeight} fill={`url(#edgeFade-${uid})`} />
          </mask>
        </defs>

        <path d={sectorPath} fill={`url(#arcFace-${uid})`} stroke="none" />
        <path
          d={rimArcPath}
          fill="none"
          stroke={`url(#arcRim-${uid})`}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d={innerArcPath}
          fill="none"
          stroke="var(--gold)"
          strokeOpacity="0.28"
          strokeWidth="1.2"
          strokeDasharray="3 5"
        />

        <g mask={`url(#arcMask-${uid})`}>
          {ticks.map((t) => (
            <line
              key={t.key}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={
                t.nearCenter
                  ? 'var(--primary)'
                  : t.major
                    ? 'var(--ink)'
                    : 'var(--ink-2)'
              }
              strokeOpacity={t.opacity}
              strokeWidth={t.major ? '2.1' : t.medium ? '1.5' : '1.15'}
              strokeLinecap="round"
            />
          ))}

          {renderedMilestones.map((m) => (
            <g
              key={`${m.value}-${m.label}`}
              transform={`translate(${m.x}, ${m.y}) rotate(${m.angleDeg})`}
              opacity={m.opacity}
            >
              <text
                x="0"
                y="4"
                textAnchor="middle"
                style={{
                  fill: m.isFocused ? 'var(--primary)' : 'var(--ink-2)',
                }}
                className={`tabular-nums transition-colors ${
                  m.isFocused ? 'font-naskh font-bold text-[12.5px]' : 'font-naskh font-semibold text-xs'
                }`}
              >
                {m.label}
              </text>
            </g>
          ))}
        </g>

        {renderedMilestones.map((m) => (
          <circle
            key={`hit-${m.value}`}
            cx={m.x}
            cy={m.y}
            r={isCompact ? 14 : 18}
            fill="transparent"
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              animateToTarget(m.value);
            }}
          />
        ))}

        <g pointerEvents="none">
          <polygon
            points={`${cx},${rimTopY - 12} ${cx - 4.5},${rimTopY - 17} ${cx + 4.5},${rimTopY - 17}`}
            fill="var(--gold)"
          />
          <line
            x1={cx}
            y1={rimTopY - 11}
            x2={cx}
            y2={rimTopY + (isCompact ? 20 : 25)}
            stroke="var(--primary)"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle
            cx={cx}
            cy={rimTopY}
            r="3.2"
            fill="var(--surface)"
            stroke="var(--primary)"
            strokeWidth="2"
          />
        </g>

        {!isCompact && (
          <text
            x={cx}
            y={vbHeight - 10}
            textAnchor="middle"
            style={{ fill: 'var(--ink-2)' }}
            className="text-xs font-medium"
          >
            اسحب العجلة يمينًا أو يسارًا كعدسة الكاميرا
          </text>
        )}
      </svg>

      {mode === 'bounded' && milestones.length > 0 && !isCompact && (
        <div
          className="px-3 pb-3 pt-1.5 flex flex-wrap items-center justify-center gap-1.5 bg-[var(--surface-2)]/70 border-t border-[var(--line)]"
          dir="rtl"
        >
          {milestones.map((m) => {
            const active = Math.abs(value - m.value) <= step * 0.75;
            return (
              <button
                key={m.label}
                type="button"
                data-arc-milestone="true"
                onClick={() => animateToTarget(m.value)}
                className={`min-h-[36px] px-2.5 py-1 rounded-sm border text-xs font-semibold font-naskh tabular-nums transition active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)] shadow-xs'
                    : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--line)] hover:border-[var(--gold)]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
