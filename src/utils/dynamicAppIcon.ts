let activeManifestBlobUrl: string | null = null;

function isUsableIconUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return /^(https?:\/\/|data:image\/|\/|\.\/)/i.test(trimmed);
}

function resolveAbsoluteIconUrl(url: string): string {
  if (/^(https?:\/\/|data:image\/)/i.test(url)) return url;
  if (typeof window === 'undefined') return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

/**
 * Preserves the high-resolution static app icons (favicon, apple-touch-icon,
 * manifest icons) generated from the brand emblem instead of replacing them
 * at runtime with a cropped/low-resolution portrait photograph.
 */
export function syncDynamicAppIcon(avatarUrl?: string | null, _appName = 'القارئ فريد حسين', forceCustomIcon = false): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  // Always release any stale dynamic manifest blob so the crisp static manifest stays active
  if (!forceCustomIcon) {
    if (activeManifestBlobUrl) {
      URL.revokeObjectURL(activeManifestBlobUrl);
      activeManifestBlobUrl = null;
    }
    return;
  }

  if (!isUsableIconUrl(avatarUrl)) return;
  const absUrl = resolveAbsoluteIconUrl(avatarUrl);
  const iconType = absUrl.startsWith('data:image/png') || /\.png(\?|$)/i.test(absUrl)
    ? 'image/png'
    : absUrl.startsWith('data:image/jpeg') || /\.(jpe?g)(\?|$)/i.test(absUrl)
      ? 'image/jpeg'
      : 'image/webp';

  const ogImg = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
  if (ogImg) ogImg.content = absUrl;

  const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"][sizes="32x32"]');
  iconLinks.forEach((link) => {
    link.href = absUrl;
    if (link.type) link.type = iconType;
  });
}

