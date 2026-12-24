import { describe, expect, it } from 'vitest';
import { DEFAULT_ADHAN_VOICES } from '../data/adhanVoices';
import { TAP_SOUND_PROFILES } from '../services/tapSoundEngine';
import { DUA_CATEGORIES, QURANIC_DUA_COUNT, getHisnDuas } from '../data/duasDatabase';
import {
  buildSurahAudioUrl,
  matchesReciterQuery,
  normalizeServerUrl,
  parseSurahList,
} from '../services/recitersApi';

describe('Adhan voices library', () => {
  it('contains expanded verified unique muezzins with HTTPS URLs', () => {
    expect(DEFAULT_ADHAN_VOICES.length).toBeGreaterThanOrEqual(40);
    const ids = new Set(DEFAULT_ADHAN_VOICES.map((v) => v.id));
    expect(ids.size).toBe(DEFAULT_ADHAN_VOICES.length);
    for (const v of DEFAULT_ADHAN_VOICES) {
      expect(v.audioUrl).toMatch(/^(https:\/\/|\/audio\/)/);
      expect((v.muezzin || v.name).trim().length).toBeGreaterThan(2);
    }
    expect(DEFAULT_ADHAN_VOICES.some((v) => v.id === 'minshawi')).toBe(true);
    expect(DEFAULT_ADHAN_VOICES.some((v) => v.id === 'alafasy_fajr' && v.fajrOnly)).toBe(true);
    expect(DEFAULT_ADHAN_VOICES.some((v) => v.id === 'makkah_fajr' && v.fajrOnly)).toBe(true);
  });
});

describe('Tasbeeh organic tap sound profiles', () => {
  it('keeps all 6 saved profile IDs with Arabic descriptions', () => {
    const ids = TAP_SOUND_PROFILES.map((p) => p.id);
    expect(ids).toEqual([
      'wood_bead',
      'amber_bead',
      'water_drop',
      'crystal_soft',
      'mechanical',
      'soft_tap',
    ]);
    for (const profile of TAP_SOUND_PROFILES) {
      expect(profile.label.trim().length).toBeGreaterThan(0);
      expect(profile.description.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Duas database integrity', () => {
  it('exposes categories, Quranic references, and mapped Hisn Al-Muslim items', () => {
    expect(DUA_CATEGORIES.length).toBeGreaterThanOrEqual(10);
    expect(QURANIC_DUA_COUNT).toBeGreaterThanOrEqual(30);
    const hisn = getHisnDuas();
    expect(hisn.length).toBeGreaterThanOrEqual(35);
    const ids = new Set(hisn.map((d) => d.id));
    expect(ids.size).toBe(hisn.length);
    for (const d of hisn) {
      expect(d.text.trim().length).toBeGreaterThan(5);
      expect(d.source.trim().length).toBeGreaterThan(2);
      expect(d.repeatCount).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('MP3Quran online reciters helpers', () => {
  it('normalizes URLs safely and rejects non-HTTP schemes', () => {
    expect(normalizeServerUrl('http://server8.mp3quran.net/afs/')).toBe(
      'https://server8.mp3quran.net/afs'
    );
    expect(normalizeServerUrl('javascript:alert(1)')).toBe('');
    expect(buildSurahAudioUrl('https://server8.mp3quran.net/afs/', 1)).toBe(
      'https://server8.mp3quran.net/afs/001.mp3'
    );
    expect(buildSurahAudioUrl('https://server8.mp3quran.net/afs', 114)).toBe(
      'https://server8.mp3quran.net/afs/114.mp3'
    );
  });

  it('parses and sorts valid surah lists strictly in 1..114', () => {
    expect(parseSurahList('114, 1, 2, 0, 115, abc, 2')).toEqual([1, 2, 114]);
  });

  it('matches Arabic reciter and mushaf names without hamza/tashkeel sensitivity', () => {
    const sample = {
      id: 1,
      name: 'إبراهيم الأخضر',
      letter: 'أ',
      moshaf: [
        {
          id: 10,
          name: 'حفص عن عاصم - مرتل',
          rewaya_id: 1,
          server: 'https://server6.mp3quran.net/akdr',
          surah_total: 114,
          moshaf_type: 11,
          surah_list: '1,2',
        },
      ],
    };
    expect(matchesReciterQuery(sample, 'ابراهيم')).toBe(true);
    expect(matchesReciterQuery(sample, 'حفص')).toBe(true);
    expect(matchesReciterQuery(sample, 'ورش')).toBe(false);
  });
});
