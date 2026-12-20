import type { TapSoundProfile } from '../types';

export interface TapSoundMeta {
  id: TapSoundProfile;
  label: string;
  description: string;
}

export const TAP_SOUND_PROFILES: TapSoundMeta[] = [
  {
    id: 'wood_bead',
    label: 'خشب عود وزيتون',
    description: 'نقرة خشبية دافئة طبيعية تحاكي حبات السبحة الحقيقية',
  },
  {
    id: 'amber_bead',
    label: 'سبحة كهرمان',
    description: 'صوت ناعم لامع وخفيف بتردد عالٍ لطيف',
  },
  {
    id: 'water_drop',
    label: 'قطرة ندى',
    description: 'همسة مائية صافية تبعث على الهدوء والسكينة',
  },
  {
    id: 'crystal_soft',
    label: 'نغمة زجاجية ناعمة',
    description: 'رنين خافت لطيف مناسب للتسبيح المتأني',
  },
  {
    id: 'mechanical',
    label: 'عدّاد ميكانيكي ناعم',
    description: 'تكّة رقمية جافة دقيقة وسريعة الاستجابة',
  },
  {
    id: 'soft_tap',
    label: 'لمسة هادئة',
    description: 'نبضة منخفضة مكتومة لا تزعج من حولك في المسجد',
  },
];

class TapSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      if (!this.ctx) {
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const durationSec = 0.04;
    const size = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Slightly pink-tilted white noise for organic surface friction
    let b0 = 0;
    for (let i = 0; i < size; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.55 * b0 + white * 0.45;
      data[i] = b0;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private jitter(base: number, pct: number): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  public playTap(
    profile: TapSoundProfile = 'wood_bead',
    volume = 0.7
  ): void {
    const clampedVol = Math.max(0.05, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    try {
      switch (profile) {
        case 'wood_bead':
          this.synthWoodBead(ctx, now, clampedVol);
          break;
        case 'amber_bead':
          this.synthAmberBead(ctx, now, clampedVol);
          break;
        case 'water_drop':
          this.synthWaterDrop(ctx, now, clampedVol);
          break;
        case 'crystal_soft':
          this.synthCrystalSoft(ctx, now, clampedVol);
          break;
        case 'mechanical':
          this.synthMechanical(ctx, now, clampedVol);
          break;
        case 'soft_tap':
        default:
          this.synthSoftTap(ctx, now, clampedVol);
          break;
      }
    } catch {
      // Never throw on audio playback
    }
  }

  /**
   * Authentic olive/ebony hardwood bead collision:
   * - Broadband noise transient (14ms) bandpassed at 2.1–2.5kHz (Q=3.2)
   * - Short wooden body resonance ping (~420Hz -> 240Hz)
   * - Organic per-strike pitch variation
   */
  private synthWoodBead(ctx: AudioContext, now: number, vol: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.jitter(2280, 0.11), now);
    bp.Q.setValueAtTime(3.2, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.42 * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.026);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.028);

    // Subtle hardwood body knock
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(this.jitter(440, 0.07), now);
    body.frequency.exponentialRampToValueAtTime(this.jitter(210, 0.05), now + 0.022);
    bGain.gain.setValueAtTime(0.14 * vol, now);
    bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
    body.connect(bGain);
    bGain.connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.03);
  }

  /** Glossy amber/stone bead clack: crisp higher formant + delicate tick */
  private synthAmberBead(ctx: AudioContext, now: number, vol: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.jitter(3150, 0.09), now);
    bp.Q.setValueAtTime(4.8, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.32 * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.021);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.024);

    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(this.jitter(1120, 0.06), now);
    ping.frequency.exponentialRampToValueAtTime(this.jitter(760, 0.05), now + 0.019);
    pGain.gain.setValueAtTime(0.09 * vol, now);
    pGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
    ping.connect(pGain);
    pGain.connect(ctx.destination);
    ping.start(now);
    ping.stop(now + 0.024);
  }

  /** Gentle resonant water droplet */
  private synthWaterDrop(ctx: AudioContext, now: number, vol: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(520, 0.06), now);
    osc.frequency.exponentialRampToValueAtTime(this.jitter(1180, 0.07), now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Soft meditative crystal ping */
  private synthCrystalSoft(ctx: AudioContext, now: number, vol: number): void {
    const base = this.jitter(880, 0.02);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(base, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(base * 2, now);

    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.075 * vol, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.0006, now + 0.13);

    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.022 * vol, now + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0006, now + 0.07);

    osc1.connect(g1);
    g1.connect(ctx.destination);
    osc2.connect(g2);
    g2.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.14);
    osc2.stop(now + 0.08);
  }

  /** Dry tactile mechanical counter tick */
  private synthMechanical(ctx: AudioContext, now: number, vol: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(this.jitter(3600, 0.04), now);
    hp.Q.setValueAtTime(2.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.38 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.011);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.014);

    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'square';
    thud.frequency.setValueAtTime(1400, now);
    thud.frequency.exponentialRampToValueAtTime(320, now + 0.009);
    tGain.gain.setValueAtTime(0.04 * vol, now);
    tGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.01);
    thud.connect(tGain);
    tGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.012);
  }

  /** Ultra-gentle pillowy pulse suitable for quiet spaces */
  private synthSoftTap(ctx: AudioContext, now: number, vol: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(275, 0.04), now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.024);
    gain.gain.setValueAtTime(0.08 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.028);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  /** Warm serene 3-note chime played when completing a round or dhikr */
  public playMilestoneChime(volume = 0.7): void {
    const clampedVol = Math.max(0.05, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25]; // warm serene A major triad

    try {
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0008, start);
        gain.gain.linearRampToValueAtTime(0.065 * clampedVol, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0006, start + 0.52);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.55);
      });
    } catch {
      // ignore
    }
  }
}

export const tapSoundEngine = new TapSoundEngine();
