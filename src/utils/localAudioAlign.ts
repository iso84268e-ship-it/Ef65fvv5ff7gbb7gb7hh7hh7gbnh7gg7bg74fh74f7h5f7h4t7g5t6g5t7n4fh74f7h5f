import type { QuranVerse, RecitationTiming, TimingSegment, WordTiming } from '../types';
import { QURAN_VERSION, SURAHS_META } from '../data/quranData';
import { normalizeArabicForMatching } from './quranSync';

export interface AcousticValley {
  startMs: number;
  endMs: number;
  midMs: number;
  durationMs: number;
  depth: number; // 0..1 relative quietness score
}

export interface LocalAudioAnalysisSummary {
  durationMs: number;
  meanDb: number;
  noiseFloorDb: number;
  adaptiveThresholdDb: number;
  speechStartMs: number;
  speechEndMs: number;
  waveformPeaks: number[];
  valleys: AcousticValley[];
  valleysMs: number[];
}

export interface LocalAlignmentResult extends LocalAudioAnalysisSummary {
  timing: RecitationTiming;
  snappedBoundaries: number;
  totalBoundaries: number;
  hasDetectedIntro: boolean;
}

const SURAH_ARABIC_ALIASES: Array<{ number: number; normalized: string }> = SURAHS_META.map((s) => ({
  number: s.number,
  normalized: normalizeArabicForMatching(s.name),
})).sort((a, b) => b.normalized.length - a.normalized.length);

const SURAH_EXTRA_ALIASES: Array<{ number: number; terms: string[] }> = [
  { number: 1, terms: ['fatiha', 'fatihah', 'alfatiha', 'الفاتحه'] },
  { number: 2, terms: ['baqara', 'baqarah', 'albaqarah', 'البقره'] },
  { number: 3, terms: ['imran', 'alimran', 'آل عمران', 'ال عمران'] },
  { number: 18, terms: ['kahf', 'alkahf', 'الكهف'] },
  { number: 19, terms: ['maryam', 'مريم'] },
  { number: 36, terms: ['yaseen', 'yasin', 'يس'] },
  { number: 55, terms: ['rahman', 'arrahman', 'الرحمن'] },
  { number: 56, terms: ['waqiah', 'waqia', 'alwaqiah', 'الواقعه'] },
  { number: 67, terms: ['mulk', 'almulk', 'tabarak', 'الملك'] },
  { number: 76, terms: ['insan', 'alinsan', 'dahr', 'addahr', 'الانسان', 'الدهر'] },
  { number: 78, terms: ['naba', 'annaba', 'النبا', 'عم'] },
  { number: 112, terms: ['ikhlas', 'alikhlas', 'الاخلاص'] },
  { number: 113, terms: ['falaq', 'alfalaq', 'الفلق'] },
  { number: 114, terms: ['nas', 'annas', 'الناس'] },
];

/**
 * Infers Surah number (1..114) automatically from Arabic/English filenames
 * such as "076.mp3", "surah-076.mp3", "سورة الإنسان.mp3", or "Al-Kahf.m4a".
 */
export function detectSurahFromFilename(filename: string): number | null {
  const base = String(filename || '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim();
  if (!base) return null;

  const normAr = normalizeArabicForMatching(base);
  const normArCompact = normAr.replace(/\s+/g, '');

  // 1) Exact normalized Arabic surah name match (longest names first)
  for (const entry of SURAH_ARABIC_ALIASES) {
    if (!entry.normalized) continue;
    const compactName = entry.normalized.replace(/\s+/g, '');
    if (
      normAr.includes(entry.normalized) ||
      (compactName.length >= 3 && normArCompact.includes(compactName))
    ) {
      return entry.number;
    }
  }

  // 2) Common English/Arabic aliases
  const lower = base.toLowerCase();
  const compactAscii = lower.replace(/[^a-z0-9]/g, '');
  for (const alias of SURAH_EXTRA_ALIASES) {
    for (const term of alias.terms) {
      if (/^[a-z]+$/.test(term)) {
        if (compactAscii.includes(term)) return alias.number;
      } else if (normAr.includes(normalizeArabicForMatching(term))) {
        return alias.number;
      }
    }
  }

  // 3) English transliteration from bundled metadata
  const sortedEn = [...SURAHS_META].sort(
    (a, b) => b.transliteration.length - a.transliteration.length
  );
  for (const s of sortedEn) {
    const cleanEn = s.transliteration.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanEn.length >= 4 && compactAscii.includes(cleanEn)) {
      return s.number;
    }
    const stripped = cleanEn.replace(/^(al|an|ar|as|ash|at|az|ad)/, '');
    if (stripped.length >= 4 && compactAscii.includes(stripped)) {
      return s.number;
    }
  }

  // 4) Explicit surah number tokens (avoid 4-digit years / timestamps)
  const explicitMatch = lower.match(/(?:surah|sura|سوره|سورة|chapter|track)[-_.\s]*0*(\d{1,3})\b/);
  if (explicitMatch) {
    const n = Number(explicitMatch[1]);
    if (n >= 1 && n <= 114) return n;
  }

  const leadingNum = base.match(/^\s*0*(\d{1,3})(?:[-_.\s()[\]]|$)/);
  if (leadingNum) {
    const n = Number(leadingNum[1]);
    if (n >= 1 && n <= 114) return n;
  }

  const standaloneTokens = base.split(/[-_.\s()[\]]+/).filter(Boolean);
  for (const tok of standaloneTokens) {
    if (/^\d{1,3}$/.test(tok)) {
      const n = Number(tok);
      if (n >= 1 && n <= 114) return n;
    }
  }

  return null;
}

