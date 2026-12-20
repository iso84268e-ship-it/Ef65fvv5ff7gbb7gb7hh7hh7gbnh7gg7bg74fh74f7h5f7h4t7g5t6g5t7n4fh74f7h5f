import React, { useEffect, useState } from 'react';
import { AlarmClock, BatteryCharging, Bell, Check, MapPin } from 'lucide-react';
import { Button, Sheet } from '../design/ui';
import {
  getNotificationPermissionState,
  planRollingNotifications,
} from '../services/notificationPlanner';
import { loadStoredPrayerPrefs } from '../services/prayerTimes';
import {
  getLocationPermissionState,
  requestAndSaveCurrentLocation,
} from '../services/permissions';
import {
  getNativeAlarmPermissions,
  isAndroidNative,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  openNativeLocationSettings,
  type NativeAlarmPermissions,
} from '../services/nativeAdhan';
import type { SettingsState } from '../types';

export interface NotificationPromptSheetProps {
  open: boolean;
  onUpdateSettings: (partial: Partial<SettingsState>) => void;
  onDismiss: (cooldownDays?: number) => void;
  onFeedback?: (message: string, tone: 'success' | 'warning' | 'info') => void;
}

export const NotificationPromptSheet: React.FC<NotificationPromptSheetProps> = ({
  open,
  onUpdateSettings,
  onDismiss,
  onFeedback,
}) => {
  const [notifBusy, setNotifBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [notifGranted, setNotifGranted] = useState(false);
  const [locGranted, setLocGranted] = useState(false);
  const [nativePerms, setNativePerms] = useState<NativeAlarmPermissions | null>(null);

  const isAndroid = isAndroidNative();

  const refreshStates = async () => {
    const [nState, lState, aPerms] = await Promise.all([
      getNotificationPermissionState(),
      getLocationPermissionState(),
      isAndroid ? getNativeAlarmPermissions() : Promise.resolve(null),
    ]);
    setNotifGranted(nState === 'granted');
    setLocGranted(lState === 'granted');
    setNativePerms(aPerms);
  };

  useEffect(() => {
    if (open) {
      void refreshStates();
    }
  }, [open]);

  const handleAllowLocation = async () => {
    setLocBusy(true);
    try {
      const res = await requestAndSaveCurrentLocation();
      if (res.granted) {
        setLocGranted(true);
        onFeedback?.(res.message, 'success');
      } else {
        onFeedback?.(res.message, 'warning');
      }
      await refreshStates();
    } finally {
      setLocBusy(false);
    }
  };

  const handleAllowNotifications = async () => {
    setNotifBusy(true);
    try {
      const prefs = loadStoredPrayerPrefs();
      const result = await planRollingNotifications({
        enabledPrayers: prefs.enabledPrayers,
        azkarMorning: true,
        azkarEvening: true,
      });
      if (result.granted) {
        setNotifGranted(true);
        onUpdateSettings({
          notifAdhan: true,
          notifAzkarMorning: true,
          notifAzkarEvening: true,
        });
        onFeedback?.(result.message, 'success');
      } else {
        onFeedback?.(result.message, 'warning');
      }
    } catch {
      onFeedback?.('تعذر طلب إذن الإشعارات حاليًا.', 'warning');
    } finally {
      setNotifBusy(false);
    }
  };

  const allCoreGranted = locGranted && notifGranted;

  return (
    <Sheet
      open={open}
      onClose={() => onDismiss(allCoreGranted ? 0 : 3)}
      title="أذونات الموقع والتنبيهات"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            variant={allCoreGranted ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => onDismiss(allCoreGranted ? 0 : 3)}
          >
            {allCoreGranted ? 'تم، متابعة' : 'ليس الآن'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 py-1">
        <p className="text-xs text-[var(--ink-2)] leading-relaxed">
          يطلب التطبيق الأذونات الضرورية فقط لحساب مواقيت الصلاة والقبلة بدقة وتشغيل الأذان والأذكار في وقتها.
        </p>

        {/* Location Permission */}
        <div className="rounded-md bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2.5">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold text-[var(--ink)]">الموقع الجغرافي</p>
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                لتحديد مدينتك وحساب مواقيت الصلاة واتجاه القبلة بدقة.
              </p>
            </div>
          </div>
          <Button
            variant={locGranted ? 'secondary' : 'primary'}
            size="sm"
            fullWidth
            loading={locBusy}
            disabled={locGranted}
            icon={locGranted ? <Check className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            onClick={handleAllowLocation}
          >
            {locGranted ? 'تم السماح بالموقع' : 'السماح بتحديد الموقع'}
          </Button>
          {isAndroid && nativePerms && nativePerms.isLocationEnabled === false && (
            <Button
              variant="ghost"
              size="sm"
              fullWidth
              onClick={() => {
                void openNativeLocationSettings();
                window.setTimeout(() => void refreshStates(), 1500);
              }}
            >
              تفعيل مفتاح الموقع (GPS) في الجهاز
            </Button>
          )}
        </div>

        {/* Notifications Permission */}
        <div className="rounded-md bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2.5">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold text-[var(--ink)]">الإشعارات والأذان</p>
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                لتنبيهك بمواقيت الصلاة وأذكار الصباح والمساء والتلاوات الجديدة.
              </p>
            </div>
          </div>
          <Button
            variant={notifGranted ? 'secondary' : 'primary'}
            size="sm"
            fullWidth
            loading={notifBusy}
            disabled={notifGranted}
            icon={notifGranted ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            onClick={handleAllowNotifications}
          >
            {notifGranted ? 'تم تفعيل الإشعارات' : 'السماح بالإشعارات'}
          </Button>
        </div>

        {/* Android-only Exact Alarm & Battery Exemption */}
        {isAndroid && nativePerms && !nativePerms.canScheduleExactAlarms && (
          <div className="rounded-md bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
                <AlarmClock className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold text-[var(--ink)]">المنبّه الدقيق (أندرويد)</p>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  ليصدح الأذان في الثانية المحددة حتى والتطبيق مغلق.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => {
                void openExactAlarmSettings();
                window.setTimeout(() => void refreshStates(), 1500);
              }}
            >
              فتح إعداد المنبّه الدقيق
            </Button>
          </div>
        )}

        {isAndroid && nativePerms && !nativePerms.ignoringBatteryOptimizations && (
          <div className="rounded-md bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
                <BatteryCharging className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold text-[var(--ink)]">العمل في الخلفية</p>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                  استثنِ التطبيق من تحسين البطارية كي لا يتأخر الأذان أو يُوقف.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => {
                void openBatteryOptimizationSettings();
                window.setTimeout(() => void refreshStates(), 1500);
              }}
            >
              استثناء من قيود البطارية
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
};
