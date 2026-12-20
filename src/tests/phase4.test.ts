import { describe, expect, it } from 'vitest';
import { parseDirectAyahJump, searchQuranAyahs } from '../services/quranSearch';
import { downloadManager } from '../services/downloadManager';

describe('Phase 4 Quran Search & DownloadManager', () => {
  it('parses Arabic and Latin Surah:Ayah jump syntax safely', () => {
    expect(parseDirectAyahJump('2:255')).toEqual({ surahNumber: 2, ayahNumber: 255 });
    expect(parseDirectAyahJump('٢:٢٥٥')).toEqual({ surahNumber: 2, ayahNumber: 255 });
    expect(parseDirectAyahJump('114 4')).toEqual({ surahNumber: 114, ayahNumber: 4 });
    expect(parseDirectAyahJump('115:1')).toBeNull();
    expect(parseDirectAyahJump('1:99')).toBeNull();
  });

  it('finds verified Uthmani verses by normalized Arabic query', async () => {
    const hits = await searchQuranAyahs('الحي القيوم', 10);
    expect(hits.some((h) => h.surahNumber === 2 && h.ayahNumber === 255)).toBe(true);

    const directHits = await searchQuranAyahs('1:1', 5);
    expect(directHits).toHaveLength(1);
    expect(directHits[0].surahNumber).toBe(1);
    expect(directHits[0].ayahNumber).toBe(1);
  });

  it('manages download queue metadata cleanly', () => {
    expect(typeof downloadManager.enqueue).toBe('function');
    expect(typeof downloadManager.cancel).toBe('function');
    expect(downloadManager.getMetadata()).toBeTypeOf('object');
  });
});
