import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  FileAudio,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Redo2,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  QuranVerse,
  Recitation,
  RecitationTiming,
  SettingsState,
  TimingSegment,
  TimingSegmentKind,
} from '../types';
import { QURAN_VERSION, getSurahMeta, getSurahVerses } from '../data/quranData';
import {
  analyzeAudioBlob,
  arabicWordSimilarity,
  autoHealSegmentsSequential,
  buildAssistedWordTimings,
  normalizeArabicForMatching,
  refineTimingWithSilenceValleys,
  requestGeminiAlignment,
  requestServerForcedAlignment,
  snapTimestampToValley,
  validateRecitationTiming,
} from '../utils/quranSync';
import { formatPreciseClockMs, toArabicDigits } from '../utils/arabicNumbers';
import { auth, saveRecitationTimingV2 } from '../services/firebase';
import { recordAlignmentJobStatus } from '../services/studioActions';
import { getCachedAudioUrl } from '../services/audioCache';
import { useBodyScrollLock } from '../utils/scrollLock';
import { Button, IconButton, Surface, Switch } from '../design/ui';

export interface SyncStudioWorkspaceProps {
  isOpen?: boolean;
  embedded?: boolean;
  recitation: Recitation;
  settings: SettingsState;
  currentUserId?: string;
  onClose: () => void;
  onSaved: (updatedTiming: RecitationTiming) => void;
}

const DRAFT_PREFIX = 'fareed_sync_draft_v3_';

function parseVttTimeToMs(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return 0;
}

function exportSegmentsToVtt(segments: TimingSegment[]): string {
  const fmt = (ms: number) => {
    const clamped = Math.max(0, Math.round(ms));
    const hrs = Math.floor(clamped / 3_600_000);
    const mins = Math.floor((clamped % 3_600_000) / 60_000);
    const secs = Math.floor((clamped % 60_000) / 1000);
    const remMs = clamped % 1000;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
  };
  const lines = ['WEBVTT', ''];
  segments.forEach((seg, idx) => {
    lines.push(`${idx + 1}`);
    lines.push(`${fmt(seg.startMs)} --> ${fmt(seg.endMs)}`);
    lines.push(seg.ayahNumber ? `ayah:${seg.ayahNumber}` : seg.kind);
    lines.push('');
  });
  return lines.join('\n');
}

