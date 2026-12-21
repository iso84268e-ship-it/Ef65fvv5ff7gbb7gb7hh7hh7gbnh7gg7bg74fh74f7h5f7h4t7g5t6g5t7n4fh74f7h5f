import type { QuranVerse, Recitation, RecitationTiming } from '../types';
import { getSurahMeta, getSurahVerses } from '../data/quranData';
import {
  buildAssistedWordTimings,
  computeBlobSha256,
  refineTimingWithSilenceValleys,
  requestGeminiAlignment,
  validateRecitationTiming,
} from '../utils/quranSync';
import {
  analyzePcmAndAlign,
  detectSurahFromFilename,
  type LocalAlignmentResult,
} from '../utils/localAudioAlign';
import { auth, saveRecitationTimingV2 } from './firebase';
import { createStudioRecitation, resolveVerifiedDurationSec } from './studioActions';
import { formatMediaUploadError } from './mediaUpload';
import type { LocalAudioWorkerMessage, LocalAudioWorkerRequest } from '../workers/localAudioSync.worker';

export type LocalSyncPhase =
  | 'queued'
  | 'fetching'
  | 'probing'
  | 'analyzing'
  | 'transcribing'
  | 'validating'
  | 'ready'
  | 'uploading'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface LocalSyncJob {
  id: string;
  mode: 'upload' | 'existing';
  filename: string;
  recitationId?: string;
  audioUrl?: string;
  surahNumber: number | null;
  surahName: string;
  rewaya: string;
  status: 'published' | 'needs_review' | 'draft';
  autoUpload: boolean;
  autoTranscribe: boolean;
  phase: LocalSyncPhase;
  progress: number; // 0..100
  statusText: string;
  durationSec: number | null;
  durationMs: number | null;
  sha256: string;
  waveformPeaks: number[];
  valleysCount: number;
  snappedBoundaries: number;
  totalBoundaries: number;
  transcript: string;
  usedTranscription: boolean;
  timing: RecitationTiming | null;
  uploadedRecitationId: string | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LocalSyncSnapshot {
  jobs: LocalSyncJob[];
  isRunning: boolean;
  activeJobId: string | null;
  autoUploadDefault: boolean;
  autoTranscribeDefault: boolean;
}

const PREFS_KEY = 'fareed_local_preupload_prefs_v1';
const MAX_STT_BYTES = 18 * 1024 * 1024;

interface JobInternalPayload {
  file?: File;
  actorUid: string;
  onNotify?: (message: string, kind: 'success' | 'info' | 'warning' | 'danger') => void;
}

function readPrefs(): { autoUpload: boolean; autoTranscribe: boolean } {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { autoUpload: true, autoTranscribe: true };
    const parsed = JSON.parse(raw) as Partial<{ autoUpload: boolean; autoTranscribe: boolean }>;
    return {
      autoUpload: parsed.autoUpload !== false,
      autoTranscribe: parsed.autoTranscribe !== false,
    };
  } catch {
    return { autoUpload: true, autoTranscribe: true };
  }
}

function savePrefs(prefs: { autoUpload: boolean; autoTranscribe: boolean }): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف للتحويل الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

function createJobId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function probeBlobDurationFallback(blob: Blob): Promise<number | null> {
  if (typeof Audio === 'undefined' || typeof URL === 'undefined') return null;
  return new Promise((resolve) => {
    const objUrl = URL.createObjectURL(blob);
    const audio = new Audio();
    const timer = window.setTimeout(() => {
      audio.src = '';
      URL.revokeObjectURL(objUrl);
      resolve(null);
    }, 5000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = resolveVerifiedDurationSec(audio.duration);
      audio.src = '';
      URL.revokeObjectURL(objUrl);
      resolve(dur);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      audio.src = '';
      URL.revokeObjectURL(objUrl);
      resolve(null);
    };
    audio.src = objUrl;
  });
}

/**
 * Decodes an audio Blob via Web Audio API and returns exact durationMs + mono PCM samples.
 */
