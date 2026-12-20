import React, { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { isNativePlatform } from '../platform';
import { Button, ListRow, Sheet } from '../design/ui';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (isNativePlatform()) {
      setIsInstalled(true);
      return;
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallRow: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  return (
    <>
      <ListRow
        title="تثبيت التطبيق على جهازك (PWA)"
        subtitle={
          isInstallable
            ? 'تشغيل فوري من الشاشة الرئيسية مع عمل المصحف والتلاوات دون إنترنت'
            : 'إضافة التطبيق إلى الشاشة الرئيسية في متصفح Safari'
        }
        leading={<Smartphone className="w-5 h-5 text-[var(--primary)]" />}
        onClick={() => {
          if (isInstallable) {
            install().catch(() => {});
          } else {
            setShowIOSGuide(true);
          }
        }}
        trailing={
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
            <Download className="w-4 h-4" />
            <span>تثبيت</span>
          </span>
        }
      />

      <Sheet
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="تثبيت التطبيق على iPhone / iPad"
        footer={
          <Button variant="primary" fullWidth onClick={() => setShowIOSGuide(false)}>
            حسنًا، فهمت
          </Button>
        }
      >
        <div className="space-y-3 text-sm text-[var(--ink)] leading-relaxed">
          <p>١. اضغط على زر «مشاركة» (Share) أسفل شاشة متصفح Safari.</p>
          <p>٢. مرّر للأسفل واختر «إضافة إلى الصفحة الرئيسية» (Add to Home Screen).</p>
          <p>٣. اضغط «إضافة» ليظهر تطبيق القارئ فريد حسين على جهازك.</p>
        </div>
      </Sheet>
    </>
  );
};
