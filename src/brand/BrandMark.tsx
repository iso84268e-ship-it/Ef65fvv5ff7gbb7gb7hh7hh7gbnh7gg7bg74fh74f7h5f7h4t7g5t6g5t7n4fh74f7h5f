import React, { useId } from 'react';

export interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  framed?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<BrandMarkProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-14 h-14',
  lg: 'w-24 h-24',
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  className = '',
  framed = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `bm-bg-${uid}`;
  const glowId = `bm-glow-${uid}`;
  const goldId = `bm-gold-${uid}`;

  return (
    <svg
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} ${className}`}
    >
      <defs>
        <linearGradient id={bgId} x1="16" y1="8" x2="112" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--primary)" />
          <stop offset="100%" stopColor="var(--primary-deep)" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="38%" r="58%">
          <stop offset="0%" stopColor="var(--gold-soft)" stopOpacity="0.28" />
          <stop offset="60%" stopColor="var(--primary)" stopOpacity="0.06" />
          <stop offset="100%" stopColor="var(--primary-deep)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={goldId} x1="36" y1="18" x2="92" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={framed ? '#F7E7B4' : 'var(--gold)'} />
          <stop offset="50%" stopColor={framed ? '#E0BA62' : 'var(--gold)'} />
          <stop offset="100%" stopColor={framed ? '#B58524' : 'var(--primary)'} />
        </linearGradient>
      </defs>

      {framed && (
        <>
          <rect width="128" height="128" rx="30" fill={`url(#${bgId})`} />
          <rect width="128" height="128" rx="30" fill={`url(#${glowId})`} />
          <rect
            x="4.5"
            y="4.5"
            width="119"
            height="119"
            rx="26"
            stroke={`url(#${goldId})`}
            strokeOpacity="0.26"
            strokeWidth="1.5"
          />
        </>
      )}

      {/* Subtle 8-pointed Rub el Hizb geometric halo */}
      <g transform="translate(64 60)" opacity={framed ? '0.2' : '0.16'}>
        <rect
          x="-32"
          y="-32"
          width="64"
          height="64"
          rx="4"
          stroke={`url(#${goldId})`}
          strokeWidth="1.8"
        />
        <rect
          x="-32"
          y="-32"
          width="64"
          height="64"
          rx="4"
          transform="rotate(45)"
          stroke={`url(#${goldId})`}
          strokeWidth="1.8"
        />
      </g>

      {/* Outer Mihrab Sanctuary Arch */}
      <path
        d="M29 103 V58 C29 37.5 44.5 25 64 17.5 C83.5 25 99 37.5 99 58 V103 C99 104.66 97.66 106 96 106 H32 C30.34 106 29 104.66 29 103 Z"
        fill={framed ? 'rgba(6, 42, 34, 0.5)' : 'var(--primary-tint)'}
        stroke={`url(#${goldId})`}
        strokeWidth="4.2"
        strokeLinejoin="round"
      />

      {/* Inner filigree arch */}
      <path
        d="M36 100 V59 C36 42 48.5 31.5 64 25 C79.5 31.5 92 42 92 59 V100"
        stroke={`url(#${goldId})`}
        strokeOpacity="0.45"
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Apex Crescent & Star finial */}
      <circle cx="64" cy="39" r="6.5" stroke={`url(#${goldId})`} strokeWidth="2.1" opacity="0.95" />
      <path d="M64 31.5 L66.3 36.2 L71 38.5 L66.3 40.8 L64 45.5 L61.7 40.8 L57 38.5 L61.7 36.2 Z" fill={`url(#${goldId})`} />

      {/* Five harmonic gilded acoustic recitation bars */}
      <rect x="44.5" y="68" width="4.4" height="16" rx="2.2" fill={`url(#${goldId})`} opacity="0.82" />
      <rect x="53.1" y="60" width="4.8" height="28" rx="2.4" fill={`url(#${goldId})`} opacity="0.94" />
      <rect x="61.5" y="52" width="5.2" height="40" rx="2.6" fill={`url(#${goldId})`} />
      <rect x="70.1" y="60" width="4.8" height="28" rx="2.4" fill={`url(#${goldId})`} opacity="0.94" />
      <rect x="79.1" y="68" width="4.4" height="16" rx="2.2" fill={`url(#${goldId})`} opacity="0.82" />

      {/* Grounded sanctuary base threshold */}
      <rect x="38" y="96.5" width="52" height="2.6" rx="1.3" fill={`url(#${goldId})`} opacity="0.6" />
    </svg>
  );
};