async function decodeAudioToMonoPcm(
  blob: Blob
): Promise<{ samples: Float32Array; sampleRate: number; durationMs: number }> {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    throw new Error('متصفحك لا يدعم تحليل الصوت محليًا (Web Audio API).');
  }
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const durationMs = Math.round(decoded.duration * 1000);
    // Copy channel 0 into a standalone transferable Float32Array
    const src = decoded.getChannelData(0);
    const samples = new Float32Array(src.length);
    samples.set(src);
    // Mix in second channel gently for stereo studio masters so quiet sides aren't lost
    if (decoded.numberOfChannels > 1) {
      const ch2 = decoded.getChannelData(1);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = (samples[i] + ch2[i]) * 0.5;
      }
    }
    return { samples, sampleRate: decoded.sampleRate, durationMs };
  } finally {
    await ctx.close().catch(() => {});
  }
}

class LocalPreUploadSyncManager {
  private jobs: LocalSyncJob[] = [];
  private payloads = new Map<string, JobInternalPayload>();
  private listeners = new Set<(snap: LocalSyncSnapshot) => void>();
  private worker: Worker | null = null;
  private workerReqId = 0;
  private pendingWorkerCalls = new Map<
    number,
    {
      resolve: (res: LocalAlignmentResult) => void;
      reject: (err: Error) => void;
      onProgress: (pct: number) => void;
    }
  >();
  private cancelledIds = new Set<string>();
  private isProcessing = false;
  private activeJobId: string | null = null;
  private prefs = readPrefs();

