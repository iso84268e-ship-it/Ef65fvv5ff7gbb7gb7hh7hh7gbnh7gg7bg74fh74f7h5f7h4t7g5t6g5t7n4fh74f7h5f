import type { QuranVerse } from '../types';
import { analyzePcmAndAlign, type LocalAlignmentResult } from '../utils/localAudioAlign';

export interface LocalAudioWorkerRequest {
  id: number;
  recitationId: string;
  surahNumber: number;
  samples: Float32Array;
  sampleRate: number;
  durationMs: number;
  verses: QuranVerse[];
  hasBasmalahHeader: boolean;
}

export type LocalAudioWorkerMessage =
  | { id: number; type: 'progress'; pct: number }
  | { id: number; type: 'done'; result: LocalAlignmentResult }
  | { id: number; type: 'error'; message: string };

self.onmessage = (event: MessageEvent<LocalAudioWorkerRequest>) => {
  const { id, recitationId, surahNumber, samples, sampleRate, durationMs, verses, hasBasmalahHeader } =
    event.data;

  try {
    const result = analyzePcmAndAlign({
      recitationId,
      surahNumber,
      samples,
      sampleRate,
      durationMs,
      verses,
      hasBasmalahHeader,
      onProgress: (pct) => {
        const msg: LocalAudioWorkerMessage = { id, type: 'progress', pct };
        self.postMessage(msg);
      },
    });
    const done: LocalAudioWorkerMessage = { id, type: 'done', result };
    self.postMessage(done);
  } catch (err) {
    const msg: LocalAudioWorkerMessage = {
      id,
      type: 'error',
      message: err instanceof Error ? err.message : 'فشل التحليل المحلي للملف الصوتي.',
    };
    self.postMessage(msg);
  }
};
