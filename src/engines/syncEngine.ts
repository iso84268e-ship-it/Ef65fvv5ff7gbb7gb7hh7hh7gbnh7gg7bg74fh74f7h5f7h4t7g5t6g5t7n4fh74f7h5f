import type { RecitationTiming, TimingSegment } from '../types';
import { findActiveTimingPosition, type ActiveTimingMatch } from '../utils/quranSync';
import { audioEngine } from './audioEngine';

export interface SyncStateSnapshot {
  activeAyah: number | null;
  activeWordIndex: number | null;
  userScrolledAway: boolean;
}

class SyncEngineSingleton {
  private timing: RecitationTiming | null = null;
  private syncOffsetMs = 0;
  private ayahStartSecMap = new Map<number, number>();
  private lastHintSegmentIdx = -1;

  private container: HTMLElement | null = null;
  private rafId: number | null = null;
  private activeAyahEl: HTMLElement | null = null;
  private activeWordEl: HTMLElement | null = null;
  private currentAyah: number | null = null;

  private autoScrollEnabled = true;
  private userScrolledAway = false;
  private lastScrollAttemptAt = 0;
  private scrollAwayListeners = new Set<(away: boolean) => void>();
  private activeAyahListeners = new Set<(ayah: number | null) => void>();
  private timingSourceListeners = new Set<(source: RecitationTiming['source'] | null) => void>();

  private onWheelOrTouch = () => {
    if (!audioEngine.isPlaying() || !this.autoScrollEnabled || !this.activeAyahEl) return;
    if (!this.userScrolledAway) {
      this.setUserScrolledAway(true);
    }
  };

  setTiming(timing: RecitationTiming | undefined | null, syncOffsetMs = 0) {
    this.timing = timing && timing.timingMode !== 'none' ? timing : null;
    this.syncOffsetMs = syncOffsetMs;
    this.lastHintSegmentIdx = -1;
    this.ayahStartSecMap.clear();

    if (this.timing?.segments) {
      for (const seg of this.timing.segments) {
        if (seg.kind === 'ayah' && seg.ayahNumber && !this.ayahStartSecMap.has(seg.ayahNumber)) {
          this.ayahStartSecMap.set(seg.ayahNumber, seg.startMs / 1000);
        }
      }
    }

    for (const cb of this.timingSourceListeners) cb(this.timing?.source ?? null);
    this.evaluateOnce();
  }

  getTimingSource(): RecitationTiming['source'] | null {
    return this.timing?.source ?? null;
  }

  subscribeTimingSource(cb: (source: RecitationTiming['source'] | null) => void): () => void {
    this.timingSourceListeners.add(cb);
    cb(this.timing?.source ?? null);
    return () => {
      this.timingSourceListeners.delete(cb);
    };
  }

  setSyncOffsetMs(offsetMs: number) {
    this.syncOffsetMs = offsetMs;
    this.evaluateOnce();
  }

  setAutoScroll(enabled: boolean) {
    this.autoScrollEnabled = enabled;
    if (enabled) {
      this.setUserScrolledAway(false);
    }
  }

  getSegmentStartSec(ayahNumber: number): number | null {
    const sec = this.ayahStartSecMap.get(ayahNumber);
    return sec !== undefined ? sec : null;
  }

  findActiveWithHint(timeMs: number): ActiveTimingMatch | null {
    if (!this.timing || !this.timing.segments.length) return null;
    const segments = this.timing.segments;
    const t = timeMs - this.syncOffsetMs;

    // Fast O(1) hint check around last active segment and immediate neighbor
    const candidates = [
      this.lastHintSegmentIdx,
      this.lastHintSegmentIdx + 1,
      this.lastHintSegmentIdx - 1,
    ];
    for (const idx of candidates) {
      if (idx >= 0 && idx < segments.length) {
        const seg = segments[idx];
        if (t >= seg.startMs && t < seg.endMs) {
          this.lastHintSegmentIdx = idx;
          return this.resolveWordInsideSegment(idx, seg, t);
        }
      }
    }

    const match = findActiveTimingPosition(this.timing, timeMs, this.syncOffsetMs);
    this.lastHintSegmentIdx = match ? match.segmentIndex : -1;
    return match;
  }

  private resolveWordInsideSegment(
    segmentIndex: number,
    segment: TimingSegment,
    t: number
  ): ActiveTimingMatch {
    const ayahNumber = segment.kind === 'ayah' && segment.ayahNumber ? segment.ayahNumber : null;
    let wordIndex: number | null = null;
    let wordProgress = 0;

    if (segment.words && segment.words.length > 0) {
      const words = segment.words;
      let lo = 0;
      let hi = words.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const w = words[mid];
        if (t < w.startMs) {
          hi = mid - 1;
        } else if (t >= w.endMs) {
          lo = mid + 1;
        } else {
          wordIndex = w.wordIndex;
          const span = Math.max(1, w.endMs - w.startMs);
          wordProgress = Math.min(1, Math.max(0, (t - w.startMs) / span));
          break;
        }
      }
      if (wordIndex === null) {
        if (t < words[0].startMs) {
          wordIndex = words[0].wordIndex;
        } else if (t >= words[words.length - 1].endMs) {
          wordIndex = words[words.length - 1].wordIndex;
          wordProgress = 1;
        }
      }
    }

