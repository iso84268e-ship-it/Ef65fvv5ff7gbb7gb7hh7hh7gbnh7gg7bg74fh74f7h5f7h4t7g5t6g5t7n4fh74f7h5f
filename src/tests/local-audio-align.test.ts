import { describe, expect, it } from 'vitest';
import {
  analyzePcmAndAlign,
  detectSurahFromFilename,
} from '../utils/localAudioAlign';
import { validateRecitationTiming } from '../utils/quranSync';
import type { QuranVerse } from '../types';

function makeSyntheticRecitationPcm(opts: {
  sampleRate: number;
  segments: Array<{ durationSec: number; amp: number }>;
}): { samples: Float32Array; durationMs: number } {
  const totalSamples = opts.segments.reduce(
    (sum, s) => sum + Math.round(s.durationSec * opts.sampleRate),
    0
  );
  const samples = new Float32Array(totalSamples);
  let cursor = 0;
  for (const seg of opts.segments) {
    const len = Math.round(seg.durationSec * opts.sampleRate);
    for (let i = 0; i < len; i++) {
      // Pseudo-voice carrier wave at 220Hz + harmonic
      const t = (cursor + i) / opts.sampleRate;
      samples[cursor + i] = seg.amp * (0.7 * Math.sin(2 * Math.PI * 220 * t) + 0.3 * Math.sin(2 * Math.PI * 440 * t));
    }
    cursor += len;
  }
  return {
    samples,
    durationMs: Math.round((totalSamples / opts.sampleRate) * 1000),
  };
}

const SAMPLE_VERSES: QuranVerse[] = [
  { id: 1, text: 'قُلْ هُوَ اللَّهُ أَحَدٌ', page: 604, juz: 30, hizbQuarter: 240, sajdah: false, words: ['قُلْ', 'هُوَ', 'اللَّهُ', 'أَحَدٌ'] },
  { id: 2, text: 'اللَّهُ الصَّمَدُ', page: 604, juz: 30, hizbQuarter: 240, sajdah: false, words: ['اللَّهُ', 'الصَّمَدُ'] },
  { id: 3, text: 'لَمْ يَلِدْ وَلَمْ يُولَدْ', page: 604, juz: 30, hizbQuarter: 240, sajdah: false, words: ['لَمْ', 'يَلِدْ', 'وَلَمْ', 'يُولَدْ'] },
];

describe('Local Pre-Upload Sync Alignment Utilities', () => {
  it('detects surah numbers from Arabic, English, and numeric filenames', () => {
    expect(detectSurahFromFilename('سورة الإنسان.mp3')).toBe(76);
    expect(detectSurahFromFilename('076.mp3')).toBe(76);
    expect(detectSurahFromFilename('surah-018-hq.m4a')).toBe(18);
    expect(detectSurahFromFilename('Al-Kahf-Fareed.mp3')).toBe(18);
    expect(detectSurahFromFilename('سورة الفاتحة.wav')).toBe(1);
    expect(detectSurahFromFilename('recording-2026.mp3')).toBeNull();
  });

  it('detects breath pauses and produces valid monotonic timing with word timings', () => {
    const sampleRate = 8000;
    const { samples, durationMs } = makeSyntheticRecitationPcm({
      sampleRate,
      segments: [
        { durationSec: 0.4, amp: 0.002 }, // leading silence
        { durationSec: 2.2, amp: 0.35 },  // ayah 1
        { durationSec: 0.5, amp: 0.003 }, // pause 1 (~2.85s)
        { durationSec: 1.5, amp: 0.35 },  // ayah 2
        { durationSec: 0.5, amp: 0.003 }, // pause 2 (~4.85s)
        { durationSec: 2.4, amp: 0.35 },  // ayah 3
        { durationSec: 0.4, amp: 0.002 }, // trailing silence
      ],
    });

    const result = analyzePcmAndAlign({
      recitationId: 'test-112',
      surahNumber: 112,
      samples,
      sampleRate,
      durationMs,
      verses: SAMPLE_VERSES,
      hasBasmalahHeader: false,
    });

    expect(result.valleys.length).toBeGreaterThanOrEqual(2);
    expect(result.snappedBoundaries).toBe(2);
    expect(result.timing.timingMode).toBe('word');
    expect(result.timing.segments.length).toBe(3);

    const validation = validateRecitationTiming(result.timing, 3, durationMs);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toHaveLength(0);
    expect(result.timing.segments[0].words?.length).toBe(4);
  });

  it('adapts threshold for loud reverb-heavy studio masters', () => {
    const sampleRate = 8000;
    // Active signal at ~0.55 amp (-5 dB) with reverb pauses at ~0.08 amp (-22 dB)
    const { samples, durationMs } = makeSyntheticRecitationPcm({
      sampleRate,
      segments: [
        { durationSec: 2.0, amp: 0.55 },
        { durationSec: 0.45, amp: 0.08 }, // well above hardcoded -36 dB!
        { durationSec: 1.5, amp: 0.55 },
        { durationSec: 0.45, amp: 0.08 },
        { durationSec: 2.0, amp: 0.55 },
      ],
    });

    const result = analyzePcmAndAlign({
      recitationId: 'studio-master',
      surahNumber: 112,
      samples,
      sampleRate,
      durationMs,
      verses: SAMPLE_VERSES,
      hasBasmalahHeader: false,
    });

    expect(result.valleys.length).toBeGreaterThanOrEqual(2);
    expect(result.snappedBoundaries).toBe(2);
    expect(validateRecitationTiming(result.timing, 3, durationMs).valid).toBe(true);
  });
});