export const SyncStudioWorkspace: React.FC<SyncStudioWorkspaceProps> = ({
  isOpen = true,
  embedded = false,
  recitation,
  settings,
  currentUserId,
  onClose,
  onSaved,
}) => {
  useBodyScrollLock(isOpen && !embedded);

  const surahMeta = useMemo(
    () => getSurahMeta(recitation.surahNumber),
    [recitation.surahNumber]
  );

  const [verses, setVerses] = useState<QuranVerse[]>([]);
  const [segments, setSegments] = useState<TimingSegment[]>(() => {
    try {
      const draftRaw =
        localStorage.getItem(`${DRAFT_PREFIX}${recitation.id}`) ||
        localStorage.getItem(`fareed_sync_draft_v2_${recitation.id}`);
      if (draftRaw) {
        const parsed = JSON.parse(draftRaw) as TimingSegment[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return recitation.timing?.segments ? [...recitation.timing.segments] : [];
  });

  const [undoStack, setUndoStack] = useState<TimingSegment[][]>([]);
  const [redoStack, setRedoStack] = useState<TimingSegment[][]>([]);
  const [selectedSegIdx, setSelectedSegIdx] = useState<number>(0);
  const [expandedWordsIdx, setExpandedWordsIdx] = useState<number | null>(null);

  const [audioSrc, setAudioSrc] = useState<string>(recitation.audioUrl);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(
    recitation.durationMs || Math.round((recitation.duration || 0) * 1000)
  );
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(
    recitation.waveformPeaks || []
  );
  const [valleysMs, setValleysMs] = useState<number[]>([]);
  const [zoomLevel, setZoomLevel] = useState<1 | 2 | 4>(1);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [snapToValleys, setSnapToValleys] = useState(true);
  const [nextAyahToTap, setNextAyahToTap] = useState<number>(1);
  const [tapActiveStartMs, setTapActiveStartMs] = useState<number | null>(null);

  const [saving, setSaving] = useState(false);
  const [aligning, setAligning] = useState(false);
  const [aiAligning, setAiAligning] = useState(false);
  const [analyzingLocal, setAnalyzingLocal] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [matchedAyahPreview, setMatchedAyahPreview] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'info' | 'error' | 'ok';
    text: string;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localFileRef = useRef<HTMLInputElement | null>(null);
  const localBlobFileRef = useRef<File | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void; start: () => void } | null>(null);
  const voiceActiveRef = useRef(false);
  const voiceCursorRef = useRef<{ ayahIdx: number; wordIdx: number; ayahStartMs: number }>({
    ayahIdx: 0,
    wordIdx: 0,
    ayahStartMs: 0,
  });

  const assignAudioSrc = useCallback((nextSrc: string) => {
    if (blobUrlRef.current && blobUrlRef.current !== nextSrc) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    if (nextSrc.startsWith('blob:')) {
      blobUrlRef.current = nextSrc;
    }
    setAudioSrc(nextSrc);
  }, []);

  useEffect(() => {
    return () => {
      voiceActiveRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    getSurahVerses(recitation.surahNumber).then((v) => {
      if (active) setVerses(v);
    });
    getCachedAudioUrl(recitation.audioUrl).then((url) => {
      if (!active) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      assignAudioSrc(url);
    });
    return () => {
      active = false;
    };
  }, [isOpen, recitation.surahNumber, recitation.audioUrl, assignAudioSrc]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      localStorage.setItem(`${DRAFT_PREFIX}${recitation.id}`, JSON.stringify(segments));
    } catch {
      // ignore quota error
    }
  }, [isOpen, recitation.id, segments]);

  useEffect(() => {
    const tick = () => {
      if (audioRef.current) {
        setCurrentMs(Math.round(audioRef.current.currentTime * 1000));
      }
      if (isPlaying) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafRef.current = requestAnimationFrame(tick);
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying]);

  const commitSegments = useCallback((next: TimingSegment[]) => {
    setSegments((prev) => {
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const last = prevUndo[prevUndo.length - 1];
      setSegments((curr) => {
        setRedoStack((r) => [...r, curr]);
        return last;
      });
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setSegments((curr) => {
        setUndoStack((u) => [...u, curr]);
        return next;
      });
      return prevRedo.slice(0, -1);
    });
  }, []);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.playbackRate = playbackSpeed;
      audio.play().catch(() => {});
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [playbackSpeed]);

  const handleSetPlaybackSpeed = useCallback((speed: number) => {
    setPlaybackSpeed(speed);
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, []);

  const seekToMs = useCallback((ms: number) => {
    const clamped = Math.max(0, Math.min(durationMs || ms, ms));
    setCurrentMs(clamped);
    if (audioRef.current) {
      audioRef.current.currentTime = clamped / 1000;
    }
  }, [durationMs]);

  const handleSkipAyah = useCallback(() => {
    setNextAyahToTap((n) => Math.min(surahMeta.ayahCount, n + 1));
    setStatusNotice({
      type: 'info',
      text: `تم تخطّي الآية والانتقال للآية ${toArabicDigits(Math.min(surahMeta.ayahCount, nextAyahToTap + 1), settings.digitsMode)}.`,
    });
  }, [surahMeta.ayahCount, nextAyahToTap, settings.digitsMode]);

  const handleRepeatAyah = useCallback(() => {
    setNextAyahToTap((n) => Math.max(1, n - 1));
    setStatusNotice({
      type: 'info',
      text: `تم الرجوع لإعادة وسم الآية ${toArabicDigits(Math.max(1, nextAyahToTap - 1), settings.digitsMode)}.`,
    });
  }, [nextAyahToTap, settings.digitsMode]);

  const handleDeleteLastSegment = useCallback(() => {
    if (segments.length === 0) return;
    const removed = segments[segments.length - 1];
    const next = segments.slice(0, -1);
    commitSegments(next);
    if (removed.kind === 'ayah' && removed.ayahNumber) {
      setNextAyahToTap(removed.ayahNumber);
    }
    setTapActiveStartMs(next.length > 0 ? next[next.length - 1].endMs : null);
    setStatusNotice({ type: 'info', text: 'تم حذف آخر وسم — يمكنك إعادة وسمه فورًا.' });
  }, [segments, commitSegments]);

  const handleAutoHeal = useCallback(() => {
    if (!segments.length) return;
    commitSegments(autoHealSegmentsSequential(segments, durationMs));
    setStatusNotice({
      type: 'ok',
      text: 'تم ترتيب المقاطع وإصلاح التداخلات تلقائيًا.',
    });
  }, [segments, durationMs, commitSegments]);

  const handleLiveTapMark = useCallback(() => {
    const rawPlayhead = audioRef.current ? audioRef.current.currentTime * 1000 : currentMs;
    const compensated = Math.max(0, Math.round(rawPlayhead - settings.tapReactionLatencyMs));
    const snapped =
      snapToValleys && valleysMs.length > 0
        ? snapTimestampToValley(compensated, valleysMs, 600)
        : compensated;

    if (tapActiveStartMs === null) {
      const prevEnd = segments.length > 0 ? segments[segments.length - 1].endMs : 0;
      const start = segments.length > 0 ? prevEnd : Math.max(0, snapped);
      if (snapped > start + 150 && segments.length === 0) {
        const ayahNum = nextAyahToTap;
        const v = verses.find((item) => item.id === ayahNum);
        const seg: TimingSegment = {
          id: `seg-${Date.now()}`,
          kind: 'ayah',
          ayahNumber: ayahNum,
          startMs: 0,
          endMs: snapped,
          confidence: 0.96,
          source: 'manual',
          words: v
            ? buildAssistedWordTimings(
                {
                  id: 'tmp',
                  kind: 'ayah',
                  ayahNumber: ayahNum,
                  startMs: 0,
                  endMs: snapped,
                  confidence: 0.96,
                  source: 'manual',
                },
                v.words
              )
            : undefined,
        };
        commitSegments([...segments, seg]);
        setNextAyahToTap((n) => Math.min(surahMeta.ayahCount, n + 1));
      } else {
        setTapActiveStartMs(snapped);
      }
      return;
    }

    const startMs = tapActiveStartMs;
    const endMs = Math.max(startMs + 200, snapped);
    const ayahNum = nextAyahToTap;
    const verse = verses.find((v) => v.id === ayahNum);
    const seg: TimingSegment = {
      id: `seg-${Date.now()}-${ayahNum}`,
      kind: 'ayah',
      ayahNumber: ayahNum,
      startMs,
      endMs,
      confidence: 0.96,
      source: 'manual',
    };
    if (verse) {
      seg.words = buildAssistedWordTimings(seg, verse.words, 'silence_assisted', 0.62);
    }

    commitSegments([...segments, seg]);
    setTapActiveStartMs(endMs);
    setNextAyahToTap((n) => Math.min(surahMeta.ayahCount, n + 1));
  }, [
    currentMs,
    settings.tapReactionLatencyMs,
    snapToValleys,
    valleysMs,
    tapActiveStartMs,
    segments,
    nextAyahToTap,
    verses,
    commitSegments,
    surahMeta.ayahCount,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleLiveTapMark();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekToMs(currentMs - 2000);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekToMs(currentMs + 2000);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSkipAyah();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleRepeatAyah();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteLastSegment();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    handleLiveTapMark,
    handleTogglePlay,
    seekToMs,
    currentMs,
    handleSkipAyah,
    handleRepeatAyah,
    handleDeleteLastSegment,
    handleUndo,
  ]);

  const handleAnalyzeLocalFile = async (file?: File) => {
    if (!file) return;
    localBlobFileRef.current = file;
    setAnalyzingLocal(true);
    setStatusNotice(null);
    try {
      const localObjUrl = URL.createObjectURL(file);
      assignAudioSrc(localObjUrl);
      const result = await analyzeAudioBlob(file, 160);
      setDurationMs(result.durationMs);
      setWaveformPeaks(result.waveformPeaks);
      setValleysMs(result.valleysMs);
      setStatusNotice({
        type: 'ok',
        text: `تم تحليل الموجة الصوتية واكتشاف ${toArabicDigits(result.valleysMs.length, settings.digitsMode)} موضع سكتة بين الآيات.`,
      });
    } catch {
      setStatusNotice({ type: 'error', text: 'تعذر فك تشفير الملف الصوتي محليًا.' });
    } finally {
      setAnalyzingLocal(false);
    }
  };

  const handleRunGeminiAlignment = async () => {
    if (!verses.length) return;
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setStatusNotice({
        type: 'error',
        text: 'يجب تسجيل الدخول بحساب المالك أو القارئ لتشغيل المحاذاة الذكية بالذكاء الاصطناعي.',
      });
      return;
    }

    setAiAligning(true);
    setStatusNotice(null);
    try {
      const idToken = await currentUser.getIdToken();
      let audioBase64: string | undefined;
      let mimeType: string | undefined;
      if (localBlobFileRef.current && localBlobFileRef.current.size <= 18 * 1024 * 1024) {
        const buffer = await localBlobFileRef.current.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        audioBase64 = btoa(binary);
        mimeType = localBlobFileRef.current.type || 'audio/mpeg';
      }

      const res = await requestGeminiAlignment({
        idToken,
        recitationId: recitation.id,
        surahNumber: recitation.surahNumber,
        audioUrl: audioBase64 ? undefined : recitation.audioUrl,
        audioBase64,
        mimeType,
        verses: verses.map((v) => ({ id: v.id, text: v.text, words: v.words })),
      });

      if (res.aligned && res.timing) {
        const refined =
          snapToValleys && valleysMs.length > 0
            ? refineTimingWithSilenceValleys(res.timing, valleysMs)
            : res.timing;
        const withWords = refined.segments.map((seg) => {
          if (seg.kind !== 'ayah' || !seg.ayahNumber) return seg;
          const v = verses.find((item) => item.id === seg.ayahNumber);
          return v
            ? {
                ...seg,
                words: buildAssistedWordTimings(seg, v.words, 'auto_aligned', seg.confidence),
              }
            : seg;
        });
        commitSegments(withWords);
        if (res.transcript) setLiveTranscript(res.transcript.slice(0, 600));
        setStatusNotice({ type: 'ok', text: res.message });
      } else {
        setStatusNotice({ type: 'error', text: res.message });
      }
    } catch {
      setStatusNotice({
        type: 'error',
        text: 'تعذر إتمام المحاذاة بالذكاء الاصطناعي. يمكنك استخدام التتبع الصوتي الحيّ (مثل جوجل).',
      });
    } finally {
      setAiAligning(false);
    }
  };

  const stopVoiceTracking = useCallback(() => {
    voiceActiveRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setVoiceListening(false);
  }, []);

  const handleToggleVoiceTracking = () => {
    if (voiceListening) {
      stopVoiceTracking();
      setStatusNotice({
        type: 'ok',
        text: 'تم إيقاف التتبع الصوتي الحيّ. يمكنك مراجعة المقاطع والضغط على حفظ.',
      });
      return;
    }

    type SpeechRecEvent = {
      resultIndex: number;
      results: ArrayLike<{
        isFinal: boolean;
        0: { transcript: string };
      }>;
    };
    type SpeechRecInstance = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: ((ev: SpeechRecEvent) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) {
      setStatusNotice({
        type: 'error',
        text: 'متصفحك الحالي لا يدعم التعرّف الصوتي المباشر (SpeechRecognition). جرّب Chrome أو Edge أو استخدم زر «مزامنة بالذكاء الاصطناعي».',
      });
      return;
    }
    if (!verses.length) return;

    const startAyahIdx = Math.min(
      Math.max(0, nextAyahToTap - 1),
      verses.length - 1
    );
    const startMs = audioRef.current ? Math.round(audioRef.current.currentTime * 1000) : currentMs;
    voiceCursorRef.current = {
      ayahIdx: startAyahIdx,
      wordIdx: 0,
      ayahStartMs: startMs,
    };

    const rec = new Recognition();
    rec.lang = 'ar-SA';
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let combined = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        combined += ' ' + (event.results[i][0]?.transcript || '');
      }
      const trimmed = combined.trim();
      if (!trimmed) return;
      setLiveTranscript(trimmed);

      const spokenWords = normalizeArabicForMatching(trimmed)
        .split(' ')
        .filter((tok) => tok.length >= 2);
      if (spokenWords.length === 0) return;

      const cursor = voiceCursorRef.current;
      const nowMsRaw = audioRef.current ? Math.round(audioRef.current.currentTime * 1000) : Date.now();
      const nowMs =
        snapToValleys && valleysMs.length > 0
          ? snapTimestampToValley(nowMsRaw, valleysMs, 500)
          : nowMsRaw;

      // Advance forward through Quran verses & words matching recognized speech
      const activeVerse = verses[cursor.ayahIdx];
      if (!activeVerse) return;

      const lastSpoken = spokenWords[spokenWords.length - 1];
      const tailSlice = activeVerse.words.slice(cursor.wordIdx, cursor.wordIdx + 6);
      let bestMatchOffset = -1;
      let bestSim = 0;

      tailSlice.forEach((qw, offset) => {
        const sim = arabicWordSimilarity(lastSpoken, qw);
        if (sim > bestSim) {
          bestSim = sim;
          bestMatchOffset = offset;
        }
      });

      if (bestSim >= 0.7 && bestMatchOffset >= 0) {
        const matchedWordIdx = cursor.wordIdx + bestMatchOffset;
        cursor.wordIdx = matchedWordIdx;
        setMatchedAyahPreview(activeVerse.id);

        // If we reached near the end of the ayah, check next ayah or seal current ayah
        if (matchedWordIdx >= activeVerse.words.length - 1) {
          const ayahEndMs = Math.max(cursor.ayahStartMs + 350, nowMs);
          const ayahNum = activeVerse.id;
          const nextSeg: TimingSegment = {
            id: `voice-${ayahNum}-${Date.now()}`,
            kind: 'ayah',
            ayahNumber: ayahNum,
            startMs: cursor.ayahStartMs,
            endMs: ayahEndMs,
            confidence: 0.9,
            source: 'auto_aligned',
            words: buildAssistedWordTimings(
              {
                id: 'tmp',
                kind: 'ayah',
                ayahNumber: ayahNum,
                startMs: cursor.ayahStartMs,
                endMs: ayahEndMs,
                confidence: 0.9,
                source: 'auto_aligned',
              },
              activeVerse.words,
              'auto_aligned',
              0.86
            ),
          };
          setSegments((prev) => {
            const withoutSame = prev.filter((s) => !(s.kind === 'ayah' && s.ayahNumber === ayahNum));
            return [...withoutSame, nextSeg].sort((a, b) => a.startMs - b.startMs);
          });
          cursor.ayahIdx = Math.min(verses.length - 1, cursor.ayahIdx + 1);
          cursor.wordIdx = 0;
          cursor.ayahStartMs = ayahEndMs;
          setNextAyahToTap(Math.min(surahMeta.ayahCount, ayahNum + 1));
        }
      } else if (cursor.ayahIdx + 1 < verses.length) {
        // Also peek at the opening words of the next ayah in case the reciter moved ahead
        const nextVerse = verses[cursor.ayahIdx + 1];
        const openerSim = Math.max(
          arabicWordSimilarity(lastSpoken, nextVerse.words[0] || ''),
          nextVerse.words[1] ? arabicWordSimilarity(lastSpoken, nextVerse.words[1]) : 0
        );
        if (openerSim >= 0.78) {
          const ayahEndMs = Math.max(cursor.ayahStartMs + 350, nowMs);
          const ayahNum = activeVerse.id;
          const sealed: TimingSegment = {
            id: `voice-${ayahNum}-${Date.now()}`,
            kind: 'ayah',
            ayahNumber: ayahNum,
            startMs: cursor.ayahStartMs,
            endMs: ayahEndMs,
            confidence: 0.88,
            source: 'auto_aligned',
            words: buildAssistedWordTimings(
              {
                id: 'tmp',
                kind: 'ayah',
                ayahNumber: ayahNum,
                startMs: cursor.ayahStartMs,
                endMs: ayahEndMs,
                confidence: 0.88,
                source: 'auto_aligned',
              },
              activeVerse.words,
              'auto_aligned',
              0.84
            ),
          };
          setSegments((prev) => {
            const withoutSame = prev.filter((s) => !(s.kind === 'ayah' && s.ayahNumber === ayahNum));
            return [...withoutSame, sealed].sort((a, b) => a.startMs - b.startMs);
          });
          cursor.ayahIdx += 1;
          cursor.wordIdx = 0;
          cursor.ayahStartMs = ayahEndMs;
          setMatchedAyahPreview(nextVerse.id);
          setNextAyahToTap(Math.min(surahMeta.ayahCount, nextVerse.id));
        }
      }
    };

    rec.onerror = () => {
      stopVoiceTracking();
      setStatusNotice({
        type: 'error',
        text: 'توقف الميكروفون أو لم يُسمح بالوصول إليه. تأكد من إذن الميكروفون ثم أعد المحاولة.',
      });
    };

    rec.onend = () => {
      if (voiceActiveRef.current && recognitionRef.current === rec) {
        try {
          rec.start();
          return;
        } catch {
          // fall through to clean stop
        }
      }
      voiceActiveRef.current = false;
      setVoiceListening(false);
    };

    try {
      voiceActiveRef.current = true;
      rec.start();
      recognitionRef.current = rec;
      setVoiceListening(true);
      setLiveTranscript('');
      if (audioRef.current?.paused) {
        audioRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
      setStatusNotice({
        type: 'info',
        text: 'الاستماع الحيّ فعّال الآن (مثل كتابة جوجل الصوتية) — شغّل التلاوة بصوت مسموع أو اقرأ وسيتم تثبيت الآيات تلقائيًا.',
      });
    } catch {
      setStatusNotice({ type: 'error', text: 'تعذر تشغيل خدمة التعرّف الصوتي.' });
    }
  };

  const handleSnapAllToValleys = () => {
    if (!valleysMs.length || !segments.length) return;
    const refined = refineTimingWithSilenceValleys(buildTimingPayload(), valleysMs, 750);
    commitSegments(refined.segments);
    setStatusNotice({
      type: 'ok',
      text: 'تم ضبط حدود الآيات تلقائيًا على أقرب مواضع السكتات الصوتية.',
    });
  };

  const handleRunServerAlignment = async () => {
    if (!verses.length) return;
    const jobId = `job_${recitation.id}_${Date.now()}`;
    setAligning(true);
    setStatusNotice(null);

    await recordAlignmentJobStatus({
      jobId,
      recitationId: recitation.id,
      surahNumber: recitation.surahNumber,
      status: 'running',
      message: 'إرسال طلب المحاذاة الآلية إلى الخادم',
      actorUid: currentUserId,
    });

    const res = await requestServerForcedAlignment({
      recitationId: recitation.id,
      surahNumber: recitation.surahNumber,
      audioUrl: recitation.audioUrl,
      verses: verses.map((v) => ({ id: v.id, text: v.text, words: v.words })),
    });
    setAligning(false);

    if (res.aligned && res.timing) {
      commitSegments(res.timing.segments);
      if (res.waveformPeaks?.length) setWaveformPeaks(res.waveformPeaks);
      await recordAlignmentJobStatus({
        jobId,
        recitationId: recitation.id,
        surahNumber: recitation.surahNumber,
        status: 'completed',
        message: res.message,
        actorUid: currentUserId,
      });
      setStatusNotice({ type: 'ok', text: res.message });
    } else {
      await recordAlignmentJobStatus({
        jobId,
        recitationId: recitation.id,
        surahNumber: recitation.surahNumber,
        status: 'failed',
        message: res.message,
        actorUid: currentUserId,
      });
      setStatusNotice({ type: 'info', text: res.message });
    }
  };

  const handleNudgeSegment = (
    idx: number,
    field: 'startMs' | 'endMs',
    deltaMs: number
  ) => {
    const next = segments.map((s, i) => {
      if (i !== idx) return s;
      const updated = { ...s };
      if (field === 'startMs') {
        updated.startMs = Math.max(0, Math.min(updated.endMs - 100, updated.startMs + deltaMs));
      } else {
        const cap = durationMs > 0 ? durationMs : updated.endMs + Math.max(0, deltaMs);
        updated.endMs = Math.max(updated.startMs + 100, Math.min(cap, updated.endMs + deltaMs));
      }
      updated.source = 'manual';
      updated.confidence = 0.96;
      return updated;
    });
    commitSegments(next);
  };

  const handleGenerateWordsForSegment = (idx: number) => {
    const seg = segments[idx];
    if (!seg || seg.kind !== 'ayah' || !seg.ayahNumber) return;
    const verse = verses.find((v) => v.id === seg.ayahNumber);
    if (!verse) return;
    const words = buildAssistedWordTimings(seg, verse.words, 'silence_assisted', 0.62);
    const next = segments.map((s, i) => (i === idx ? { ...s, words } : s));
    commitSegments(next);
    setExpandedWordsIdx(idx);
  };

  const handleAddSegment = (kind: TimingSegmentKind = 'ayah') => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].endMs : 0;
    const maxCap = durationMs > 0 ? durationMs : lastEnd + 5000;
    const startMs = Math.min(Math.max(0, maxCap - 300), lastEnd);
    const endMs = Math.min(maxCap, startMs + 3500);
    const maxAyah = segments.reduce(
      (m, s) => (s.ayahNumber && s.ayahNumber > m ? s.ayahNumber : m),
      0
    );
    const ayahNumber = kind === 'ayah' ? Math.min(surahMeta.ayahCount, maxAyah + 1) : undefined;
    const nextSeg: TimingSegment = {
      id: `seg-${Date.now()}`,
      kind,
      ayahNumber,
      startMs: Math.max(0, startMs),
      endMs: Math.max(startMs + 250, endMs),
      confidence: 0.92,
      source: 'manual',
    };
    commitSegments([...segments, nextSeg]);
    setSelectedSegIdx(segments.length);
  };

  const handleImportFile = async (file?: File) => {
    if (!file) return;
    const raw = await file.text();
    try {
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(raw);
        const importedSegs: TimingSegment[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.segments)
            ? parsed.segments
            : [];
        if (importedSegs.length === 0) throw new Error('empty');
        commitSegments(importedSegs);
        setStatusNotice({
          type: 'ok',
          text: `تم استيراد ${toArabicDigits(importedSegs.length, settings.digitsMode)} مقطعًا من JSON.`,
        });
      } else {
        const blocks = raw.split(/\n\s*\n/);
        const imported: TimingSegment[] = [];
        let ayahCursor = 1;
        for (const block of blocks) {
          const lines = block.trim().split('\n').filter(Boolean);
          const arrowLine = lines.find((l) => l.includes('-->'));
          if (!arrowLine) continue;
          const [startRaw, endRaw] = arrowLine.split('-->');
          const startMs = parseVttTimeToMs(startRaw);
          const endMs = parseVttTimeToMs(endRaw);
          const label = lines[lines.indexOf(arrowLine) + 1] || '';
          const matchAyah = label.match(/ayah:(\d+)/i);
          const ayahNumber = matchAyah ? Number(matchAyah[1]) : ayahCursor++;
          imported.push({
            id: `vtt-${imported.length}`,
            kind: 'ayah',
            ayahNumber,
            startMs,
            endMs,
            confidence: 0.9,
            source: 'manual',
          });
        }
        if (imported.length === 0) throw new Error('empty');
        commitSegments(imported);
        setStatusNotice({
          type: 'ok',
          text: `تم استيراد ${toArabicDigits(imported.length, settings.digitsMode)} مقطعًا من VTT.`,
        });
      }
    } catch {
      setStatusNotice({
        type: 'error',
        text: 'صيغة الملف المستورد غير صالحة (المطلوب JSON أو VTT).',
      });
    }
  };

  const buildTimingPayload = useCallback((): RecitationTiming => {
    const hasWordLevel = segments.some((s) => s.words && s.words.length > 0);
    const confidenceAvg = segments.length
      ? Number((segments.reduce((a, b) => a + b.confidence, 0) / segments.length).toFixed(2))
      : 0;
    return {
      version: 3,
      recitationId: recitation.id,
      surahNumber: recitation.surahNumber,
      quranVersion: QURAN_VERSION,
      timingMode: segments.length === 0 ? 'none' : hasWordLevel ? 'word' : 'verse',
      source: 'hybrid',
      confidenceAvg,
      segments,
      updatedAt: Date.now(),
      updatedBy: currentUserId,
    };
  }, [segments, recitation.id, recitation.surahNumber, currentUserId]);

  const handleExportJson = () => {
    const payload = buildTimingPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `timings-surah-${recitation.surahNumber}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  };

  const handleExportVtt = () => {
    const vtt = exportSegmentsToVtt(segments);
    const blob = new Blob([vtt], { type: 'text/vtt' });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `timings-surah-${recitation.surahNumber}.vtt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  };

  const timingDraft = useMemo(() => buildTimingPayload(), [buildTimingPayload]);

  const validation = useMemo(
    () => validateRecitationTiming(timingDraft, surahMeta.ayahCount, durationMs),
    [timingDraft, surahMeta.ayahCount, durationMs]
  );

  const handleSave = async () => {
    if (!validation.valid) {
      setStatusNotice({
        type: 'error',
        text: validation.errors[0]?.message || 'يرجى إصلاح الأخطاء الزمنية قبل الحفظ.',
      });
      return;
    }
    setSaving(true);
    try {
      const payload = buildTimingPayload();
      await saveRecitationTimingV2(recitation.id, payload, currentUserId);
      try {
        localStorage.removeItem(`${DRAFT_PREFIX}${recitation.id}`);
        localStorage.removeItem(`fareed_sync_draft_v2_${recitation.id}`);
      } catch {
        // ignore
      }
      onSaved(payload);
      onClose();
    } catch {
      setStatusNotice({
        type: 'error',
        text: 'تعذر حفظ التوقيتات على السحابة. بقيت المسودة محفوظة محليًا على جهازك.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const progressRatio = durationMs > 0 ? Math.min(1, Math.max(0, currentMs / durationMs)) : 0;

  return (
    <div
      className={
        embedded
          ? 'min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col'
          : 'fixed inset-0 z-50 bg-[var(--canvas)] text-[var(--ink)] flex flex-col overflow-hidden'
      }
      role={embedded ? undefined : 'dialog'}
      aria-modal={embedded ? undefined : 'true'}
      aria-label="استوديو ضبط التزامن"
    >
      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) setDurationMs(Math.round(dur * 1000));
        }}
        onEnded={() => setIsPlaying(false)}
      />
      <input
        ref={localFileRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => handleAnalyzeLocalFile(e.target.files?.[0])}
      />
      <input
        ref={importFileRef}
        type="file"
        accept=".json,.vtt"
        className="hidden"
        onChange={(e) => handleImportFile(e.target.files?.[0])}
      />

      <header className="sticky top-0 z-20 px-4 sm:px-6 py-3 bg-[var(--glass)] backdrop-blur-md border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2 shrink-0 pt-safe">
        <div className="flex items-center gap-2 min-w-0">
          <IconButton label="إغلاق الاستوديو" variant="ghost" onClick={onClose}>
            <ChevronRight className="w-5 h-5" />
          </IconButton>

          <div className="min-w-0">
            <h1 className="font-amiri text-base sm:text-lg font-bold text-[var(--ink)] truncate">
              استوديو التزامن — سورة {surahMeta.name}
            </h1>
            <p className="text-xs text-[var(--ink-2)]">
              تغطية {toArabicDigits(Math.round(validation.coverageRatio * 100), settings.digitsMode)}٪ · ثقة{' '}
              {toArabicDigits(Math.round(timingDraft.confidenceAvg * 100), settings.digitsMode)}٪
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <IconButton
            label="تراجع"
            variant="surface"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
          >
            <Undo2 className="w-4 h-4" />
          </IconButton>
          <IconButton
            label="إعادة"
            variant="surface"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
          >
            <Redo2 className="w-4 h-4" />
          </IconButton>
          <Button
            variant="primary"
            size="sm"
            loading={saving}
            disabled={!validation.valid}
            onClick={handleSave}
          >
            حفظ التزامن
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 max-w-5xl mx-auto w-full pb-safe">
        {statusNotice && (
          <Surface
            variant="default"
            padding="sm"
            className={`flex items-center justify-between gap-2 text-xs font-semibold ${
              statusNotice.type === 'error'
                ? 'bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)]'
                : statusNotice.type === 'ok'
                  ? 'bg-[var(--success-tint)] border-[var(--success)] text-[var(--success)]'
                  : 'bg-[var(--surface-2)] text-[var(--ink)]'
            }`}
          >
            <span>{statusNotice.text}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              aria-label="إغلاق التنبيه"
              className="p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </Surface>
        )}

        {/* Waveform + Controls */}
        <Surface variant="elevated" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                icon={
                  isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )
                }
                onClick={handleTogglePlay}
              >
                {isPlaying ? 'إيقاف (P)' : 'تشغيل (P)'}
              </Button>
              <span className="text-xs font-semibold tabular-nums text-[var(--ink)]" dir="ltr">
                {formatPreciseClockMs(currentMs, settings.digitsMode)} /{' '}
                {formatPreciseClockMs(durationMs, settings.digitsMode)}
              </span>
              <div className="flex items-center gap-0.5 bg-[var(--surface-2)] border border-[var(--line)] rounded-sm p-0.5" dir="ltr">
                {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => handleSetPlaybackSpeed(sp)}
                    className={`px-2 py-0.5 rounded-sm text-[11px] font-semibold cursor-pointer ${
                      playbackSpeed === sp
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                loading={aiAligning}
                icon={<Sparkles className="w-4 h-4" />}
                onClick={handleRunGeminiAlignment}
              >
                مزامنة ذكية (AI)
              </Button>
              <Button
                variant={voiceListening ? 'primary' : 'secondary'}
                size="sm"
                icon={
                  voiceListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4 text-[var(--primary)]" />
                  )
                }
                onClick={handleToggleVoiceTracking}
              >
                {voiceListening ? 'إيقاف الاستماع' : 'تتبّع صوتي حيّ'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={analyzingLocal}
                icon={<FileAudio className="w-4 h-4 text-[var(--primary)]" />}
                onClick={() => localFileRef.current?.click()}
              >
                تحليل موجة
              </Button>
              {valleysMs.length > 0 && segments.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleSnapAllToValleys}
                >
                  ضبط بالسكتات
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={aligning}
                icon={<Wand2 className="w-4 h-4 text-[var(--gold)]" />}
                onClick={handleRunServerAlignment}
              >
                محاذاة الخادم
              </Button>
              <div className="flex items-center gap-1 bg-[var(--surface-2)] border border-[var(--line)] rounded-sm p-0.5">
                <IconButton
                  label="تصغير الموجة"
                  variant="ghost"
                  onClick={() => setZoomLevel((z) => (z === 4 ? 2 : 1))}
                >
                  <ZoomOut className="w-4 h-4" />
                </IconButton>
                <span className="text-xs font-semibold px-1">{zoomLevel}x</span>
                <IconButton
                  label="تكبير الموجة"
                  variant="ghost"
                  onClick={() => setZoomLevel((z) => (z === 1 ? 2 : 4))}
                >
                  <ZoomIn className="w-4 h-4" />
                </IconButton>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md bg-[var(--surface-2)] border border-[var(--line)] p-2">
            <div
              style={{ width: `${zoomLevel * 100}%` }}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.min(
                  1,
                  Math.max(0, (rect.right - e.clientX) / Math.max(1, rect.width))
                );
                seekToMs(ratio * durationMs);
              }}
              className="relative h-24 flex items-center gap-[2px] cursor-pointer select-none"
            >
              {(waveformPeaks.length > 0
                ? waveformPeaks
                : Array.from({ length: 120 }, () => 0.28)
              ).map((p, i, arr) => {
                const ratio = i / arr.length;
                const passed = ratio <= progressRatio;
                return (
                  <span
                    key={i}
                    style={{ height: `${Math.max(14, Math.round(p * 88))}%` }}
                    className={`flex-1 rounded-full ${
                      passed ? 'bg-[var(--primary)]' : 'bg-[var(--gold)]/45'
                    }`}
                  />
                );
              })}

              {valleysMs.map((vMs, idx) => (
                <span
                  key={idx}
                  style={{ insetInlineStart: `${(vMs / Math.max(1, durationMs)) * 100}%` }}
                  title="موضع سكتة صوتية"
                  className="pointer-events-none absolute inset-y-0 w-px bg-[var(--success)]"
                />
              ))}

              <span
                style={{ insetInlineStart: `${progressRatio * 100}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--primary)]"
              />
            </div>
          </div>

          {(voiceListening || liveTranscript) && (
            <div className="p-3 rounded-md bg-[var(--primary-tint)] border border-[var(--primary)]/40 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--primary-deep)]">
                <span className="flex items-center gap-1.5">
                  <Mic className={`w-3.5 h-3.5 ${voiceListening ? 'animate-pulse text-[var(--danger)]' : ''}`} />
                  {voiceListening ? 'يتم الآن التعرّف الصوتي المباشر (مثل جوجل)...' : 'آخر نص تم التعرّف عليه'}
                </span>
                {matchedAyahPreview && (
                  <span className="tabular-nums">
                    المطابقة: آية {toArabicDigits(matchedAyahPreview, settings.digitsMode)}
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-[var(--ink)] font-quran">
                {liveTranscript || 'بانتظار سماع التلاوة...'}
              </p>
            </div>
          )}

          <div className="p-3 rounded-md bg-[var(--surface-2)] border border-[var(--line)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  icon={<Sparkles className="w-4 h-4" />}
                  onClick={handleLiveTapMark}
                >
                  {tapActiveStartMs === null
                    ? `وسم الآية ${toArabicDigits(nextAyahToTap, settings.digitsMode)} (مسافة)`
                    : `إغلاق الآية ${toArabicDigits(nextAyahToTap, settings.digitsMode)} وبدء التالية`}
                </Button>
                <div className="flex items-center gap-1.5">
                  <label className="text-xs text-[var(--ink-2)]" htmlFor="sync-jump-ayah">
                    آية:
                  </label>
                  <select
                    id="sync-jump-ayah"
                    value={nextAyahToTap}
                    onChange={(e) => setNextAyahToTap(Number(e.target.value) || 1)}
                    className="h-9 px-2 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs font-semibold text-[var(--ink)]"
                  >
                    {Array.from({ length: surahMeta.ayahCount }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {toArabicDigits(n, settings.digitsMode)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  checked={snapToValleys}
                  onChange={setSnapToValleys}
                  ariaLabel="التقاط السكتات تلقائيًا"
                />
                <span className="text-xs font-semibold text-[var(--ink)]">
                  التقاط السكتات
                </span>
              </div>
            </div>

            {/* Fast mistake-recovery row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="secondary" size="sm" onClick={handleRepeatAyah}>
                  إعادة آية (R)
                </Button>
                <Button variant="secondary" size="sm" onClick={handleSkipAyah}>
                  تخطّي آية (S)
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={segments.length === 0}
                  onClick={handleDeleteLastSegment}
                >
                  حذف آخر وسم
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={segments.length === 0}
                  onClick={handleAutoHeal}
                >
                  إصلاح التداخلات
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Upload className="w-4 h-4" />}
                  onClick={() => importFileRef.current?.click()}
                >
                  استيراد JSON/VTT
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Download className="w-4 h-4" />}
                  onClick={handleExportJson}
                >
                  JSON
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Download className="w-4 h-4" />}
                  onClick={handleExportVtt}
                >
                  VTT
                </Button>
              </div>
            </div>
          </div>
        </Surface>

        {/* Validation Banner */}
        <Surface variant="default" padding="md" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex items-center gap-2">
              {validation.valid ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[var(--danger)]" />
              )}
              <span>
                {validation.valid
                  ? 'صحة التسلسل الزمني محققة وجاهزة للنشر'
                  : `توجد ${toArabicDigits(validation.errors.length, settings.digitsMode)} أخطاء يجب إصلاحها`}
              </span>
            </span>

            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => handleAddSegment('ayah')}
            >
              إضافة مقطع آية
            </Button>
          </div>

          {validation.errors.slice(0, 3).map((err, i) => (
            <p key={i} className="text-xs font-semibold text-[var(--danger)]">
              • {err.message}
            </p>
          ))}
          {validation.warnings.slice(0, 2).map((w, i) => (
            <p key={i} className="text-xs text-[var(--warning)]">
              • {w.message}
            </p>
          ))}
        </Surface>

        {/* Segments List */}
        <section className="space-y-2.5">
          {segments.length === 0 ? (
            <Surface variant="default" padding="lg" className="text-center space-y-2">
              <Sliders className="w-7 h-7 text-[var(--gold)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--ink)]">لا توجد مقاطع زمنية بعد</p>
              <p className="text-xs text-[var(--ink-2)]">
                شغّل التلاوة واضغط «مسافة» مع بداية ونهاية كل آية، أو استورد ملف JSON / VTT.
              </p>
            </Surface>
          ) : (
            segments.map((seg, idx) => {
              const isSelected = selectedSegIdx === idx;
              const isExpanded = expandedWordsIdx === idx;
              const verse = seg.ayahNumber ? verses.find((v) => v.id === seg.ayahNumber) : undefined;

              return (
                <Surface
                  key={seg.id}
                  variant="default"
                  padding="md"
                  className={`space-y-2.5 ${
                    isSelected ? 'bg-[var(--primary-tint)] border-[var(--primary)]' : ''
                  }`}
                >
                  <div
                    onClick={() => setSelectedSegIdx(idx)}
                    className="flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <IconButton
                        label="تشغيل هذا المقطع"
                        variant="primary"
                        onClick={() => {
                          seekToMs(seg.startMs);
                          if (audioRef.current?.paused) {
                            audioRef.current.play().catch(() => {});
                            setIsPlaying(true);
                          }
                        }}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </IconButton>

                      <span className="font-amiri text-sm font-bold text-[var(--primary)]">
                        {seg.kind === 'ayah' && seg.ayahNumber
                          ? `الآية ${toArabicDigits(seg.ayahNumber, settings.digitsMode)}`
                          : seg.kind === 'basmalah'
                            ? 'البسملة'
                            : seg.kind === 'istiazah'
                              ? 'الاستعاذة'
                              : 'وقفة'}
                      </span>

                      <span className="text-xs font-semibold px-2 py-0.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)]">
                        ثقة {toArabicDigits(Math.round(seg.confidence * 100), settings.digitsMode)}٪
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {seg.kind === 'ayah' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            isExpanded ? setExpandedWordsIdx(null) : handleGenerateWordsForSegment(idx)
                          }
                        >
                          {seg.words?.length
                            ? isExpanded
                              ? 'إخفاء الكلمات'
                              : `الكلمات (${toArabicDigits(seg.words.length, settings.digitsMode)})`
                            : 'توقيت الكلمات'}
                        </Button>
                      )}

                      <IconButton
                        label="حذف المقطع"
                        variant="ghost"
                        onClick={() => commitSegments(segments.filter((_, i) => i !== idx))}
                        className="text-[var(--danger)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </IconButton>
                    </div>
                  </div>

                  {verse && (
                    <p className="text-xs font-quran text-[var(--ink-2)] truncate">
                      {verse.text}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs" dir="ltr">
                    <div className="p-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-between gap-1">
                      <span className="font-semibold">
                        Start: {formatPreciseClockMs(seg.startMs, 'latin')}
                      </span>
                      <div className="flex items-center gap-1">
                        {[-100, -10, 10, 100].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleNudgeSegment(idx, 'startMs', d)}
                            className="px-2 py-1 rounded-sm bg-[var(--surface)] border border-[var(--line)] font-semibold cursor-pointer hover:border-[var(--primary)]"
                          >
                            {d > 0 ? `+${d}` : d}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-between gap-1">
                      <span className="font-semibold">
                        End: {formatPreciseClockMs(seg.endMs, 'latin')}
                      </span>
                      <div className="flex items-center gap-1">
                        {[-100, -10, 10, 100].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleNudgeSegment(idx, 'endMs', d)}
                            className="px-2 py-1 rounded-sm bg-[var(--surface)] border border-[var(--line)] font-semibold cursor-pointer hover:border-[var(--primary)]"
                          >
                            {d > 0 ? `+${d}` : d}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {isExpanded && seg.words && verse && (
                    <div className="p-2.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] flex flex-wrap gap-1.5">
                      {seg.words.map((w, wIdx) => (
                        <div
                          key={w.wordIndex}
                          className="px-2.5 py-1 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs flex items-center gap-1.5"
                        >
                          <span className="font-quran">{verse.words[wIdx] || ''}</span>
                          <span className="text-xs text-[var(--ink-2)]" dir="ltr">
                            {formatPreciseClockMs(w.startMs, 'latin')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Surface>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
};
