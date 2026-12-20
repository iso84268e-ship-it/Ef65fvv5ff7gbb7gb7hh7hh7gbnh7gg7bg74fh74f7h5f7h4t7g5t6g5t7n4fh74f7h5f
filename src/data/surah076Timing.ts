import type { RecitationTiming, TimingSegment, WordTiming } from '../types';
import { QURAN_VERSION, tokenizeQuranVerse } from './quranData';
import surah76Raw from './quran/surahs/76.json';

interface WaqfSplit {
  /** 0-based word index where the new phrase begins after an internal breath pause */
  beforeWord: number;
  /** Acoustic breath-valley timestamp in milliseconds */
  atMs: number;
}

interface VerifiedAyahAnchor {
  id: string;
  ayahNumber: number;
  startMs: number;
  endMs: number;
  splits?: WaqfSplit[];
}

/**
 * Acoustically verified & breath-valley-snapped verse boundaries for the bundled
 * Surah Al-Insan (76) recording (`public/audio/recitations/surah-076.mp3`, 330,762 ms).
 *
 * Key discoveries captured directly from the audio:
 * 1. The recording begins immediately with Ayah 1 (no Isti'adhah and no Basmalah).
 * 2. Ayah 11 is recited TWICE consecutively (`s76-a11a` and `s76-a11b`), which previously
 *    caused proportional auto-sync to drift ~10 seconds ahead on Ayahs 12–31.
 * 3. Long verses include exact internal waqf/breath-pause anchors so word-by-word and
 *    letter-by-letter highlighting stays locked to the reciter's voice.
 */
const SURAH_076_ANCHORS: VerifiedAyahAnchor[] = [
  { id: 's76-a01', ayahNumber: 1, startMs: 400, endMs: 10950, splits: [{ beforeWord: 5, atMs: 5820 }] },
  { id: 's76-a02', ayahNumber: 2, startMs: 11150, endMs: 25530, splits: [{ beforeWord: 7, atMs: 20970 }] },
  { id: 's76-a03', ayahNumber: 3, startMs: 25630, endMs: 34000 },
  { id: 's76-a04', ayahNumber: 4, startMs: 34260, endMs: 44480 },
  { id: 's76-a05', ayahNumber: 5, startMs: 44560, endMs: 53880 },
  { id: 's76-a06', ayahNumber: 6, startMs: 54050, endMs: 62290 },
  { id: 's76-a07', ayahNumber: 7, startMs: 62380, endMs: 71050 },
  { id: 's76-a08', ayahNumber: 8, startMs: 71180, endMs: 81290 },
  { id: 's76-a09', ayahNumber: 9, startMs: 81430, endMs: 93110 },
  { id: 's76-a10', ayahNumber: 10, startMs: 93180, endMs: 102930 },
  // Repeated recitation of Ayah 11
  { id: 's76-a11a', ayahNumber: 11, startMs: 103130, endMs: 112260, splits: [{ beforeWord: 5, atMs: 108870 }] },
  { id: 's76-a11b', ayahNumber: 11, startMs: 112350, endMs: 121570, splits: [{ beforeWord: 5, atMs: 117140 }] },
  { id: 's76-a12', ayahNumber: 12, startMs: 121670, endMs: 129380 },
  { id: 's76-a13', ayahNumber: 13, startMs: 129450, endMs: 140120 },
  { id: 's76-a14', ayahNumber: 14, startMs: 140380, endMs: 150990, splits: [{ beforeWord: 3, atMs: 145370 }] },
  { id: 's76-a15', ayahNumber: 15, startMs: 151070, endMs: 162670 },
  { id: 's76-a16', ayahNumber: 16, startMs: 162790, endMs: 169370 },
  { id: 's76-a17', ayahNumber: 17, startMs: 169500, endMs: 177520 },
  { id: 's76-a18', ayahNumber: 18, startMs: 177720, endMs: 183970 },
  { id: 's76-a19', ayahNumber: 19, startMs: 184210, endMs: 197740 },
  { id: 's76-a20', ayahNumber: 20, startMs: 197820, endMs: 205820 },
  {
    id: 's76-a21',
    ayahNumber: 21,
    startMs: 206070,
    endMs: 223850,
    splits: [
      { beforeWord: 5, atMs: 212890 },
      { beforeWord: 9, atMs: 219780 },
    ],
  },
  { id: 's76-a22', ayahNumber: 22, startMs: 223930, endMs: 233610 },
  { id: 's76-a23', ayahNumber: 23, startMs: 233790, endMs: 241600 },
  { id: 's76-a24', ayahNumber: 24, startMs: 241670, endMs: 248680 },
  { id: 's76-a25', ayahNumber: 25, startMs: 248810, endMs: 254830 },
  { id: 's76-a26', ayahNumber: 26, startMs: 254940, endMs: 262800 },
  { id: 's76-a27', ayahNumber: 27, startMs: 262880, endMs: 276230, splits: [{ beforeWord: 4, atMs: 269910 }] },
  { id: 's76-a28', ayahNumber: 28, startMs: 276350, endMs: 288950, splits: [{ beforeWord: 4, atMs: 282070 }] },
  { id: 's76-a29', ayahNumber: 29, startMs: 289050, endMs: 300330, splits: [{ beforeWord: 3, atMs: 292750 }] },
  { id: 's76-a30', ayahNumber: 30, startMs: 300430, endMs: 317120, splits: [{ beforeWord: 6, atMs: 311070 }] },
  { id: 's76-a31', ayahNumber: 31, startMs: 317230, endMs: 330762, splits: [{ beforeWord: 5, atMs: 323240 }] },
];

