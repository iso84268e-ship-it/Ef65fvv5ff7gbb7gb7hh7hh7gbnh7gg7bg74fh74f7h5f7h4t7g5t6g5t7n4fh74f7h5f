import { create } from 'zustand';
import type { Recitation } from '../types';
import { getCachedAudioList, getCachedStorageBytes } from '../services/audioCache';
import {
  downloadManager,
  type DownloadMetadata,
  type DownloadTask,
} from '../services/downloadManager';

interface DownloadsStoreState {
  downloadedMap: Record<string, boolean>;
  downloadedCount: number;
  totalBytes: number;
  tasks: Record<string, DownloadTask>;
  metadata: Record<string, DownloadMetadata>;
  refreshStats: (urls: string[]) => Promise<void>;
  setTotalBytes: (bytes: number) => void;
  enqueueDownload: (recitation: Recitation) => void;
  cancelDownload: (recitationId: string) => void;
  removeDownload: (recitationId: string, audioUrl: string) => Promise<void>;
  clearAllDownloads: () => Promise<void>;
}

export const useDownloadsStore = create<DownloadsStoreState>((set) => {
  downloadManager.subscribe(({ tasks, metadata }) => {
    set({ tasks, metadata });
  });

  return {
    downloadedMap: {},
    downloadedCount: 0,
    totalBytes: 0,
    tasks: {},
    metadata: downloadManager.getMetadata(),

    refreshStats: async (urls) => {
      try {
        const unique = Array.from(new Set(urls.filter(Boolean)));
        const [map, bytes] = await Promise.all([
          unique.length > 0 ? getCachedAudioList(unique) : Promise.resolve({}),
          getCachedStorageBytes(),
        ]);
        const count = Object.values(map).filter(Boolean).length;
        set({ downloadedMap: map, downloadedCount: count, totalBytes: bytes });
      } catch {
        // ignore read errors
      }
    },

    setTotalBytes: (totalBytes) => set({ totalBytes }),

    enqueueDownload: (recitation) => {
      downloadManager.enqueue(recitation);
    },

    cancelDownload: (recitationId) => {
      downloadManager.cancel(recitationId);
    },

    removeDownload: async (recitationId, audioUrl) => {
      await downloadManager.remove(recitationId, audioUrl);
    },

    clearAllDownloads: async () => {
      await downloadManager.clearAll();
      set({ downloadedMap: {}, downloadedCount: 0, totalBytes: 0 });
    },
  };
});
