import React, { useEffect, useState } from 'react';

interface ReciterPortraitProps {
  src?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'hero';
  fadeToSurface?: boolean;
  fadeTarget?: 'canvas' | 'surface';
  className?: string;
  imgClassName?: string;
  focalPoint?: { x: number; y: number };
}

export const ReciterPortrait: React.FC<ReciterPortraitProps> = ({
  src,
  alt = 'القارئ فريد حسين',
  size = 'md',
  fadeToSurface = false,
  fadeTarget = 'canvas',
  className = '',
  imgClassName = '',
  focalPoint = { x: 50, y: 20 },
}) => {
  const [remoteFailed, setRemoteFailed] = useState(false);
  const [localFailed, setLocalFailed] = useState(false);

  useEffect(() => {
    setRemoteFailed(false);
    setLocalFailed(false);
  }, [src]);

  const isCustomRemote = Boolean(
    src && /^(https?:\/\/|data:image\/|blob:)/i.test(src) && !remoteFailed
  );
  const preferredDim = size === 'hero' ? '1024' : size === 'md' ? '512' : '256';
  const base = import.meta.env.BASE_URL || '/';
  const avifSrc = `${base}assets/images/reciter-portrait-${preferredDim}.avif`;
  const webpSrc = `${base}assets/images/reciter-portrait-${preferredDim}.webp`;
  const jpgSrc = `${base}assets/images/reciter-portrait-512.jpg`;

  const objectPos = `${focalPoint.x}% ${focalPoint.y}%`;

  if (localFailed) {
    return (
      <div
        className={`flex items-center justify-center bg-[var(--surface-2)] text-[var(--primary)] ${className}`}
        aria-label={alt}
      >
        <svg viewBox="0 0 64 64" className="w-1/2 h-1/2" fill="none" aria-hidden="true">
          <circle cx="32" cy="24" r="10" stroke="currentColor" strokeWidth="2.5" />
          <path d="M14 52C17 42 24 38 32 38C40 38 47 42 50 52" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  const sideFadeClass =
    fadeTarget === 'surface' ? 'portrait-surface-side-fade' : 'portrait-side-fade';
  const bottomFadeClass =
    fadeTarget === 'surface' ? 'portrait-surface-fade' : 'portrait-theme-fade';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {isCustomRemote ? (
        <img
          src={src}
          alt={alt}
          loading={size === 'hero' ? 'eager' : 'lazy'}
          decoding="async"
          style={{ objectPosition: objectPos }}
          onError={() => setRemoteFailed(true)}
          className={`w-full h-full object-cover ${imgClassName}`}
        />
      ) : (
        <picture className="block w-full h-full">
          <source srcSet={avifSrc} type="image/avif" />
          <source srcSet={webpSrc} type="image/webp" />
          <img
            src={jpgSrc}
            alt={alt}
            loading={size === 'hero' ? 'eager' : 'lazy'}
            decoding="async"
            style={{ objectPosition: objectPos }}
            onError={() => setLocalFailed(true)}
            className={`w-full h-full object-cover ${imgClassName}`}
          />
        </picture>
      )}

      {fadeToSurface && (
        <>
          <div className={`pointer-events-none absolute inset-0 ${sideFadeClass}`} />
          <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-3/5 ${bottomFadeClass}`} />
        </>
      )}
    </div>
  );
};
