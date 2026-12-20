import type { AdhanVoice } from '../types';
import { DEFAULT_ADHAN_VOICES } from '../data/adhanVoices';
import { audioEngine } from '../engines/audioEngine';
import { stopNativeAdhan } from './nativeAdhan';

export interface AdhanPlaybackState {
  visible: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  isMuted: boolean;
  volume: number;
  voice: AdhanVoice | null;
  label: string;
  isTest: boolean;
  error: string | null;
  currentTimeSec: number;
  durationSec: number;
}

type AdhanListener = (state: AdhanPlaybackState) => void;

const INITIAL_STATE: AdhanPlaybackState = {
  visible: false,
  isPlaying: false,
  isLoading: false,
  isMuted: false,
  volume: 1,
  voice: null,
  label: 'حان وقت الأذان',
  isTest: false,
  error: null,
  currentTimeSec: 0,
  durationSec: 0,
};

function resolveAbsoluteUrl(url: string): string {
  if (!url) return '';
  if (typeof window === 'undefined') return url;
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

class AdhanEngineSingleton {
  private audio: HTMLAudioElement | null = null;
  private state: AdhanPlaybackState = { ...INITIAL_STATE };
  private listeners = new Set<AdhanListener>();
  private previousMediaHandlers = false;
  private preloadedUrl = '';

  constructor() {
    if (typeof Audio !== 'undefined') {
      const el = new Audio();
      el.preload = 'auto';
      this.audio = el;
      this.bindEvents(el);
    }
  }

  private bindEvents(el: HTMLAudioElement) {
    el.addEventListener('playing', () => {
      this.update({ isPlaying: true, isLoading: false, error: null });
      this.syncMediaSession();
    });

    el.addEventListener('pause', () => {
      this.update({ isPlaying: false, isLoading: false });
      this.syncMediaSession();
    });

    el.addEventListener('waiting', () => {
      this.update({ isLoading: true });
    });

    el.addEventListener('loadedmetadata', () => {
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      this.update({ durationSec: d });
    });

    el.addEventListener('timeupdate', () => {
      this.update({
        currentTimeSec: Number.isFinite(el.currentTime) ? el.currentTime : 0,
        durationSec: Number.isFinite(el.duration) ? el.duration : this.state.durationSec,
      });
    });

    el.addEventListener('ended', () => {
      this.update({
        isPlaying: false,
        isLoading: false,
        currentTimeSec: 0,
      });
      this.syncMediaSession();
    });

    el.addEventListener('error', () => {
      if (!this.state.visible) return;
      const activeVoice = this.state.voice;
      // If a remote adhan stream fails (e.g. offline), auto-fallback once to the first bundled local voice
      if (activeVoice && !activeVoice.isLocal && !activeVoice.id.startsWith('fallback_')) {
        const localFallback = DEFAULT_ADHAN_VOICES.find((v) => v.isLocal && v.audioUrl);
        if (localFallback && localFallback.audioUrl !== activeVoice.audioUrl) {
          void this.playAdhan(
            { ...localFallback, id: `fallback_${localFallback.id}` },
            { label: this.state.label, isTest: this.state.isTest, autoShow: true }
          );
          return;
        }
      }
      this.update({
        isPlaying: false,
        isLoading: false,
        error: 'تعذّر تشغيل هذا الصوت الآن. اختر أحد الأصوات المحلية للعمل بدون إنترنت.',
      });
    });
  }

  private update(partial: Partial<AdhanPlaybackState>) {
    this.state = { ...this.state, ...partial };
    for (const cb of this.listeners) {
      cb(this.state);
    }
  }

  private syncMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!this.state.visible || !this.state.voice) return;
    try {
      const artworkUrl = `${import.meta.env.BASE_URL || '/'}app-icon-512.png`;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.state.label || 'حان وقت الأذان',
        artist: this.state.voice.name,
        album: 'القارئ فريد حسين — تنبيهات الصلاة والأذكار',
        artwork: [
          { src: artworkUrl, sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = this.state.isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        void this.resume();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        this.pause();
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        this.stop();
      });
      this.previousMediaHandlers = true;
    } catch {
      // ignore unsupported MediaSession actions
    }
  }

  private clearMediaSessionHandlers() {
    if (
      !this.previousMediaHandlers ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }
    try {
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
      navigator.mediaSession.playbackState = 'none';
    } catch {
      // ignore
    }
    this.previousMediaHandlers = false;
  }

  getState(): AdhanPlaybackState {
    return this.state;
  }

  subscribe(cb: AdhanListener): () => void {
    this.listeners.add(cb);
    cb(this.state);
    return () => {
      this.listeners.delete(cb);
    };
  }

  preloadVoice(voice: AdhanVoice | null | undefined): void {
    if (!this.audio || !voice?.audioUrl || this.state.isPlaying) return;
    const abs = resolveAbsoluteUrl(voice.audioUrl);
    if (!abs || abs === this.preloadedUrl) return;
    if (!voice.isLocal && !voice.audioUrl.includes('/audio/')) return;
    try {
      this.audio.preload = 'auto';
      this.audio.src = abs;
      this.audio.load();
      this.preloadedUrl = abs;
    } catch {
      // ignore preload failures
    }
  }

  async playLocalClip(options: {
    id: string;
    audioUrl: string;
    title: string;
    subtitle?: string;
    isTest?: boolean;
  }): Promise<{ started: boolean; blocked: boolean }> {
    const pseudoVoice: AdhanVoice = {
      id: options.id,
      name: options.subtitle || options.title,
      location: 'صوت محلي بدون إنترنت',
      category: 'custom',
      audioUrl: options.audioUrl,
      isLocal: true,
      enabled: true,
      isBuiltIn: true,
    };
    return this.playAdhan(pseudoVoice, {
      label: options.title,
      isTest: options.isTest,
      autoShow: true,
    });
  }

  async playAdhan(
    voice: AdhanVoice,
    options?: { label?: string; isTest?: boolean; autoShow?: boolean }
  ): Promise<{ started: boolean; blocked: boolean }> {
    const target = voice || DEFAULT_ADHAN_VOICES[0];
    if (audioEngine.isPlaying()) {
      audioEngine.pause();
    }

    const label = options?.label || 'حان وقت الأذان';
    const isTest = Boolean(options?.isTest);
    const targetAbs = resolveAbsoluteUrl(target.audioUrl);

    this.update({
      visible: options?.autoShow !== false,
      voice: target,
      label,
      isTest,
      isLoading: true,
      isPlaying: false,
      error: null,
      currentTimeSec: 0,
      durationSec: 0,
    });

    if (!this.audio) {
      this.update({ isLoading: false, error: 'تشغيل الصوت غير مدعوم على هذا الجهاز.' });
      return { started: false, blocked: false };
    }

    try {
      if (this.audio.src !== targetAbs) {
        this.audio.src = targetAbs;
        this.audio.load();
        this.preloadedUrl = targetAbs;
      } else {
        this.audio.currentTime = 0;
      }
      this.audio.muted = this.state.isMuted;
      this.audio.volume = this.state.volume;
      await this.audio.play();
      this.syncMediaSession();
      return { started: true, blocked: false };
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      // Rapidly switching muezzins aborts the previous play() promise — not an actual failure
      if (name === 'AbortError') {
        return { started: false, blocked: false };
      }
      const isAutoplayBlocked = name === 'NotAllowedError';
      this.update({
        isPlaying: false,
        isLoading: false,
        error: isAutoplayBlocked
          ? 'حظر المتصفح التشغيل التلقائي — اضغط «تشغيل» للاستماع فورًا.'
          : 'تعذّر بدء تشغيل الأذان. جرّب أحد المؤذنين المحليين للعمل بدون إنترنت.',
      });
      this.syncMediaSession();
      return { started: false, blocked: isAutoplayBlocked };
    }
  }

  async resume(): Promise<void> {
    if (!this.audio || !this.state.voice) return;
    if (audioEngine.isPlaying()) {
      audioEngine.pause();
    }
    try {
      const targetAbs = resolveAbsoluteUrl(this.state.voice.audioUrl);
      if (!this.audio.src || this.audio.src !== targetAbs) {
        this.audio.src = targetAbs;
        this.audio.load();
        this.preloadedUrl = targetAbs;
      } else if (
        Number.isFinite(this.audio.duration) &&
        this.audio.duration > 0 &&
        this.audio.currentTime >= this.audio.duration - 0.15
      ) {
        this.audio.currentTime = 0;
      }
      this.audio.muted = this.state.isMuted;
      this.audio.volume = this.state.volume;
      this.update({ isLoading: true, error: null });
      await this.audio.play();
      this.syncMediaSession();
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      this.update({
        isPlaying: false,
        isLoading: false,
        error: 'تعذّر استئناف الصوت — اضغط مرة أخرى أو اختر مؤذنًا آخر.',
      });
    }
  }

  pause(): void {
    if (!this.audio) return;
    this.audio.pause();
    this.update({ isPlaying: false, isLoading: false });
    this.syncMediaSession();
  }

  togglePlayPause(): void {
    if (this.state.isPlaying || this.state.isLoading) {
      this.pause();
    } else {
      void this.resume();
    }
  }

  seek(sec: number): void {
    if (!this.audio) return;
    const dur = Number.isFinite(this.audio.duration) && this.audio.duration > 0
      ? this.audio.duration
      : this.state.durationSec;
    if (dur <= 0 || !Number.isFinite(sec)) return;
    const clamped = Math.min(dur, Math.max(0, sec));
    try {
      this.audio.currentTime = clamped;
      this.update({ currentTimeSec: clamped });
    } catch {
      // ignore seek before metadata ready
    }
  }

  toggleMute(): void {
    const nextMuted = !this.state.isMuted;
    if (this.audio) {
      this.audio.muted = nextMuted;
    }
    this.update({ isMuted: nextMuted });
  }

  setVolume(vol: number): void {
    const clamped = Math.min(1, Math.max(0, vol));
    if (this.audio) {
      this.audio.volume = clamped;
      this.audio.muted = clamped === 0;
    }
    this.update({ volume: clamped, isMuted: clamped === 0 });
  }

  stop(): void {
    void stopNativeAdhan();
    if (this.audio) {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // ignore seek before ready
      }
    }
    this.clearMediaSessionHandlers();
    this.update({
      visible: false,
      isPlaying: false,
      isLoading: false,
      error: null,
      currentTimeSec: 0,
    });
  }
}

export const adhanEngine = new AdhanEngineSingleton();