/**
 * Measures Tajweed-informed Arabic articulation weight for a text span.
 * Gives extra weight to madd/elongation letters, shaddah/ghunnah, and waqf marks.
 */
export function measureTajweedWeight(text: string): number {
  let weight = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 32) {
      weight += 0.32;
      continue;
    }
    // Maddah / dagger alef / tatweel
    if (code === 0x0653 || code === 0x0670 || code === 0x0640) {
      weight += 1.75;
      continue;
    }
    // Long vowels (alif, waw, ya, alif maqsurah)
    if (code === 0x0627 || code === 0x0648 || code === 0x064a || code === 0x0649) {
      weight += 1.38;
      continue;
    }
    // Shaddah (ghunnah / gemination)
    if (code === 0x0651) {
      weight += 0.78;
      continue;
    }
    // Other diacritics
    if (code >= 0x064b && code <= 0x065f) {
      weight += 0.16;
      continue;
    }
    // Waqf / stop marks
    if (code >= 0x06d6 && code <= 0x06dc) {
      weight += 1.9;
      continue;
    }
    weight += 1.0;
  }
  return Math.max(2.5, weight);
}

function buildTajweedWordTimings(
  startMs: number,
  endMs: number,
  words: string[],
  confidence: number
): WordTiming[] {
  if (!words.length || endMs <= startMs) return [];
  const weights = words.map((w) => measureTajweedWeight(w));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const span = endMs - startMs;

  let cursor = startMs;
  return words.map((_, idx) => {
    const wStart = Math.round(cursor);
    const remaining = endMs - wStart;
    const rawShare = idx === words.length - 1 ? remaining : (weights[idx] / totalWeight) * span;
    const minWordMs = Math.min(80, Math.max(20, Math.floor(remaining / Math.max(1, words.length - idx))));
    const wEnd =
      idx === words.length - 1
        ? endMs
        : Math.min(endMs, Math.max(wStart + minWordMs, Math.round(cursor + rawShare)));
    cursor = wEnd;
    return {
      wordIndex: idx,
      startMs: wStart,
      endMs: Math.max(wStart + 1, wEnd),
      confidence,
    };
  });
}