  private beforeUnloadHandler = (e: BeforeUnloadEvent) => {
    if (this.isProcessing) {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.beforeUnloadHandler);
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  public getSnapshot(): LocalSyncSnapshot {
    return {
      jobs: [...this.jobs],
      isRunning: this.isProcessing,
      activeJobId: this.activeJobId,
      autoUploadDefault: this.prefs.autoUpload,
      autoTranscribeDefault: this.prefs.autoTranscribe,
    };
  }

  public subscribe(listener: (snap: LocalSyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setPreferences(next: Partial<{ autoUpload: boolean; autoTranscribe: boolean }>): void {
    this.prefs = { ...this.prefs, ...next };
    savePrefs(this.prefs);
    this.emit();
  }

  private updateJob(id: string, patch: Partial<LocalSyncJob>): void {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return;
    this.jobs[idx] = {
      ...this.jobs[idx],
      ...patch,
      updatedAt: Date.now(),
    };
    this.emit();
  }

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      this.worker = new Worker(new URL('../workers/localAudioSync.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (evt: MessageEvent<LocalAudioWorkerMessage>) => {
        const data = evt.data;
        const call = this.pendingWorkerCalls.get(data.id);
        if (!call) return;
        if (data.type === 'progress') {
          call.onProgress(data.pct);
        } else if (data.type === 'done') {
          this.pendingWorkerCalls.delete(data.id);
          call.resolve(data.result);
        } else if (data.type === 'error') {
          this.pendingWorkerCalls.delete(data.id);
          call.reject(new Error(data.message));
        }
      };
      this.worker.onerror = () => {
        for (const [, pending] of this.pendingWorkerCalls) {
          pending.reject(new Error('تعذر تشغيل معالج الخلفية.'));
        }
        this.pendingWorkerCalls.clear();
        this.worker = null;
      };
      return this.worker;
    } catch {
      return null;
    }
  }

  private async runLocalAlignmentOffThread(params: {
    recitationId: string;
    surahNumber: number;
    samples: Float32Array;
    sampleRate: number;
    durationMs: number;
    verses: QuranVerse[];
    hasBasmalahHeader: boolean;
    onProgress: (pct: number) => void;
  }): Promise<LocalAlignmentResult> {
    const worker = this.getWorker();
    if (!worker) {
      return analyzePcmAndAlign(params);
    }
    const id = ++this.workerReqId;
    return new Promise<LocalAlignmentResult>((resolve, reject) => {
      this.pendingWorkerCalls.set(id, { resolve, reject, onProgress: params.onProgress });
      const req: LocalAudioWorkerRequest = {
        id,
        recitationId: params.recitationId,
        surahNumber: params.surahNumber,
        samples: params.samples,
        sampleRate: params.sampleRate,
        durationMs: params.durationMs,
        verses: params.verses,
        hasBasmalahHeader: params.hasBasmalahHeader,
      };
      // Transfer underlying buffer zero-copy so UI stays responsive
      worker.postMessage(req, [params.samples.buffer]);
    }).catch(() => {
      // Safe fallback on main thread if worker errored out
      return analyzePcmAndAlign({
        ...params,
        onProgress: params.onProgress,
      });
    });
  }

  /**
   * Queues one or more local audio files for automatic background Local Pre-Upload Sync.
   * Detects surah number automatically from filename when surahNumberOverride is omitted.
   */
  public enqueueFiles(
    files: File[],
    options: {
      surahNumberOverride?: number;
      rewaya?: string;
      status?: 'published' | 'needs_review' | 'draft';
      autoUpload?: boolean;
      autoTranscribe?: boolean;
      actorUid: string;
      onNotify?: (message: string, kind: 'success' | 'info' | 'warning' | 'danger') => void;
    }
  ): string[] {
    const createdIds: string[] = [];
    const now = Date.now();

    for (const file of files) {
      const detectedSurah = options.surahNumberOverride || detectSurahFromFilename(file.name);
      const surahMeta = detectedSurah ? getSurahMeta(detectedSurah) : null;
      const id = createJobId('local-sync');

      const job: LocalSyncJob = {
        id,
        mode: 'upload',
        filename: file.name,
        surahNumber: detectedSurah,
        surahName: surahMeta ? `سورة ${surahMeta.name}` : 'تحديد تلقائي للسورة…',
        rewaya: options.rewaya?.trim() || 'حفص عن عاصم',
        status: options.status || 'published',
        autoUpload: options.autoUpload ?? this.prefs.autoUpload,
        autoTranscribe: options.autoTranscribe ?? this.prefs.autoTranscribe,
        phase: detectedSurah ? 'queued' : 'failed',
        progress: 0,
        statusText: detectedSurah
          ? 'في انتظار بدء المزامنة المحلية بالخلفية…'
          : 'تعذر التعرف على رقم السورة من اسم الملف — اختر السورة يدويًا ثم أعد المحاولة.',
        durationSec: null,
        durationMs: null,
        sha256: '',
        waveformPeaks: [],
        valleysCount: 0,
        snappedBoundaries: 0,
        totalBoundaries: 0,
        transcript: '',
        usedTranscription: false,
        timing: null,
        uploadedRecitationId: null,
        error: detectedSurah
          ? null
          : 'أعد تسمية الملف برقم السورة أو اسمها (مثل 076.mp3 أو الإنسان.mp3)، أو حددها ثم اضغط إعادة المحاولة.',
        createdAt: now,
        updatedAt: now,
      };

      this.jobs.unshift(job);
      this.payloads.set(id, {
        file,
        actorUid: options.actorUid,
        onNotify: options.onNotify,
      });
      createdIds.push(id);
    }

    this.emit();
    void this.pumpQueue();
    return createdIds;
  }

  /**
   * Queues already-uploaded recitations ("المرفوع الباقي") that need verified timing
   * so they sync automatically in the background without any manual tapping.
   */
  public enqueueExistingRecitations(
    recitations: Recitation[],
    options: {
      autoTranscribe?: boolean;
      actorUid: string;
      onNotify?: (message: string, kind: 'success' | 'info' | 'warning' | 'danger') => void;
    }
  ): string[] {
    const createdIds: string[] = [];
    const now = Date.now();

    for (const rec of recitations) {
      if (rec.isBundled) continue;
      // Avoid queueing duplicates of an already active/queued existing recitation
      const alreadyQueued = this.jobs.some(
        (j) =>
          j.mode === 'existing' &&
          j.recitationId === rec.id &&
          !['completed', 'failed', 'cancelled'].includes(j.phase)
      );
      if (alreadyQueued) continue;

      const surahMeta = getSurahMeta(rec.surahNumber);
      const id = createJobId('existing-sync');

      this.jobs.unshift({
        id,
        mode: 'existing',
        filename: `${rec.surahName} (${rec.rewaya})`,
        recitationId: rec.id,
        audioUrl: rec.audioUrl,
        surahNumber: rec.surahNumber,
        surahName: `سورة ${surahMeta.name}`,
        rewaya: rec.rewaya,
        status: rec.status || 'published',
        autoUpload: true,
        autoTranscribe: options.autoTranscribe ?? this.prefs.autoTranscribe,
        phase: 'queued',
        progress: 0,
        statusText: 'في قائمة المزامنة التلقائية بالخلفية…',
        durationSec: resolveVerifiedDurationSec(rec.duration),
        durationMs: rec.durationMs || (rec.duration ? Math.round(rec.duration * 1000) : null),
        sha256: rec.sha256 || '',
        waveformPeaks: rec.waveformPeaks || [],
        valleysCount: 0,
        snappedBoundaries: 0,
        totalBoundaries: 0,
        transcript: '',
        usedTranscription: false,
        timing: null,
        uploadedRecitationId: null,
        error: null,
        createdAt: now,
        updatedAt: now,
      });

      this.payloads.set(id, {
        actorUid: options.actorUid,
        onNotify: options.onNotify,
      });
      createdIds.push(id);
    }

    this.emit();
    void this.pumpQueue();
    return createdIds;
  }

  public assignSurahAndRetry(jobId: string, surahNumber: number): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    const meta = getSurahMeta(surahNumber);
    this.cancelledIds.delete(jobId);
    this.updateJob(jobId, {
      surahNumber,
      surahName: `سورة ${meta.name}`,
      phase: 'queued',
      progress: 0,
      error: null,
      statusText: 'في انتظار بدء المزامنة المحلية…',
    });
    void this.pumpQueue();
  }

  public retryJob(jobId: string): void {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job || !job.surahNumber) return;
    this.cancelledIds.delete(jobId);
    this.updateJob(jobId, {
      phase: 'queued',
      progress: 0,
      error: null,
      statusText: 'إعادة المحاولة في الخلفية…',
    });
    void this.pumpQueue();
  }

