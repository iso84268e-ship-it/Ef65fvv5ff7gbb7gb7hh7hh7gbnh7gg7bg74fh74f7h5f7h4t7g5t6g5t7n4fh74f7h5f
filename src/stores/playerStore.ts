import { create } from 'zustand';
import type {
  AbLoopState,
  AdhanVoice,
  AppMakerConfig,
  Recitation,
  ReciterProfile,
  SleepTimerState,
} from '../types';
import {
  DEFAULT_ADHAN_VOICES,
  getSelectedAdhanVoiceId,
  setSelectedAdhanVoiceId as persistSelectedAdhanVoiceId,
} from '../data/adhanVoices';
import { BUNDLED_RECITATIONS, mergeRecitations } from '../data/bundledRecitations';
import { DEFAULT_MAKER_CONFIG, DEFAULT_RECITER_PROFILE } from '../services/firebase';

interface PlayerStoreState {
  recitations: Recitation[];
  reciterProfile: ReciterProfile;
  makerConfig: AppMakerConfig;
  adhanVoices: AdhanVoice[];
  selectedAdhanVoiceId: string | null;
  selectedSurahNumber: number;
  deepLinkAyah: number | null;
  resolvedAudioUrl: string;
  isPlaying: boolean;
  durationSec: number;
  currentTimeSec: number;
  sleepTimer: SleepTimerState;
  abLoop: AbLoopState;

  setRecitations: (recs: Recitation[]) => void;
  setReciterProfile: (profile: ReciterProfile) => void;
  setMakerConfig: (config: AppMakerConfig) => void;
  setAdhanVoices: (voices: AdhanVoice[]) => void;
  setSelectedAdhanVoiceId: (id: string) => void;
  setSelectedSurahNumber: (surahNumber: number) => void;
  setDeepLinkAyah: (ayah: number | null) => void;
  setResolvedAudioUrl: (url: string) => void;
  setIsPlaying: (playing: boolean) => void;
  setDurationSec: (sec: number) => void;
  setCurrentTimeSec: (sec: number) => void;
  setSleepTimer: (timer: SleepTimerState) => void;
  clearSleepTimer: () => void;
  setAbLoop: (loop: Partial<AbLoopState>) => void;
  clearAbLoop: () => void;
}

const DEFAULT_SLEEP_TIMER: SleepTimerState = {
  mode: null,
  minutes: null,
  endsAtEpochMs: null,
  fadeOutSeconds: 10,
};

const DEFAULT_AB_LOOP: AbLoopState = {
  enabled: false,
  startSec: null,
  endSec: null,
};

export const usePlayerStore = create<PlayerStoreState>((set) => ({
  recitations: BUNDLED_RECITATIONS,
  reciterProfile: DEFAULT_RECITER_PROFILE,
  makerConfig: DEFAULT_MAKER_CONFIG,
  adhanVoices: DEFAULT_ADHAN_VOICES,
  selectedAdhanVoiceId: getSelectedAdhanVoiceId(),
  selectedSurahNumber: BUNDLED_RECITATIONS[0]?.surahNumber ?? 1,
  deepLinkAyah: null,
  resolvedAudioUrl: '',
  isPlaying: false,
  durationSec: 0,
  currentTimeSec: 0,
  sleepTimer: DEFAULT_SLEEP_TIMER,
  abLoop: DEFAULT_AB_LOOP,

  setRecitations: (recitations) => set({ recitations: mergeRecitations(recitations) }),
  setReciterProfile: (reciterProfile) => set({ reciterProfile }),
  setMakerConfig: (makerConfig) => set({ makerConfig }),
  setAdhanVoices: (adhanVoices) => set({ adhanVoices }),
  setSelectedAdhanVoiceId: (selectedAdhanVoiceId) => {
    persistSelectedAdhanVoiceId(selectedAdhanVoiceId);
    set({ selectedAdhanVoiceId });
  },
  setSelectedSurahNumber: (selectedSurahNumber) => set({ selectedSurahNumber }),
  setDeepLinkAyah: (deepLinkAyah) => set({ deepLinkAyah }),
  setResolvedAudioUrl: (resolvedAudioUrl) => set({ resolvedAudioUrl }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setDurationSec: (durationSec) => set({ durationSec }),
  setCurrentTimeSec: (currentTimeSec) => set({ currentTimeSec }),
  setSleepTimer: (sleepTimer) => set({ sleepTimer }),
  clearSleepTimer: () => set({ sleepTimer: DEFAULT_SLEEP_TIMER }),
  setAbLoop: (partial) =>
    set((s) => ({ abLoop: { ...s.abLoop, ...partial } })),
  clearAbLoop: () => set({ abLoop: DEFAULT_AB_LOOP }),
}));
