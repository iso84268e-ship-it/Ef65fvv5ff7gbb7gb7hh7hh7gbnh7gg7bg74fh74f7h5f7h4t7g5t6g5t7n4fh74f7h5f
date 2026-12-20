import React, { useEffect, useRef, useState } from 'react';
import { Activity, RotateCcw } from 'lucide-react';
import { Button, Sheet, Slider } from '../design/ui';
import { toArabicDigits } from '../utils/arabicNumbers';
import type { DigitsMode } from '../types';

interface SyncCalibrationSheetProps {
  open: boolean;
  onClose: () => void;
  syncOffsetMs: number;
  digitsMode: DigitsMode;
  onSaveOffset: (offsetMs: number) => void;
}

const BEAT_INTERVAL_MS = 900;
const REQUIRED_TAPS = 4;

export const SyncCalibrationSheet: React.FC<SyncCalibrationSheetProps> = ({
  open,
  onClose,
  syncOffsetMs,
  digitsMode,
  onSaveOffset,
}) => {
  const [testing, setTesting] = useState(false);
  const [tapDeltas, setTapDeltas] = useState<number[]>([]);
  const [draftOffset, setDraftOffset] = useState(syncOffsetMs);
  const beatTimesRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraftOffset(syncOffsetMs);
  }, [syncOffsetMs, open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const playClickTone = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
      window.setTimeout(() => ctx.close().catch(() => {}), 150);
    } catch {
      // Ignore WebAudio restrictions
    }
  };

  const stopTest = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setTesting(false);
  };

  const startTest = () => {
    stopTest();
    setTapDeltas([]);
    beatTimesRef.current = [];
    setTesting(true);

    const fireBeat = () => {
      const now = performance.now();
      beatTimesRef.current.push(now);
      playClickTone();
    };

    fireBeat();
    timerRef.current = window.setInterval(fireBeat, BEAT_INTERVAL_MS);
  };

  const handleTap = () => {
    if (!testing || beatTimesRef.current.length === 0) return;
    const now = performance.now();
    // Find nearest beat emitted before or around this tap
    let nearestDelta = 0;
    let bestAbs = Infinity;
    for (const beatAt of beatTimesRef.current) {
      const delta = now - beatAt;
      if (Math.abs(delta) < bestAbs) {
        bestAbs = Math.abs(delta);
        nearestDelta = delta;
      }
    }
    const clampedDelta = Math.max(-500, Math.min(500, Math.round(nearestDelta)));
    const nextTaps = [...tapDeltas, clampedDelta];
    setTapDeltas(nextTaps);

    if (nextTaps.length >= REQUIRED_TAPS) {
      const avg = Math.round(nextTaps.reduce((a, b) => a + b, 0) / nextTaps.length);
      const bounded = Math.max(-500, Math.min(500, avg));
      setDraftOffset(bounded);
      onSaveOffset(bounded);
      stopTest();
    }
  };

  return (
    <Sheet
      open={open}
      onClose={() => {
        stopTest();
        onClose();
      }}
      title="معايرة تزامن سماعة البلوتوث"
    >
      <div className="space-y-4">
        <p className="text-xs text-[var(--ink-2)] leading-relaxed">
          إذا لاحظت تأخرًا بين حركة الإضاءة والصوت عبر سماعات البلوتوث، شغّل النبض واضغط الزر مع كل نغمة مسموعة ({toArabicDigits(REQUIRED_TAPS, digitsMode)} مرات) لضبط التأخير تلقائيًا.
        </p>

        <div className="p-4 rounded-md bg-[var(--surface-2)] border border-[var(--line)] space-y-3 text-center">
          <div className="text-xs text-[var(--ink-2)]">الإزاحة الحالية</div>
          <div className="font-amiri text-2xl font-bold text-[var(--primary)] tabular-nums">
            {toArabicDigits(draftOffset, digitsMode)} مللي ثانية
          </div>

          {!testing ? (
            <Button
              variant="primary"
              fullWidth
              icon={<Activity className="w-4 h-4" />}
              onClick={startTest}
            >
              بدء اختبار النبض الصوتي
            </Button>
          ) : (
            <div className="space-y-2">
              <Button variant="primary" size="lg" fullWidth onClick={handleTap}>
                انقر مع النغمة ({toArabicDigits(tapDeltas.length, digitsMode)} /{' '}
                {toArabicDigits(REQUIRED_TAPS, digitsMode)})
              </Button>
              <Button variant="ghost" size="sm" onClick={stopTest}>
                إيقاف
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
            <span>الضبط اليدوي الدقيق</span>
            <span className="tabular-nums">
              {toArabicDigits(draftOffset, digitsMode)} م.ث
            </span>
          </div>
          <Slider
            min={-500}
            max={500}
            step={10}
            value={draftOffset}
            ariaLabel="إزاحة التزامن الصوتي بالمللي ثانية"
            onChange={(val) => {
              setDraftOffset(val);
              onSaveOffset(val);
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="w-4 h-4" />}
            onClick={() => {
              setDraftOffset(0);
              onSaveOffset(0);
            }}
          >
            إعادة إلى الصفر
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              stopTest();
              onClose();
            }}
          >
            تم
          </Button>
        </div>
      </div>
    </Sheet>
  );
};
