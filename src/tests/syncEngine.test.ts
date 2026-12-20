import { describe, expect, it } from 'vitest';
import type { RecitationTiming } from '../types';
import { audioEngine, syncEngine } from '../engines';

function makeTimingFixture(): RecitationTiming {
  return {
    version: 2,
    recitationId: 'test-rec',
    surahNumber: 1,
    quranVersion: 'hafs-kufi-uthmani-1.0.0',
    timingMode: 'word',
    source: 'aligned',
    confidenceAvg: 0.94,
    updatedAt: 1700000000000,
    segments: [
      {
        id: 'seg-1',
        kind: 'ayah',
        ayahNumber: 1,
        startMs: 500,
        endMs: 3200,
        confidence: 0.95,
        source: 'wav2vec2',
        words: [
          { wordIndex: 0, startMs: 500, endMs: 1200, confidence: 0.95 },
          { wordIndex: 1, startMs: 1200, endMs: 2100, confidence: 0.96 },
          { wordIndex: 2, startMs: 2100, endMs: 3200, confidence: 0.92 },
        ],
      },
      {
        id: 'seg-2',
        kind: 'ayah',
        ayahNumber: 2,
        startMs: 3500,
        endMs: 6800,
        confidence: 0.94,
        source: 'wav2vec2',
        words: [
          { wordIndex: 0, startMs: 3500, endMs: 4600, confidence: 0.94 },
          { wordIndex: 1, startMs: 4600, endMs: 6800, confidence: 0.94 },
        ],
      },
    ],
  };
}

describe('SyncEngine & AudioEngine', () => {
  it('resolves active ayah and word using O(1) hinted sequential lookup and fallback', () => {
    syncEngine.setTiming(makeTimingFixture(), 0);

    const m1 = syncEngine.findActiveWithHint(1500);
    expect(m1?.ayahNumber).toBe(1);
    expect(m1?.wordIndex).toBe(1);

    // Sequential move to next segment exercises hint +1 path
    const m2 = syncEngine.findActiveWithHint(4000);
    expect(m2?.ayahNumber).toBe(2);
    expect(m2?.wordIndex).toBe(0);

    // Jump backward exercises binary search fallback
    const m3 = syncEngine.findActiveWithHint(600);
    expect(m3?.ayahNumber).toBe(1);
    expect(m3?.wordIndex).toBe(0);
  });

  it('respects bluetooth syncOffsetMs', () => {
    syncEngine.setTiming(makeTimingFixture(), -400);
    // timeMs 3200 - (-400) = 3600 -> falls into ayah 2
    const m = syncEngine.findActiveWithHint(3200);
    expect(m?.ayahNumber).toBe(2);
  });

  it('looks up segment start time in seconds via Map index', () => {
    syncEngine.setTiming(makeTimingFixture(), 0);
    expect(syncEngine.getSegmentStartSec(1)).toBe(0.5);
    expect(syncEngine.getSegmentStartSec(2)).toBe(3.5);
    expect(syncEngine.getSegmentStartSec(99)).toBeNull();
  });

  it('clears timing cleanly when timingMode is none', () => {
    const emptyTiming: RecitationTiming = {
      ...makeTimingFixture(),
      timingMode: 'none',
    };
    syncEngine.setTiming(emptyTiming, 0);
    expect(syncEngine.findActiveWithHint(1000)).toBeNull();
    expect(syncEngine.getSegmentStartSec(1)).toBeNull();
  });

  it('exposes safe headless defaults in Node test environment for AudioEngine', () => {
    expect(audioEngine.isPlaying()).toBe(false);
    expect(audioEngine.getCurrentTimeSec()).toBe(0);
    expect(() => audioEngine.setAbLoop(true, 10, 20)).not.toThrow();
    expect(() => audioEngine.setPlaybackRate(1.25)).not.toThrow();
  });
});