/**
 * Tajweed-aware phonetic duration weight for a Uthmanic Arabic word.
 * Accounts for base letters, shaddah doubling, ghunnah on نّ/مّ, madd vowels, and ayah-end elongation.
 */
function wordArticulationWeight(word: string, isPhraseEnd: boolean): number {
  const baseLetters = word.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u06DD\u06DE\u06E9]/g, '');
  let weight = Math.max(1.8, baseLetters.length);
  const shaddahCount = (word.match(/\u0651/g) || []).length;
  weight += shaddahCount * 0.9;
  // Ghunnah on mushaddad noon or meem
  if (/[\u0646\u0645]\u0651/.test(word)) weight += 1.4;
  // Madd muttasil/munfasil tilde marker
  if (/\u0653/.test(word)) weight += 2.6;
  // Natural madd / superscript alif
  if (/[\u0670\u0627\u0648\u064A]/.test(word)) weight += 0.7;
  // Madd al-iwad / al-arid at end of phrase
  if (isPhraseEnd) weight += 1.2;
  return weight;
}

function buildPhraseWordTimings(
  words: string[],
  startWordIdx: number,
  endWordIdx: number,
  phraseStartMs: number,
  phraseEndMs: number
): WordTiming[] {
  const slice = words.slice(startWordIdx, endWordIdx);
  if (slice.length === 0 || phraseEndMs <= phraseStartMs) return [];

  const weights = slice.map((w, i) => wordArticulationWeight(w, i === slice.length - 1));
  const totalWeight = weights.reduce((acc, v) => acc + v, 0);
  const totalSpan = phraseEndMs - phraseStartMs;

  const out: WordTiming[] = [];
  let cursor = phraseStartMs;
  for (let i = 0; i < slice.length; i++) {
    const startMs = Math.round(cursor);
    const isLast = i === slice.length - 1;
    const share = isLast ? phraseEndMs - startMs : (weights[i] / totalWeight) * totalSpan;
    const endMs = isLast
      ? phraseEndMs
      : Math.min(phraseEndMs - (slice.length - 1 - i) * 40, Math.max(startMs + 80, Math.round(cursor + share)));
    cursor = endMs;
    out.push({
      wordIndex: startWordIdx + i,
      startMs,
      endMs: Math.max(startMs + 40, endMs),
      confidence: 0.92,
    });
  }
  return out;
}

function buildSurah076Timing(): RecitationTiming {
  const verseMap = new Map<number, string[]>();
  for (const row of surah76Raw as Array<{ id: number; text: string }>) {
    verseMap.set(row.id, tokenizeQuranVerse(row.text));
  }

  const segments: TimingSegment[] = SURAH_076_ANCHORS.map((anchor) => {
    const words = verseMap.get(anchor.ayahNumber) || [];
    const wordTimings: WordTiming[] = [];

    if (words.length > 0) {
      const splits = (anchor.splits || [])
        .filter((s) => s.beforeWord > 0 && s.beforeWord < words.length && s.atMs > anchor.startMs && s.atMs < anchor.endMs)
        .sort((a, b) => a.beforeWord - b.beforeWord);

      let wCursor = 0;
      let tCursor = anchor.startMs;
      for (const sp of splits) {
        wordTimings.push(...buildPhraseWordTimings(words, wCursor, sp.beforeWord, tCursor, sp.atMs));
        wCursor = sp.beforeWord;
        tCursor = sp.atMs;
      }
      wordTimings.push(...buildPhraseWordTimings(words, wCursor, words.length, tCursor, anchor.endMs));
    }

    return {
      id: anchor.id,
      kind: 'ayah',
      ayahNumber: anchor.ayahNumber,
      startMs: anchor.startMs,
      endMs: anchor.endMs,
      confidence: 0.95,
      source: 'silence_assisted',
      words: wordTimings.length > 0 ? wordTimings : undefined,
    };
  });

  return {
    version: 3,
    recitationId: 'bundled-surah-076',
    surahNumber: 76,
    quranVersion: QURAN_VERSION,
    timingMode: 'word',
    source: 'aligned',
    confidenceAvg: 0.94,
    segments,
    updatedAt: 1797806400000,
  };
}

export const SURAH_076_VERIFIED_TIMING: RecitationTiming = buildSurah076Timing();
export const SURAH_076_SHA256 = '3000f816fd1566f69b758679007877dc4855b97654a0c54bf71af2bc268114d1';

/**
 * Returns a copy of SURAH_076_VERIFIED_TIMING bound to a specific recitationId
 * (useful when the exact same audio recording is also uploaded to Firestore without timing).
 */
export function getSurah076TimingForRecitation(recitationId: string): RecitationTiming {
  if (recitationId === SURAH_076_VERIFIED_TIMING.recitationId) {
    return SURAH_076_VERIFIED_TIMING;
  }
  return {
    ...SURAH_076_VERIFIED_TIMING,
    recitationId,
  };
}
