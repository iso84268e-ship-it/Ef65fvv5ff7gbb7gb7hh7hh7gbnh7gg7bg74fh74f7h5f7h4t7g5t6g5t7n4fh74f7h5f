import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildStaleTimingAfterReplace,
  createOrphanAssetPayload,
  inferAudioFormat,
  resolveVerifiedDurationSec,
} from '../services/studioActions';
import type { RecitationTiming } from '../types';

const root = process.cwd();

describe('Phase 7 Studio, Owner, Safe Replace/Delete & Forced Aligner', () => {
  it('never fabricates a fallback 60s duration when duration is invalid or missing', () => {
    expect(resolveVerifiedDurationSec(undefined)).toBeNull();
    expect(resolveVerifiedDurationSec(null)).toBeNull();
    expect(resolveVerifiedDurationSec(0)).toBeNull();
    expect(resolveVerifiedDurationSec(-5)).toBeNull();
    expect(resolveVerifiedDurationSec(Number.NaN)).toBeNull();
    expect(resolveVerifiedDurationSec(42.6)).toBe(43);
  });

  it('infers audio format accurately from filename or URL', () => {
    expect(inferAudioFormat('surah-001.m4a')).toBe('m4a');
    expect(inferAudioFormat('https://cdn.example.com/audio.opus?token=abc')).toBe('opus');
    expect(inferAudioFormat('recitation.wav')).toBe('wav');
    expect(inferAudioFormat('unknown')).toBe('mp3');
  });

  it('marks existing timing confidence stale when audio is replaced', () => {
    const original: RecitationTiming = {
      version: 3,
      recitationId: 'rec-1',
      surahNumber: 1,
      quranVersion: 'hafs-kufi-uthmani-1.0.0',
      timingMode: 'word',
      source: 'manual',
      confidenceAvg: 0.96,
      segments: [
        {
          id: 's1',
          kind: 'ayah',
          ayahNumber: 1,
          startMs: 0,
          endMs: 3200,
          confidence: 0.96,
          source: 'manual',
        },
      ],
      updatedAt: 1000,
    };

    const stale = buildStaleTimingAfterReplace(original);
    expect(stale?.confidenceAvg).toBeLessThanOrEqual(0.45);
    expect(stale?.segments[0].confidence).toBeLessThanOrEqual(0.45);
  });

  it('builds structured orphan storage payloads for replaced and deleted audio', () => {
    const orphan = createOrphanAssetPayload({
      storagePath: 'recitations/1_123_fatiha.mp3',
      recitationId: 'rec-1',
      surahNumber: 1,
      reason: 'replaced',
      actorUid: 'uid-reader',
    });
    expect(orphan.storagePath).toBe('recitations/1_123_fatiha.mp3');
    expect(orphan.reason).toBe('replaced');
    expect(orphan.surahNumber).toBe(1);
    expect(orphan.createdAt).toBeGreaterThan(0);
  });

  it('includes Python CTC aligner microservice and v3 migration script', () => {
    expect(fs.existsSync(path.join(root, 'tools/aligner/aligner.py'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'tools/aligner/requirements.txt'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'tools/aligner/Dockerfile'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'scripts/migrate-timings-v3.mjs'))).toBe(true);
  });
});
