import { describe, expect, it } from 'vitest';
import type { RecitationTiming } from '../types';
import {
  findActiveTimingPosition,
  migrateLegacyTimings,
  snapTimestampToValley,
  validateRecitationTiming,
} from '../utils/quranSync';

describe('Dual-level Quran Sync Engine', () => {
  const sampleTiming: RecitationTiming = {
    version: 2,
    recitationId: 'rec-test',
    surahNumber: 1,
    quranVersion: 'hafs-kufi-uthmani-1.0.0',
    timingMode: 'word',
    source: 'manual',
    confidenceAvg: 0.96,
    updatedAt: 1000,
    segments: [
      {
        id: 'seg-istiazah',
        kind: 'istiazah',
        startMs: 200,
        endMs: 2400,
        confidence: 0.98,
        source: 'manual',
      },
      {
        id: 'seg-ayah-1',
        kind: 'ayah',
        ayahNumber: 1,
        startMs: 2500,
        endMs: 6500,
        confidence: 0.97,
        source: 'manual',
        words: [
          { wordIndex: 0, startMs: 2500, endMs: 3400, confidence: 0.98 },
          { wordIndex: 1, startMs: 3450, endMs: 4400, confidence: 0.96 },
          { wordIndex: 2, startMs: 4450, endMs: 5400, confidence: 0.95 },
          { wordIndex: 3, startMs: 5450, endMs: 6500, confidence: 0.97 },
        ],
      },
      {
        id: 'seg-ayah-1-repeat',
        kind: 'ayah',
        ayahNumber: 1,
        startMs: 6800,
        endMs: 10500,
        confidence: 0.95,
        source: 'manual',
      },
    ],
  };

  it('finds active segment and word accurately via binary search', () => {
    const pre = findActiveTimingPosition(sampleTiming, 50);
    expect(pre).toBeNull();

    const istiazah = findActiveTimingPosition(sampleTiming, 1000);
    expect(istiazah?.segment.kind).toBe('istiazah');
    expect(istiazah?.ayahNumber).toBeNull();

    const word2 = findActiveTimingPosition(sampleTiming, 4800);
    expect(word2?.ayahNumber).toBe(1);
    expect(word2?.wordIndex).toBe(2);
    expect(word2?.timingMode).toBe('word');
  });

  it('respects playback order when an ayah repeats (Mujawwad style)', () => {
    const repeatMatch = findActiveTimingPosition(sampleTiming, 7500);
    expect(repeatMatch?.segment.id).toBe('seg-ayah-1-repeat');
    expect(repeatMatch?.ayahNumber).toBe(1);
    expect(repeatMatch?.timingMode).toBe('verse');
  });

  it('applies calibration syncOffsetMs accurately', () => {
    // At 2600ms with +200ms offset, effective time is 2400ms (just outside ayah 1)
    const shifted = findActiveTimingPosition(sampleTiming, 2600, 200);
    expect(shifted?.ayahNumber ?? null).toBeNull();
  });

  it('rejects overlapping or reversed segments in pre-publish validator', () => {
    const broken: RecitationTiming = {
      ...sampleTiming,
      segments: [
        { id: 'a', kind: 'ayah', ayahNumber: 1, startMs: 1000, endMs: 5000, confidence: 0.9, source: 'manual' },
        { id: 'b', kind: 'ayah', ayahNumber: 2, startMs: 4500, endMs: 7000, confidence: 0.9, source: 'manual' },
      ],
    };
    const res = validateRecitationTiming(broken, 7, 10000);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('migrates legacy VerseTiming[] cleanly without inventing word timings', () => {
    const migrated = migrateLegacyTimings('rec-1', 112, [
      { ayahNumber: 1, startTime: 0.5, endTime: 3.1 },
      { ayahNumber: 2, startTime: 3.2, endTime: 5.8 },
    ]);
    expect(migrated?.version).toBe(2);
    expect(migrated?.timingMode).toBe('verse');
    expect(migrated?.segments[0].startMs).toBe(500);
    expect(migrated?.segments[0].words).toBeUndefined();
  });

  it('snaps timestamps cleanly to nearby acoustic silence valleys', () => {
    expect(snapTimestampToValley(4120, [2100, 4280, 6900], 300)).toBe(4280);
    expect(snapTimestampToValley(4120, [2100, 6900], 300)).toBe(4120);
  });
});
