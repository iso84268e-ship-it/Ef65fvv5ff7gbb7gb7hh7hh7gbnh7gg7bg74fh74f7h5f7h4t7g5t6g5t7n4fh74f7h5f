import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BUNDLED_RECITATIONS, mergeRecitations } from '../data/bundledRecitations';
import {
  buildShareableLibraryPack,
  parseShareableLibraryPack,
} from '../services/offlineLibrary';
import { buildUpdateManifest } from '../../scripts/build-update-pack.mjs';

const root = process.cwd();

describe('Bundled Recitations, Offline Shareable Library & Delta Update Pack', () => {
  it('bundles Surah Al-Insan (#76) locally with compact studio MP3 size', () => {
    const surah76 = BUNDLED_RECITATIONS.find((r) => r.surahNumber === 76);
    expect(surah76).toBeTruthy();
    expect(surah76?.surahName).toBe('الإنسان');
    expect(surah76?.isBundled).toBe(true);
    expect(surah76?.status).toBe('published');
    expect(surah76?.duration).toBeGreaterThan(300);

    const filePath = path.join(root, 'public/audio/recitations/surah-076.mp3');
    expect(fs.existsSync(filePath)).toBe(true);
    const size = fs.statSync(filePath).size;
    expect(size).toBeGreaterThan(1_000_000);
    // Compressed studio voice MP3 should stay compact (< 5 MB instead of 13 MB raw)
    expect(size).toBeLessThan(5_000_000);
  });

  it('keeps bundled Surah Al-Insan offline and lets published cloud recordings override it', () => {
    const emptyMerged = mergeRecitations([]);
    expect(emptyMerged.some((r) => r.surahNumber === 76 && r.isBundled)).toBe(true);

    const draftCloudMerged = mergeRecitations([
      {
        id: 'cloud-76-draft',
        surahNumber: 76,
        surahName: 'الإنسان',
        rewaya: 'حفص عن عاصم',
        audioUrl: 'https://example.com/surah-76.mp3',
        duration: 340,
        status: 'draft',
      },
    ]);
    expect(draftCloudMerged.some((r) => r.id === 'bundled-surah-076')).toBe(true);

    const publishedOverrideMerged = mergeRecitations([
      {
        id: 'cloud-76-live',
        surahNumber: 76,
        surahName: 'الإنسان',
        rewaya: 'حفص عن عاصم',
        audioUrl: 'https://example.com/surah-76-new.mp3',
        duration: 345,
        status: 'published',
      },
    ]);
    expect(publishedOverrideMerged.some((r) => r.id === 'cloud-76-live')).toBe(true);
    expect(publishedOverrideMerged.some((r) => r.id === 'bundled-surah-076')).toBe(false);
  });

  it('exports shareable library packs strictly without user accounts and rejects unsafe URLs', () => {
    const pack = buildShareableLibraryPack([
      ...BUNDLED_RECITATIONS,
      {
        id: 'unsafe-http',
        surahNumber: 1,
        surahName: 'الفاتحة',
        rewaya: 'حفص عن عاصم',
        audioUrl: 'http://insecure.example.com/1.mp3',
        duration: 60,
        status: 'published',
      },
    ]);
    expect(pack.includesUserAccount).toBe(false);
    expect(pack.entries.some((e) => e.surahNumber === 76)).toBe(true);
    expect(pack.entries.some((e) => e.id === 'unsafe-http')).toBe(false);

    const raw = JSON.stringify(pack);
    expect(raw).not.toContain('email');
    expect(raw).not.toContain('uid');
    expect(raw).not.toContain('role');

    const roundTrip = parseShareableLibraryPack(
      JSON.stringify({
        ...pack,
        entries: [
          ...pack.entries,
          {
            id: 'bad-js',
            surahNumber: 2,
            surahName: 'البقرة',
            rewaya: 'حفص عن عاصم',
            audioUrl: 'javascript:alert(1)',
            duration: 100,
          },
        ],
      })
    );
    expect(roundTrip.includesUserAccount).toBe(false);
    expect(roundTrip.entries.some((e) => e.id === 'bad-js')).toBe(false);
  });

  it('builds update manifests with zero account data and audio excluded from delta packs', () => {
    const manifest = buildUpdateManifest({
      rootDir: root,
      signedForInPlaceUpdate: true,
    });
    expect(manifest.includesUserAccounts).toBe(false);
    expect(manifest.signedForInPlaceUpdate).toBe(true);
    expect(manifest.updateStrategy.deltaUiOnly.excludes).toContain('audio/**');
    expect(manifest.updateStrategy.deltaUiOnly.excludes).toContain('assets/aistudio/**');
    expect(manifest.bundledSurahs.some((s: { surahNumber: number }) => s.surahNumber === 76)).toBe(
      true
    );
  });
});