  public cancelJob(jobId: string): void {
    this.cancelledIds.add(jobId);
    this.updateJob(jobId, {
      phase: 'cancelled',
      statusText: 'تم إلغاء المهمة.',
    });
  }

  public clearFinished(): void {
    const finished = new Set(['completed', 'cancelled']);
    const removed = this.jobs.filter((j) => finished.has(j.phase)).map((j) => j.id);
    this.jobs = this.jobs.filter((j) => !finished.has(j.phase));
    for (const id of removed) {
      this.payloads.delete(id);
      this.cancelledIds.delete(id);
    }
    this.emit();
  }

  public async uploadReadyJob(jobId: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    const payload = this.payloads.get(jobId);
    if (!job || !payload || !job.surahNumber) return;
    await this.performPersist(job, payload, job.timing, payload.file);
  }

  private async pumpQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;
    this.emit();

    try {
      while (true) {
        const nextJob = [...this.jobs].reverse().find((j) => j.phase === 'queued');
        if (!nextJob) break;
        this.activeJobId = nextJob.id;
        this.emit();
        await this.processSingleJob(nextJob.id);
      }
    } finally {
      this.isProcessing = false;
      this.activeJobId = null;
      this.emit();
    }
  }

  private async processSingleJob(jobId: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    const payload = this.payloads.get(jobId);
    if (!job || !payload || !job.surahNumber) return;
    if (this.cancelledIds.has(jobId)) return;

    const surahMeta = getSurahMeta(job.surahNumber);

    try {
      // Step 1: Acquire audio Blob
      let audioBlob: Blob | null = payload.file ?? null;
      if (!audioBlob && job.audioUrl) {
        this.updateJob(jobId, {
          phase: 'fetching',
          progress: 5,
          statusText: 'جاري تحميل الملف الصوتي للمزامنة المحلية…',
        });
        const resp = await fetch(job.audioUrl);
        if (!resp.ok) {
          throw new Error('تعذر تحميل الملف الصوتي من الرابط (تحقق من CORS أو صلاحية الرابط).');
        }
        audioBlob = await resp.blob();
      }
      if (!audioBlob) {
        throw new Error('الملف الصوتي غير متاح.');
      }
      if (this.cancelledIds.has(jobId)) return;

      // Step 2: Measure duration + SHA-256 + optional local PCM decode (never blocks upload)
      this.updateJob(jobId, {
        phase: 'probing',
        progress: 14,
        statusText: 'جاري قراءة مدة الملف الصوتي وتجهيزه للرفع…',
      });
      const [sha256, verses] = await Promise.all([
        job.sha256 ? Promise.resolve(job.sha256) : computeBlobSha256(audioBlob).catch(() => ''),
        getSurahVerses(job.surahNumber),
      ]);

      let decoded: { samples: Float32Array; sampleRate: number; durationMs: number } | null = null;
      let durationSec: number | null = null;
      try {
        decoded = await decodeAudioToMonoPcm(audioBlob);
        durationSec = resolveVerifiedDurationSec(decoded.durationMs / 1000);
      } catch {
        // Fallback cleanly to HTML audio metadata probe without failing upload
        durationSec = await probeBlobDurationFallback(audioBlob);
      }
      if (!durationSec) {
        durationSec = await probeBlobDurationFallback(audioBlob);
      }
      if (!durationSec && job.durationSec) {
        durationSec = job.durationSec;
      }
      if (this.cancelledIds.has(jobId)) return;

      const durationMs = decoded?.durationMs ?? (durationSec ? durationSec * 1000 : null);
      this.updateJob(jobId, {
        durationSec,
        durationMs,
        sha256,
      });

      // Step 3 & 4: Optional best-effort local sync + STT — NEVER fails or blocks upload
      let finalTiming: RecitationTiming | null = null;
      let waveformPeaks: number[] = job.waveformPeaks || [];
      let valleysCount = 0;
      let snappedBoundaries = 0;
      let totalBoundaries = 0;
      let transcript = '';
      let usedTranscription = false;

      if (decoded && durationSec) {
        try {
          this.updateJob(jobId, {
            phase: 'analyzing',
            progress: 28,
            statusText: 'جاري محاولة المزامنة المحلية في الخلفية…',
          });

          const localRes = await this.runLocalAlignmentOffThread({
            recitationId: job.recitationId || job.id,
            surahNumber: job.surahNumber,
            samples: decoded.samples,
            sampleRate: decoded.sampleRate,
            durationMs: decoded.durationMs,
            verses,
            hasBasmalahHeader: surahMeta.hasBasmalahHeader,
            onProgress: (pct) => {
              const mapped = 28 + Math.round(pct * 0.32); // 28..60%
              this.updateJob(jobId, { progress: mapped });
            },
          });
          if (this.cancelledIds.has(jobId)) return;

          waveformPeaks = localRes.waveformPeaks || [];
          valleysCount = localRes.valleysMs.length;
          snappedBoundaries = localRes.snappedBoundaries;
          totalBoundaries = localRes.totalBoundaries;
          finalTiming = localRes.timing;

          // Step 4: Optional speech-to-text refinement when online & <= 18MB
          const canRunAutoStt =
            job.autoTranscribe &&
            (typeof navigator === 'undefined' || navigator.onLine) &&
            audioBlob.size <= MAX_STT_BYTES;

          if (canRunAutoStt) {
            try {
              const idToken = (await auth?.currentUser?.getIdToken().catch(() => '')) || '';
              if (idToken) {
                this.updateJob(jobId, {
                  phase: 'transcribing',
                  progress: 65,
                  statusText: 'جاري تحسين المزامنة تلقائيًا…',
                });

                const base64Audio = await blobToBase64(audioBlob);
                const sttRes = await requestGeminiAlignment({
                  idToken,
                  recitationId: job.recitationId || job.id,
                  surahNumber: job.surahNumber,
                  audioBase64: base64Audio,
                  mimeType: audioBlob.type || 'audio/mpeg',
                  verses: verses.map((v) => ({ id: v.id, text: v.text, words: v.words })),
                });

                if (this.cancelledIds.has(jobId)) return;

                if (sttRes.aligned && sttRes.timing && sttRes.timing.segments.length > 0) {
                  const refined =
                    localRes.valleysMs.length >= 2
                      ? refineTimingWithSilenceValleys(sttRes.timing, localRes.valleysMs, 650)
                      : sttRes.timing;

                  const withWords: RecitationTiming = {
                    ...refined,
                    timingMode: 'word',
                    segments: refined.segments.map((seg) => {
                      if (seg.kind !== 'ayah' || !seg.ayahNumber) return seg;
                      const verse = verses.find((v) => v.id === seg.ayahNumber);
                      return verse
                        ? {
                            ...seg,
                            words: buildAssistedWordTimings(seg, verse.words, 'auto_aligned', 0.78),
                          }
                        : seg;
                    }),
                  };
                  const check = validateRecitationTiming(withWords, verses.length, decoded.durationMs);
                  if (check.valid) {
                    finalTiming = withWords;
                    transcript = sttRes.transcript || '';
                    usedTranscription = true;
                  }
                }
              }
            } catch {
              // Ignore STT errors — continue cleanly
            }
          }

          if (this.cancelledIds.has(jobId)) return;

          // Only attach timing if valid; otherwise upload the audio cleanly without timing
          if (finalTiming) {
            const validation = validateRecitationTiming(finalTiming, verses.length, decoded.durationMs);
            if (!validation.valid) {
              finalTiming = null;
            }
          }
        } catch {
          // Ignore any alignment failure and proceed directly to uploading the audio
          finalTiming = null;
        }
      }

      if (this.cancelledIds.has(jobId)) return;

      this.updateJob(jobId, {
        waveformPeaks,
        valleysCount,
        snappedBoundaries,
        totalBoundaries,
        transcript,
        usedTranscription,
        timing: finalTiming,
      });

      // Step 5: Always upload / save immediately regardless of whether sync succeeded
      if (job.autoUpload) {
        await this.performPersist(
          job,
          payload,
          finalTiming,
          payload.file,
          waveformPeaks,
          durationSec,
          sha256
        );
      } else {
        this.updateJob(jobId, {
          phase: 'ready',
          progress: 100,
          statusText: finalTiming
            ? `جاهز للرفع — مع المزامنة (${finalTiming.segments.length} مقطعًا)`
            : 'جاهز للرفع المباشر فورًا',
        });
        payload.onNotify?.(`تجهّزت سورة ${surahMeta.name} — جاهزة للرفع.`, 'success');
      }
    } catch (err) {
      if (this.cancelledIds.has(jobId)) return;
      const msg = formatMediaUploadError(err, 'audio');
      this.updateJob(jobId, {
        phase: 'failed',
        error: msg,
        statusText: msg,
      });
      payload.onNotify?.(`تعذر رفع ${job.surahName}: ${msg}`, 'warning');
    }
  }

  private async performPersist(
    job: LocalSyncJob,
    payload: JobInternalPayload,
    timing: RecitationTiming | null,
    file?: File,
    waveformPeaksOverride?: number[],
    durationSecOverride?: number | null,
    sha256Override?: string
  ): Promise<void> {
    if (!job.surahNumber) return;
    const surahMeta = getSurahMeta(job.surahNumber);

    this.updateJob(job.id, {
      phase: 'uploading',
      progress: 85,
      statusText:
        job.mode === 'existing'
          ? 'جاري حفظ التزامن التلقائي في السحابة…'
          : 'جاري رفع التلاوة مباشرة…',
    });

    if (job.mode === 'existing' && job.recitationId) {
      if (timing && timing.segments.length > 0) {
        await saveRecitationTimingV2(job.recitationId, timing, payload.actorUid);
        this.updateJob(job.id, {
          phase: 'completed',
          progress: 100,
          statusText: `تم حفظ التزامن التلقائي (${timing.segments.length} مقطعًا)`,
        });
        payload.onNotify?.(`تمت مزامنة سورة ${surahMeta.name} وحفظها تلقائيًا.`, 'success');
      } else {
        this.updateJob(job.id, {
          phase: 'completed',
          progress: 100,
          statusText: 'التلاوة مرفوعة ومتاحة — لم تتوفر مزامنة آلية مطابقة لهذه السورة.',
        });
      }
      return;
    }

    const uploadedId = await createStudioRecitation({
      surahNumber: job.surahNumber,
      rewaya: job.rewaya,
      status: job.status,
      file: file ?? null,
      measuredDurationSec: durationSecOverride ?? job.durationSec,
      waveformPeaks: waveformPeaksOverride ?? job.waveformPeaks,
      sha256: sha256Override ?? job.sha256,
      timing: timing ?? undefined,
      actorUid: payload.actorUid,
      onProgress: (pct) => {
        const mapped = 85 + Math.round(pct * 0.14); // 85..99%
        this.updateJob(job.id, {
          progress: mapped,
          statusText: `جاري رفع ${surahMeta.name} (${pct}%)…`,
        });
      },
    });

    this.updateJob(job.id, {
      phase: 'completed',
      progress: 100,
      uploadedRecitationId: uploadedId,
      statusText: timing?.segments.length
        ? `تم الرفع والمزامنة بنجاح (${timing.segments.length} مقطعًا)`
        : 'تم رفع التلاوة مباشرة بنجاح',
    });
    payload.onNotify?.(
      timing?.segments.length
        ? `تم رفع ومزامنة سورة ${surahMeta.name} بنجاح.`
        : `تم رفع سورة ${surahMeta.name} بنجاح.`,
      'success'
    );
  }
}

export const localPreUploadSync = new LocalPreUploadSyncManager();
