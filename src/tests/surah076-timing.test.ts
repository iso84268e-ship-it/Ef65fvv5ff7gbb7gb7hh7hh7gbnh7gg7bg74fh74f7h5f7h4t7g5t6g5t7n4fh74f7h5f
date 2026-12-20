import { describe, expect, it } from 'vitest';
import {
  SURAH_076_SHA256,
  SURAH_076_VERIFIED_TIMING,
} from '../data/surah076Timing';
import { BUNDLED_RECITATIONS, mergeRecitations } from '../data/bundledRecitations';
import {
  findActiveTimingPosition,
  validateRecitationTiming,
} from '../utils/quranSync';

describe('Surah Al-Insan (76) acoustically verified timing', () => {
  it('passes strict Timing v3 validation with zero errors, zero warnings, and 100% coverage', () => {
    const result = validateRecitationTiming(SURAH_076_VERIFIED_TIMING, 31, 330762);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.coverageRatio).toBe(1);
    expect(SURAH_076_VERIFIED_TIMING.timingMode).toBe('word');
    expect(SURAH_076_VERIFIED_TIMING.source).toBe('aligned');
  });

  it('captures the exact repeated recitation of Ayah 11 and keeps Ayahs 12-31 locked', () => {
    const ayah11Segments = SURAH_076_VERIFIED_TIMING.segments.filter(
      (s) => s.ayahNumber === 11
    );
    expect(ayah11Segments).toHaveLength(2);
    expect(ayah11Segments[0].startMs).toBe(103130);
    expect(ayah11Segments[1].startMs).toBe(112350);

    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 1_000)?.ayahNumber).toBe(1);
    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 105_000)?.ayahNumber).toBe(11);
    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 115_000)?.ayahNumber).toBe(11);
    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 125_000)?.ayahNumber).toBe(12);
    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 230_000)?.ayahNumber).toBe(22);
    expect(findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 325_000)?.ayahNumber).toBe(31);

    // Second pass of Ayah 11 resets word highlight cleanly back near word 0
    const pass2Start = findActiveTimingPosition(SURAH_076_VERIFIED_TIMING, 112_500);
    expect(pass2Start?.ayahNumber).toBe(11);
    expect(pass2Start?.wordIndex).toBe(0);
  });

  it('is attached to bundled Surah 76 and matching cloud uploads without timing', () => {
    const bundled = BUNDLED_RECITATIONS.find((r) => r.surahNumber === 76);
    expect(bundled?.timing?.source).toBe('aligned');
    expect(bundled?.timing?.segments).toHaveLength(32);

    const merged = mergeRecitations([
      {
        id: 'cloud-76-same-file',
        surahNumber: 76,
        surahName: 'الإنسان',
        rewaya: 'حفص عن عاصم',
        audioUrl: 'https://example.com/uploads/surah-076.mp3',
        sha256: SURAH_076_SHA256,
        duration: 331,
        status: 'published',
      },
    ]);
    const match = merged.find((r) => r.id === 'cloud-76-same-file');
    expect(match?.timing?.recitationId).toBe('cloud-76-same-file');
    expect(match?.timing?.source).toBe('aligned');
  });
});