    return {
      segmentIndex,
      segment,
      ayahNumber,
      wordIndex,
      wordProgress,
      timingMode: segment.words && segment.words.length > 0 ? 'word' : 'verse',
    };
  }

  attachContainer(el: HTMLElement | null) {
    if (this.container === el) return;
    if (this.container) {
      this.container.removeEventListener('wheel', this.onWheelOrTouch);
      this.container.removeEventListener('touchmove', this.onWheelOrTouch);
    }
    this.clearHighlights();
    this.container = el;
    if (el) {
      el.addEventListener('wheel', this.onWheelOrTouch, { passive: true });
      el.addEventListener('touchmove', this.onWheelOrTouch, { passive: true });
      this.evaluateOnce();
    }
  }

  subscribeScrollAway(cb: (away: boolean) => void): () => void {
    this.scrollAwayListeners.add(cb);
    cb(this.userScrolledAway);
    return () => {
      this.scrollAwayListeners.delete(cb);
    };
  }

  subscribeActiveAyah(cb: (ayah: number | null) => void): () => void {
    this.activeAyahListeners.add(cb);
    cb(this.currentAyah);
    return () => {
      this.activeAyahListeners.delete(cb);
    };
  }

  private setUserScrolledAway(away: boolean) {
    if (this.userScrolledAway === away) return;
    this.userScrolledAway = away;
    for (const cb of this.scrollAwayListeners) cb(away);
  }

  scrollToCurrentAyah() {
    this.setUserScrolledAway(false);
    if (this.activeAyahEl) {
      this.activeAyahEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  startLoop() {
    if (this.rafId !== null) return;
    const tick = () => {
      this.evaluateOnce();
      if (audioEngine.isPlaying()) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  clearHighlights() {
    if (this.activeAyahEl) {
      this.activeAyahEl.removeAttribute('data-active');
      this.activeAyahEl = null;
    }
    if (this.activeWordEl) {
      this.activeWordEl.removeAttribute('data-active');
      this.activeWordEl = null;
    }
    if (this.currentAyah !== null) {
      this.currentAyah = null;
      for (const cb of this.activeAyahListeners) cb(null);
    }
  }

  evaluateOnce() {
    if (!this.timing) {
      this.clearHighlights();
      return;
    }
    const timeMs = audioEngine.getCurrentTimeMs();
    const match = this.findActiveWithHint(timeMs);
    const nextAyah = match?.ayahNumber ?? null;
    const nextWord = match?.wordIndex ?? null;

    const prevEl = this.activeAyahEl;
    const targetEl =
      nextAyah !== null && this.container
        ? this.container.querySelector<HTMLElement>(`[data-ayah-el="${nextAyah}"]`)
        : null;

    if (nextAyah !== this.currentAyah || prevEl !== targetEl) {
      if (prevEl && prevEl !== targetEl) {
        prevEl.removeAttribute('data-active');
      }
      const ayahChanged = nextAyah !== this.currentAyah;
      this.currentAyah = nextAyah;
      this.activeAyahEl = targetEl;

      if (targetEl) {
        targetEl.setAttribute('data-active', 'true');
        if (
          ayahChanged &&
          this.autoScrollEnabled &&
          !this.userScrolledAway &&
          audioEngine.isPlaying() &&
          performance.now() - this.lastScrollAttemptAt > 360
        ) {
          this.lastScrollAttemptAt = performance.now();
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }

      if (ayahChanged) {
        for (const cb of this.activeAyahListeners) cb(nextAyah);
      }
    }

    const wordKey = nextAyah !== null && nextWord !== null ? `${nextAyah}-${nextWord}` : null;
    const prevKey =
      this.activeWordEl?.getAttribute('data-word-el') ?? null;

    if (wordKey !== prevKey) {
      if (this.activeWordEl) {
        this.activeWordEl.removeAttribute('data-active');
        this.activeWordEl.style.removeProperty('--word-progress');
        this.activeWordEl = null;
      }

      if (wordKey && this.container) {
        const wEl = this.container.querySelector<HTMLElement>(
          `[data-word-el="${wordKey}"]`
        );
        if (wEl) {
          wEl.setAttribute('data-active', 'true');
          this.activeWordEl = wEl;
        }
      }
    }

    if (this.activeWordEl && match) {
      const pct = Math.min(100, Math.max(0, Math.round(match.wordProgress * 100)));
      this.activeWordEl.style.setProperty('--word-progress', `${pct}%`);
    }
  }
}

export const syncEngine = new SyncEngineSingleton();