function toDb(rms: number): number {
  return 20 * Math.log10(Math.max(1e-6, rms));
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

/**
 * Computes normalized waveform peaks and detects real acoustic breath pauses
 * using an adaptive dB threshold calibrated to the track's own energy distribution
 * (handles loud studio masters at -9 dB AND soft recordings at -32 dB accurately).
 */
export function analyzePcmAcoustics(
  samples: Float32Array,
  sampleRate: number,
  durationMs: number,
  binCount = 120
): LocalAudioAnalysisSummary {
  const safeDurationMs = Math.max(1, Math.round(durationMs || (samples.length / Math.max(1, sampleRate)) * 1000));
  if (!samples.length || sampleRate <= 0) {
    return {
      durationMs: safeDurationMs,
      meanDb: -60,
      noiseFloorDb: -60,
      adaptiveThresholdDb: -40,
      speechStartMs: 0,
      speechEndMs: safeDurationMs,
      waveformPeaks: [],
      valleys: [],
      valleysMs: [],
    };
  }

  // 1) Normalized waveform peaks (default 120 bins)
  const samplesPerBin = Math.max(1, Math.floor(samples.length / binCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;
  for (let i = 0; i < binCount; i++) {
    const start = i * samplesPerBin;
    const end = Math.min(samples.length, start + samplesPerBin);
    let sumSq = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let count = 0;
    for (let s = start; s < end; s += stride) {
      const v = samples[s];
      sumSq += v * v;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawPeaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }
  const waveformPeaks = rawPeaks.map((p) => Number(Math.min(1, Math.max(0.04, p / maxPeak)).toFixed(3)));

  // 2) 20ms RMS energy envelope (smoothed over 3 windows to eliminate plosive clicks)
  const winMs = 20;
  const winSamples = Math.max(1, Math.floor(sampleRate * (winMs / 1000)));
  const totalWindows = Math.floor(samples.length / winSamples);
  const rawRms = new Float32Array(totalWindows);

  let energySumSq = 0;
  for (let w = 0; w < totalWindows; w++) {
    const start = w * winSamples;
    const end = start + winSamples;
    const stride = Math.max(1, Math.floor(winSamples / 64));
    let sumSq = 0;
    let count = 0;
    for (let s = start; s < end; s += stride) {
      const v = samples[s];
      sumSq += v * v;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawRms[w] = rms;
    energySumSq += rms * rms;
  }

  const smoothRms = new Float32Array(totalWindows);
  for (let w = 0; w < totalWindows; w++) {
    const prev = w > 0 ? rawRms[w - 1] : rawRms[w];
    const next = w + 1 < totalWindows ? rawRms[w + 1] : rawRms[w];
    smoothRms[w] = (prev + rawRms[w] * 2 + next) * 0.25;
  }

  // Adaptive threshold calibrated to the track's own dynamic range
  const dbSamples: number[] = [];
  const step = Math.max(1, Math.floor(totalWindows / 800));
  for (let w = 0; w < totalWindows; w += step) {
    dbSamples.push(toDb(smoothRms[w]));
  }
  dbSamples.sort((a, b) => a - b);

  const meanDb = toDb(Math.sqrt(energySumSq / Math.max(1, totalWindows)));
  const noiseFloorDb = Math.max(-68, percentile(dbSamples, 0.08));
  const activeDb = percentile(dbSamples, 0.72);
  const dynamicRange = Math.max(4, activeDb - noiseFloorDb);
  // Sit comfortably above noise floor & reverb tails while clearly separating breath pauses
  const adaptiveThresholdDb = Math.min(
    activeDb - 4.5,
    Math.max(noiseFloorDb + dynamicRange * 0.34, meanDb - 11.5)
  );
  const linearThreshold = Math.pow(10, adaptiveThresholdDb / 20);
  const activeLinear = Math.pow(10, Math.max(adaptiveThresholdDb + 2, meanDb - 8) / 20);

  // 3) Speech start / end detection (ignore isolated mic ticks)
  let speechStartWin = 0;
  for (let w = 0; w < totalWindows; w++) {
    const sustained =
      smoothRms[w] >= activeLinear &&
      (w + 1 >= totalWindows || smoothRms[w + 1] >= linearThreshold) &&
      (w + 2 >= totalWindows || smoothRms[w + 2] >= linearThreshold);
    if (sustained) {
      speechStartWin = Math.max(0, w - 2);
      break;
    }
  }
  let speechEndWin = totalWindows - 1;
  for (let w = totalWindows - 1; w > speechStartWin; w--) {
    if (smoothRms[w] >= activeLinear) {
      speechEndWin = Math.min(totalWindows - 1, w + 3);
      break;
    }
  }

  const speechStartMs = Math.max(0, Math.round(speechStartWin * winMs));
  const speechEndMs = Math.min(
    safeDurationMs,
    Math.max(speechStartMs + 500, Math.round((speechEndWin + 1) * winMs))
  );

  // 4) Detect all real breath/pause valleys >= 180ms inside active speech span
  const minSilentWindows = Math.max(4, Math.floor(180 / winMs));
  const valleys: AcousticValley[] = [];
  let runStart = -1;
  let runMinRms = 1;

  for (let w = speechStartWin; w <= speechEndWin; w++) {
    if (smoothRms[w] < linearThreshold) {
      if (runStart === -1) {
        runStart = w;
        runMinRms = smoothRms[w];
      } else if (smoothRms[w] < runMinRms) {
        runMinRms = smoothRms[w];
      }
    } else if (runStart !== -1) {
      const len = w - runStart;
      if (len >= minSilentWindows) {
        const startMs = Math.round(runStart * winMs);
        const endMs = Math.round(w * winMs);
        const midMs = Math.round((startMs + endMs) / 2);
        const depth = Math.min(1, Math.max(0.1, (adaptiveThresholdDb - toDb(runMinRms)) / 18 + 0.35));
        valleys.push({ startMs, endMs, midMs, durationMs: endMs - startMs, depth: Number(depth.toFixed(2)) });
      }
      runStart = -1;
      runMinRms = 1;
    }
  }

  return {
    durationMs: safeDurationMs,
    meanDb: Number(meanDb.toFixed(1)),
    noiseFloorDb: Number(noiseFloorDb.toFixed(1)),
    adaptiveThresholdDb: Number(adaptiveThresholdDb.toFixed(1)),
    speechStartMs,
    speechEndMs,
    waveformPeaks,
    valleys,
    valleysMs: valleys.map((v) => v.midMs),
  };
}

/**
 * Full local PCM analysis + monotonic DP alignment snapping every ayah boundary
 * onto the strongest real acoustic breath pause near its Tajweed expectation.
 */
export function analyzePcmAndAlign(params: {
  recitationId: string;
  surahNumber: number;
  samples: Float32Array;
  sampleRate: number;
  durationMs: number;
  verses: QuranVerse[];
  hasBasmalahHeader?: boolean;
  onProgress?: (pct: number) => void;
}): LocalAlignmentResult {
  const {
    recitationId,
    surahNumber,
    samples,
    sampleRate,
    durationMs,
    verses,
    hasBasmalahHeader = false,
    onProgress,
  } = params;

  onProgress?.(20);
  const acoustics = analyzePcmAcoustics(samples, sampleRate, durationMs, 120);
  onProgress?.(55);

  const safeEnd = Math.max(acoustics.speechStartMs + 500, acoustics.speechEndMs);
  const totalSpan = safeEnd - acoustics.speechStartMs;

  if (!verses.length) {
    return {
      ...acoustics,
      snappedBoundaries: 0,
      totalBoundaries: 0,
      hasDetectedIntro: false,
      timing: {
        version: 3,
        recitationId,
        surahNumber,
        quranVersion: QURAN_VERSION,
        timingMode: 'none',
        source: 'auto_estimated',
        confidenceAvg: 0,
        segments: [],
        updatedAt: Date.now(),
      },
    };
  }

  // Detect optional Basmalah intro ONLY if a clear acoustic breath pause exists in [1.9s..8.5s]
  let contentStartMs = acoustics.speechStartMs;
  let hasDetectedIntro = false;
  if (hasBasmalahHeader && surahNumber !== 1 && surahNumber !== 9 && totalSpan > 25_000) {
    const basmalahCandidates = acoustics.valleys.filter(
      (v) =>
        v.midMs >= acoustics.speechStartMs + 1900 &&
        v.midMs <= acoustics.speechStartMs + 8500 &&
        v.durationMs >= 260 &&
        v.depth >= 0.48
    );
    if (basmalahCandidates.length > 0) {
      // Prefer the strongest clear pause near ~3.8s-5.2s
      basmalahCandidates.sort((a, b) => {
        const scoreA = a.durationMs * a.depth - Math.abs(a.midMs - (acoustics.speechStartMs + 4200)) * 0.08;
        const scoreB = b.durationMs * b.depth - Math.abs(b.midMs - (acoustics.speechStartMs + 4200)) * 0.08;
        return scoreB - scoreA;
      });
      contentStartMs = basmalahCandidates[0].midMs;
      hasDetectedIntro = true;
    }
  }

  const usableSpan = Math.max(1000, safeEnd - contentStartMs);
  const verseWeights = verses.map((v) => measureTajweedWeight(v.text) + 4.4);
  const totalWeight = verseWeights.reduce((a, b) => a + b, 0);

  // Expected monotonic end boundary for each verse i (0..N-1)
  const expectedEnds: number[] = [];
  let cum = 0;
  for (let i = 0; i < verses.length; i++) {
    cum += verseWeights[i];
    expectedEnds.push(
      i === verses.length - 1 ? safeEnd : contentStartMs + (cum / totalWeight) * usableSpan
    );
  }

  // Filter usable interior valleys
  const interiorValleys = acoustics.valleys.filter(
    (v) => v.midMs > contentStartMs + 350 && v.midMs < safeEnd - 350
  );

  onProgress?.(72);

  // Greedy-windowed monotonic DP snapping every interior boundary i in [0..N-2]
  // to the highest-scoring real breath pause near expectedEnds[i] while guaranteeing
  // zero overlap and generous coverage across all verses.
  const boundaries: Array<{ endMs: number; snapped: boolean; quality: number }> = [];
  let lastEnd = contentStartMs;
  let valleyCursor = 0;
  let snappedCount = 0;

  for (let i = 0; i < verses.length - 1; i++) {
    const expEnd = expectedEnds[i];
    const verseSpan = Math.max(600, expEnd - (i === 0 ? contentStartMs : expectedEnds[i - 1]));
    const remainingVerses = verses.length - 1 - i;
    const maxAllowedEnd = safeEnd - remainingVerses * 380;
    const minAllowedEnd = lastEnd + 380;
    const windowRadius = Math.max(950, Math.min(4800, verseSpan * 0.42));

    // Advance valley cursor past impossible early valleys
    while (valleyCursor < interiorValleys.length && interiorValleys[valleyCursor].midMs < minAllowedEnd) {
      valleyCursor += 1;
    }

    let bestValley: AcousticValley | null = null;
    let bestScore = -Infinity;
    let bestIdx = valleyCursor;

    for (let vIdx = valleyCursor; vIdx < interiorValleys.length; vIdx++) {
      const v = interiorValleys[vIdx];
      if (v.midMs > maxAllowedEnd || v.midMs > expEnd + windowRadius) break;
      const dist = Math.abs(v.midMs - expEnd);
      if (dist > windowRadius) continue;

      const normDist = dist / windowRadius;
      const pauseBonus = Math.min(1.15, (v.durationMs / 650) * 0.65 + v.depth * 0.55);
      const score = pauseBonus - normDist * normDist * 1.15;
      if (score > bestScore) {
        bestScore = score;
        bestValley = v;
        bestIdx = vIdx;
      }
    }

    if (bestValley && bestScore > -0.45) {
      const snappedMs = Math.round(bestValley.midMs);
      boundaries.push({
        endMs: snappedMs,
        snapped: true,
        quality: Math.min(0.84, Math.max(0.62, 0.6 + bestValley.depth * 0.22)),
      });
      lastEnd = snappedMs;
      valleyCursor = bestIdx + 1;
      snappedCount += 1;
    } else {
      const fallbackMs = Math.round(Math.min(maxAllowedEnd, Math.max(minAllowedEnd, expEnd)));
      boundaries.push({
        endMs: fallbackMs,
        snapped: false,
        quality: 0.56,
      });
      lastEnd = fallbackMs;
    }
  }
  boundaries.push({ endMs: safeEnd, snapped: true, quality: 0.78 });

  // Build final monotonic segments with Tajweed word timings
  const segments: TimingSegment[] = [];
  if (hasDetectedIntro && contentStartMs > acoustics.speechStartMs + 400) {
    segments.push({
      id: 'local-basmalah',
      kind: 'basmalah',
      startMs: acoustics.speechStartMs,
      endMs: contentStartMs,
      confidence: 0.72,
      source: 'silence_assisted',
    });
  }

  let segStart = contentStartMs;
  for (let i = 0; i < verses.length; i++) {
    const verse = verses[i];
    const b = boundaries[i];
    const segEnd = Math.max(segStart + 180, Math.min(durationMs, b.endMs));
    const seg: TimingSegment = {
      id: `local-ayah-${verse.id}`,
      kind: 'ayah',
      ayahNumber: verse.id,
      startMs: Math.round(segStart),
      endMs: Math.round(segEnd),
      confidence: Number(b.quality.toFixed(2)),
      source: 'silence_assisted',
    };
    if (Array.isArray(verse.words) && verse.words.length > 0) {
      seg.words = buildTajweedWordTimings(seg.startMs, seg.endMs, verse.words, Number((b.quality - 0.05).toFixed(2)));
    }
    segments.push(seg);
    segStart = segEnd;
  }

  const confidenceAvg = segments.length
    ? Number((segments.reduce((acc, s) => acc + s.confidence, 0) / segments.length).toFixed(2))
    : 0.6;

  onProgress?.(100);

  return {
    ...acoustics,
    snappedBoundaries: snappedCount,
    totalBoundaries: Math.max(0, verses.length - 1),
    hasDetectedIntro,
    timing: {
      version: 3,
      recitationId,
      surahNumber,
      quranVersion: QURAN_VERSION,
      timingMode: 'word',
      source: 'auto_aligned',
      confidenceAvg,
      segments,
      updatedAt: Date.now(),
    },
  };
}
