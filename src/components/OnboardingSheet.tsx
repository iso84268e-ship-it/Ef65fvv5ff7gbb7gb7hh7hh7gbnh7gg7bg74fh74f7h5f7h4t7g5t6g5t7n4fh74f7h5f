import React, { useState } from 'react';
import { Bell, BookOpen, Headphones, Check } from 'lucide-react';
import { Button, Sheet } from '../design/ui';
import { getResolvedPrayerTimesFromPrefs } from '../services/prayerTimes';
import { requestAndSchedulePrayerNotifications } from '../platform';
import type { SettingsState } from '../types';

interface OnboardingSheetProps {
  open: boolean;
  settings: SettingsState;
  onUpdateSettings: (partial: Partial<SettingsState>) => void;
  onClose: () => void;
}

const STEPS = [
  {
    icon: BookOpen,
    title: 'سكينةُ التلاوة والمصحف',
    description:
      'استمع إلى تلاوات القارئ فريد حسين برواية حفص عن عاصم، واقرأ المصحف الشريف مع تتبّع الآيات، حتى دون اتصال بالإنترنت.',
  },
  {
    icon: Headphones,
    title: 'الاستماع المتواصل والتدبّر',
    description:
      'احفظ السور على جهازك، وضع علامات متعددة، واستفد من مؤقت النوم وتكرار المقاطع للحفظ والمراجعة.',
  },
  {
    icon: Bell,
    title: 'مواقيت الصلاة والأذكار',
    description:
      'يمكنك تفعيل تنبيهات الأذان وأذكار الصباح والمساء الآن أو لاحقًا من الإعدادات. في المتصفح تعمل التنبيهات أثناء بقاء الصفحة مفتوحة، وعلى الهاتف تعمل محليًا حتى في الخلفية.',
  },
] as const;

export const OnboardingSheet: React.FC<OnboardingSheetProps> = ({
  open,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [notifGranted, setNotifGranted] = useState(false);

  const finish = () => {
    onUpdateSettings({ onboardingCompleted: true });
    onClose();
  };

  const handleEnableNotifications = async () => {
    const { prefs, prayerTimes } = getResolvedPrayerTimesFromPrefs(settings.digitsMode);
    const result = await requestAndSchedulePrayerNotifications({
      enabledPrayers: prefs.enabledPrayers,
      prayerTimes,
      azkarMorning: true,
      azkarEvening: true,
    });
    setNotifFeedback(result.message);
    if (result.granted) {
      setNotifGranted(true);
      onUpdateSettings({
        notifAdhan: true,
        notifAzkarMorning: true,
        notifAzkarEvening: true,
      });
    }
  };

  const step = STEPS[stepIndex];
  const Icon = step.icon;
  const isLast = stepIndex === STEPS.length - 1;

  return (
    <Sheet
      open={open}
      onClose={finish}
      title="مرحبًا بك في تطبيق القارئ فريد حسين"
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={finish}>
            تخطي
          </Button>
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              >
                السابق
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => (isLast ? finish() : setStepIndex((i) => i + 1))}
            >
              {isLast ? 'ابدأ التلاوة' : 'التالي'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col items-center text-center space-y-4 py-2">
        <div className="w-14 h-14 rounded-md bg-[var(--primary-tint)] text-[var(--primary)] border border-[var(--line-strong)] flex items-center justify-center">
          <Icon className="w-7 h-7" />
        </div>

        <div className="space-y-2 max-w-sm">
          <h3 className="font-amiri text-xl font-bold text-[var(--ink)]">
            {step.title}
          </h3>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            {step.description}
          </p>
        </div>

        {isLast && (
          <div className="w-full max-w-sm space-y-2 pt-1">
            <Button
              variant={notifGranted ? 'secondary' : 'primary'}
              fullWidth
              icon={notifGranted ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              onClick={handleEnableNotifications}
            >
              {notifGranted ? 'تم تفعيل التنبيهات' : 'السماح بالإشعارات الآن'}
            </Button>
            {notifFeedback && (
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                {notifFeedback}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-2" aria-label="تقدم التهيئة">
          {STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              aria-label={`الخطوة ${idx + 1}`}
              onClick={() => setStepIndex(idx)}
              className={`h-2 rounded-full transition-all duration-150 cursor-pointer ${
                idx === stepIndex
                  ? 'w-7 bg-[var(--primary)]'
                  : 'w-2 bg-[var(--line-strong)]'
              }`}
            />
          ))}
        </div>
      </div>
    </Sheet>
  );
};
