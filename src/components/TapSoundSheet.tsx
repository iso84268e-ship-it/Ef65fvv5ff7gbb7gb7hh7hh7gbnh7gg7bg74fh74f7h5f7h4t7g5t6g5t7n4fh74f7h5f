import React from 'react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import type { SettingsState, TapSoundProfile } from '../types';
import { TAP_SOUND_PROFILES, tapSoundEngine } from '../services/tapSoundEngine';
import { triggerHaptic } from '../platform';
import { Sheet, Slider, Surface, Switch } from '../design/ui';
import { toArabicDigits } from '../utils/arabicNumbers';

interface TapSoundSheetProps {
  open: boolean;
  onClose: () => void;
  settings: SettingsState;
  onUpdateSettings: (partial: Partial<SettingsState>) => void;
}

export const TapSoundSheet: React.FC<TapSoundSheetProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  const activeProfile: TapSoundProfile = settings.masbahaSoundProfile || 'wood_bead';
  const activeVolume = settings.masbahaSoundVolume ?? 0.75;

  const handleSelectProfile = (id: TapSoundProfile) => {
    onUpdateSettings({
      masbahaSoundProfile: id,
      masbahaSoundEnabled: true,
    });
    tapSoundEngine.playTap(id, activeVolume);
    triggerHaptic('light', settings.hapticsEnabled);
  };

  return (
    <Sheet open={open} onClose={onClose} title="أصوات المسبحة واللمس">
      <div className="space-y-4">
        <Surface variant="inset" padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {settings.masbahaSoundEnabled ? (
                <Volume2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
              )}
              <span className="text-sm font-semibold text-[var(--ink)]">
                تفعيل صوت النقر
              </span>
            </div>
            <Switch
              checked={settings.masbahaSoundEnabled}
              onChange={(checked) => {
                onUpdateSettings({ masbahaSoundEnabled: checked });
                if (checked) {
                  tapSoundEngine.playTap(activeProfile, activeVolume);
                }
              }}
              ariaLabel="تفعيل صوت النقر"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
            <span className="text-sm font-semibold text-[var(--ink)]">
              اهتزاز لمسي خفيف
            </span>
            <Switch
              checked={settings.hapticsEnabled}
              onChange={(checked) => {
                onUpdateSettings({ hapticsEnabled: checked });
                if (checked) triggerHaptic('light', true);
              }}
              ariaLabel="تفعيل الاهتزاز"
            />
          </div>

          {settings.masbahaSoundEnabled && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--line)]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ink-2)]">مستوى الصوت</span>
                <span className="font-semibold text-[var(--primary)] tabular-nums">
                  {toArabicDigits(Math.round(activeVolume * 100), settings.digitsMode)}%
                </span>
              </div>
              <Slider
                ariaLabel="مستوى صوت المسبحة"
                min={0.1}
                max={1}
                step={0.05}
                value={activeVolume}
                onChange={(val) => {
                  onUpdateSettings({ masbahaSoundVolume: val });
                }}
              />
            </div>
          )}
        </Surface>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[var(--ink-2)] px-1">
            اختر خامة الصوت (اضغط للاستماع والمعاينة):
          </p>
          <div className="space-y-2">
            {TAP_SOUND_PROFILES.map((item) => {
              const selected = activeProfile === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectProfile(item.id)}
                  className={`w-full min-h-[56px] px-3.5 py-2.5 rounded-md border text-start flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)]'
                      : 'bg-[var(--surface)] border-[var(--line)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold ${
                        selected ? 'text-[var(--primary)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {item.label}
                    </div>
                    <div className="text-xs text-[var(--ink-2)] mt-0.5 leading-snug">
                      {item.description}
                    </div>
                  </div>
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    {selected ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Sheet>
  );
};
