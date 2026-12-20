import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import type { Recitation } from '../types';
import {
  cacheAudioFile,
  clearAllCachedAudio,
  removeCachedAudio,
} from './audioCache';

const META_STORAGE_KEY = 'fareed_downloads_meta_v3';
const MAX_CONCURRENT = 2;

export interface DownloadMetadata {
  recitationId: string;
  surahNumber: number;
  surahName: string;
  audioUrl: string;
  sha256?: string;
  bytes: number;
  downloadedAt: number;
}

export type DownloadTaskStatus = 'queued' | 'downloading' | 'completed' | 'failed' | 'cancelled';

export interface DownloadTask {
  recitationId: string;
  surahNumber: number;
  surahName: string;
  audioUrl: string;
  progressPct: number;
  status: DownloadTaskStatus;
  error?: string;
}

type Listener = (snapshot: {
  tasks: Record<string, DownloadTask>;
  metadata: Record<string, DownloadMetadata>;
}) => void;

function readMetaStorage(): Record<string, DownloadMetadata> {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DownloadMetadata>) : {};
  } catch {
    return {};
  }
}

function writeMetaStorage(meta: Record<string, DownloadMetadata>): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore quota errors
  }
}

export async function checkWifiAllowed(wifiOnly: boolean): Promise<boolean> {
  if (!wifiOnly) return true;
  try {
    if (Capacitor.isNativePlatform()) {
      const status = await Network.getStatus();
      return status.connected && status.connectionType === 'wifi';
    }
    const conn = (navigator as unknown as { connection?: { type?: string } }).connection;
    if (!conn || !conn.type) return navigator.onLine;
    return conn.type === 'wifi' || conn.type === 'ethernet';
  } catch {
    return navigator.onLine;
  }
}

class DownloadManagerSingleton {
  private tasks: Record<string, DownloadTask> = {};
  private metadata: Record<string, DownloadMetadata> = readMetaStorage();
  private queue: Array<{ recitation: Recitation; controller: AbortController }> = [];
  private activeControllers = new Map<string, AbortController>();
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({ tasks: { ...this.tasks }, metadata: { ...this.metadata } });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = { tasks: { ...this.tasks }, metadata: { ...this.metadata } };
    for (const l of this.listeners) l(snapshot);
  }

  getMetadata(): Record<string, DownloadMetadata> {
    return { ...this.metadata };
  }

  enqueue(recitation: Recitation): void {
    if (!recitation.audioUrl) return;
    if (
      this.activeControllers.has(recitation.id) ||
      this.queue.some((q) => q.recitation.id === recitation.id)
    ) {
      return;
    }

    const controller = new AbortController();
    this.tasks[recitation.id] = {
      recitationId: recitation.id,
      surahNumber: recitation.surahNumber,
      surahName: recitation.surahName,
      audioUrl: recitation.audioUrl,
      progressPct: 0,
      status: 'queued',
    };
    this.queue.push({ recitation, controller });
    this.emit();
    this.pumpQueue();
  }

  cancel(recitationId: string): void {
    this.queue = this.queue.filter((q) => q.recitation.id !== recitationId);
    const active = this.activeControllers.get(recitationId);
    if (active) {
      active.abort();
      this.activeControllers.delete(recitationId);
    }
    if (this.tasks[recitationId]) {
      this.tasks[recitationId] = {
        ...this.tasks[recitationId],
        status: 'cancelled',
      };
      this.emit();
    }
  }

  async remove(recitationId: string, audioUrl: string): Promise<void> {
    this.cancel(recitationId);
    await removeCachedAudio(audioUrl);
    delete this.tasks[recitationId];
    delete this.metadata[recitationId];
    writeMetaStorage(this.metadata);
    this.emit();
  }

  async clearAll(): Promise<void> {
    for (const id of Array.from(this.activeControllers.keys())) {
      this.cancel(id);
    }
    this.queue = [];
    this.tasks = {};
    this.metadata = {};
    writeMetaStorage({});
    await clearAllCachedAudio();
    this.emit();
  }

  private pumpQueue(): void {
    while (this.activeControllers.size < MAX_CONCURRENT && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      this.runTask(next.recitation, next.controller);
    }
  }

  private async runTask(recitation: Recitation, controller: AbortController): Promise<void> {
    this.activeControllers.set(recitation.id, controller);
    this.tasks[recitation.id] = {
      recitationId: recitation.id,
      surahNumber: recitation.surahNumber,
      surahName: recitation.surahName,
      audioUrl: recitation.audioUrl,
      progressPct: 3,
      status: 'downloading',
    };
    this.emit();

    try {
      const ok = await cacheAudioFile(
        recitation.audioUrl,
        (pct) => {
          if (!controller.signal.aborted && this.tasks[recitation.id]) {
            this.tasks[recitation.id] = {
              ...this.tasks[recitation.id],
              progressPct: pct,
              status: 'downloading',
            };
            this.emit();
          }
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      if (ok) {
        this.tasks[recitation.id] = {
          ...this.tasks[recitation.id],
          progressPct: 100,
          status: 'completed',
        };
        this.metadata[recitation.id] = {
          recitationId: recitation.id,
          surahNumber: recitation.surahNumber,
          surahName: recitation.surahName,
          audioUrl: recitation.audioUrl,
          sha256: recitation.sha256,
          bytes: Math.round((recitation.duration || 0) * 16_000),
          downloadedAt: Date.now(),
        };
        writeMetaStorage(this.metadata);
      } else {
        this.tasks[recitation.id] = {
          ...this.tasks[recitation.id],
          status: 'failed',
          error: 'تعذّر حفظ التلاوة على الجهاز',
        };
      }
    } catch {
      if (!controller.signal.aborted) {
        this.tasks[recitation.id] = {
          ...this.tasks[recitation.id],
          status: 'failed',
          error: 'انقطع الاتصال أثناء التنزيل',
        };
      }
    } finally {
      this.activeControllers.delete(recitation.id);
      this.emit();
      this.pumpQueue();
    }
  }
}

export const downloadManager = new DownloadManagerSingleton();
