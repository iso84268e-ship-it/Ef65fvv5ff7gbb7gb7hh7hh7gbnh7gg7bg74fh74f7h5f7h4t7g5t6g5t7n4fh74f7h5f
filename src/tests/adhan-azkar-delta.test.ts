import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ADHAN_VOICES,
  LOCAL_AZKAR_AUDIO,
  isFajrOnlyVoice,
  resolveActiveAdhanVoice,
  resolveAdhanVoiceForPrayer,
  resolveLocalAdhanResNameForPrayer,
} from '../data/adhanVoices';
import {
  autoHealSegmentsSequential,
  validateRecitationTiming,
} from '../utils/quranSync';
import { evaluateAppUpdate } from '../services/appUpdateChecker';
import { buildMainActivityJava } from '../../scripts/configure-android-release.mjs';

const root = process.cwd();

describe('Adhan Fajr-only guard, silent Azkar, mistake-tolerant sync & delta updater', () => {
  it('never selects a Fajr-only voice («الصلاة خير من النوم») for Dhuhr, Asr, Maghrib, or Isha', () => {
    const defaultVoice = resolveActiveAdhanVoice(DEFAULT_ADHAN_VOICES, null);
    expect(isFajrOnlyVoice(defaultVoice)).toBe(false);

    for (const prayer of ['dhuhr', 'asr', 'maghrib', 'isha']) {
      // Even if user explicitly picked alafasy_fajr globally or per-prayer!
      const v1 = resolveAdhanVoiceForPrayer(DEFAULT_ADHAN_VOICES, 'alafasy_fajr', prayer);
      expect(isFajrOnlyVoice(v1)).toBe(false);

      const v2 = resolveAdhanVoiceForPrayer(DEFAULT_ADHAN_VOICES, 'makkah_fajr', prayer, {
        [prayer]: 'alafasy_fajr',
      });
      expect(isFajrOnlyVoice(v2)).toBe(false);

      const res = resolveLocalAdhanResNameForPrayer(
        DEFAULT_ADHAN_VOICES.find((v) => v.id === 'alafasy_fajr'),
        prayer
      );
      expect(res.includes('fajr')).toBe(false);
    }

    // Fajr itself CAN use Fajr voice
    const fajrVoice = resolveAdhanVoiceForPrayer(DEFAULT_ADHAN_VOICES, 'alafasy_fajr', 'fajr');
    expect(fajrVoice.id).toBe('alafasy_fajr');
    expect(resolveLocalAdhanResNameForPrayer(fajrVoice, 'fajr')).toBe('adhan_alafasy_fajr');
  });

  it('removes spoken audio clips from all Azkar notifications', () => {
    for (const clip of Object.values(LOCAL_AZKAR_AUDIO)) {
      expect(clip.resName).toBe('');
      expect(clip.audioUrl).toBe('');
    }
    const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(appSrc).not.toContain("id: 'azkar_evening'");
    expect(appSrc).not.toContain('playLocalClip(');

    const svcJava = fs.readFileSync(path.join(root, 'scripts/android-native/AdhanPlaybackService.java'), 'utf8');
    expect(svcJava).toContain('if ("azkar".equals(kind))');
    expect(svcJava).not.toContain('adhan_alafasy_fajr');
    expect(svcJava).not.toContain('azkar_evening');
  });

  it('allows skipped/repeated ayahs and small overlaps as warnings and auto-heals sequentially', () => {
    const timing = {
      version: 3 as const,
      recitationId: 'r1',
      surahNumber: 1,
      quranVersion: 'hafs-kufi-uthmani-1.0.0',
      timingMode: 'verse' as const,
      source: 'manual' as const,
      confidenceAvg: 0.9,
      updatedAt: Date.now(),
      segments: [
        { id: 's1', kind: 'ayah' as const, ayahNumber: 1, startMs: 0, endMs: 4000, confidence: 0.95, source: 'manual' as const },
        // Small 400ms overlap & repeated ayah 1 (mistake-tolerant!)
        { id: 's2', kind: 'ayah' as const, ayahNumber: 1, startMs: 3600, endMs: 7000, confidence: 0.95, source: 'manual' as const },
      ],
    };

    const res = validateRecitationTiming(timing, 7, 10000);
    expect(res.valid).toBe(false);

    const healed = autoHealSegmentsSequential(timing.segments, 10000);
    expect(healed[1].startMs).toBeGreaterThanOrEqual(healed[0].endMs);

    const healedRes = validateRecitationTiming({ ...timing, segments: healed }, 7, 10000);
    expect(healedRes.valid).toBe(true);
    expect(healedRes.errors).toEqual([]);
  });

  it('prefers lightweight ~3-4 MB delta update over full APK when native version is compatible', () => {
    const current = {
      nativeVersionCode: 1005,
      nativeVersionName: '1.0.1',
      otaVersionCode: 0,
      otaVersionName: '',
      effectiveVersionCode: 1005,
      effectiveVersionName: '1.0.1',
    };
    const manifest = {
      schemaVersion: 1,
      appId: 'com.islamramadan.fareedhussein',
      versionName: '1.0.2',
      versionCode: 1008,
      minNativeVersionCode: 1001,
      builtAt: '2026-12-23T00:00:00.000Z',
      updateStrategy: {
        deltaUiOnly: {
          artifact: 'FareedHusseinQuran-delta-web.zip',
          estimatedBytes: 3_400_000,
          sha256: 'abc123',
        },
        fullNativeApk: {
          artifact: 'FareedHusseinQuran.apk',
          sizeBytes: 38_000_000,
        },
      },
    };

    const evalDelta = evaluateAppUpdate(current, manifest);
    expect(evalDelta.status).toBe('delta_available');
    expect(evalDelta.deltaBytes).toBe(3_400_000);

    const evalNative = evaluateAppUpdate(current, { ...manifest, minNativeVersionCode: 1007 });
    expect(evalNative.status).toBe('full_apk_required');

    const evalSame = evaluateAppUpdate({ ...current, effectiveVersionCode: 1008 }, manifest);
    expect(evalSame.status).toBe('up_to_date');

    expect(fs.existsSync(path.join(root, 'scripts/android-native/DeltaUpdatePlugin.java'))).toBe(true);
    expect(buildMainActivityJava()).toContain('registerPlugin(DeltaUpdatePlugin.class);');
    expect(buildMainActivityJava()).toContain('DeltaUpdatePlugin.getActiveOtaPathIfValid');
  });
});
