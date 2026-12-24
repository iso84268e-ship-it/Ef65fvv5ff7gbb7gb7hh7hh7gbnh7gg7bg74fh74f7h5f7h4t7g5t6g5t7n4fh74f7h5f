import type { TapSoundProfile } from '../types';

export interface TapSoundMeta {
  id: TapSoundProfile;
  label: string;
  description: string;
}

export const TAP_SOUND_PROFILES: TapSoundMeta[] = [
  {
    id: 'wood_bead',
    label: 'خشب العود والزيتون',
    description: 'طقطقة خشبية دافئة طبيعية تشبه تصادم حبات السبحة الحقيقية',
  },
  {
    id: 'amber_bead',
    label: 'سبحة كهرمان ومسك',
    description: 'نقرة صقيلة ناعمة بطابع الكهرمان الفاخر دون حدّة',
  },
  {
    id: 'water_drop',
    label: 'قطرة ندى هادئة',
    description: 'نبضة مائية عميقة وناعمة تبعث على السكينة والهدوء',
  },
  {
    id: 'crystal_soft',
    label: 'أزير النحاس الدافئ',
    description: 'رنين خافت مستوحى من أوعية التأمل دون إزعاج أو طنين حاد',
  },
  {
    id: 'mechanical',
    label: 'خاتم التسبيح الناعم',
    description: 'تكّة دقيقة مكتومة وخالية من الحدة تشبه خاتم التسبيح الحقيقي',
  },
  {
    id: 'soft_tap',
    label: 'همسة المسجد',
    description: 'لمسة دافئة شبه صامتة مخصصة للأذكار في المساجد والمجالس',
  },
];

/**
 * Acoustic organic misbaha sound synthesizer:
 * - Zero harsh square waves, zero piercing >2kHz whistles, zero retro bleeps.
 * - Uses a master velvety low-pass filter, smoothed pink-brown noise bursts,
 *   hollow wooden cavity body resonances, and subtle human strike micro-variations.
 */
class TapSoundEngine {
  private ctx: AudioContext | null = null;
  private warmNoiseBuffer: AudioBuffer | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  private ensureContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (typeof window === 'undefined') return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;

      if (!this.ctx) {
        this.ctx = new Ctx();
        // Velvety master low-pass prevents harsh high-frequency digital edges
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1850;
        lp.Q.value = 0.55;

        const gain = this.ctx.createGain();
        gain.gain.value = 0.85;

        lp.connect(gain);
        gain.connect(this.ctx.destination);
        this.masterFilter = lp;
        this.masterGain = gain;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      return { ctx: this.ctx, out: this.masterFilter || this.ctx.destination };
    } catch {
      return null;
    }
  }

  private getWarmNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.warmNoiseBuffer && this.warmNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.warmNoiseBuffer;
    }
    const durationSec = 0.045;
    const size = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Smooth brown-pink noise for velvety wood/stone friction (never white hiss)
    let last = 0;
    let avg = 0;
    for (let i = 0; i < size; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.09 * white) / 1.09;
      avg = 0.68 * avg + 0.32 * last;
      // Gentle Hanning-like onset fade prevents digital click pops
      const env = i < 16 ? i / 16 : 1;
      data[i] = avg * 4.2 * env;
    }

    this.warmNoiseBuffer = buffer;
    return buffer;
  }

  private jitter(base: number, pct: number): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  public playTap(
    profile: TapSoundProfile = 'wood_bead',
    volume = 0.72
  ): void {
    const clampedVol = Math.max(0.05, Math.min(1, Number.isFinite(volume) ? volume : 0.72));
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(0.85, now);
    }

    try {
      switch (profile) {
        case 'wood_bead':
          this.synthWoodBead(ctx, out, now, clampedVol);
          break;
        case 'amber_bead':
          this.synthAmberBead(ctx, out, now, clampedVol);
          break;
        case 'water_drop':
          this.synthWaterDrop(ctx, out, now, clampedVol);
          break;
        case 'crystal_soft':
          this.synthWarmBowl(ctx, out, now, clampedVol);
          break;
        case 'mechanical':
          this.synthPrayerRingClick(ctx, out, now, clampedVol);
          break;
        case 'soft_tap':
        default:
          this.synthMosqueWhisper(ctx, out, now, clampedVol);
          break;
      }
    } catch {
      // Never throw on Web Audio failures
    }
  }

  /**
   * Authentic olive/oud hardwood bead knock:
   * - Hollow dual-formant cavity body (340Hz & 690Hz)
   * - Warm woody surface friction tap (bandpassed brown-pink noise at 920Hz)
   * - Whisper secondary graze 14ms later like a real sliding wooden bead
   */
  private synthWoodBead(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const strike = (offset: number, amp: number, pitchShift: number) => {
      const t = now + offset;

      // Woody surface impulse
      const noise = ctx.createBufferSource();
      noise.buffer = this.getWarmNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.jitter(920 * pitchShift, 0.08), t);
      bp.Q.setValueAtTime(1.8, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0005, t);
      nGain.gain.linearRampToValueAtTime(0.32 * amp * vol, t + 0.0025);
      nGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.028);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      noise.start(t);
      noise.stop(t + 0.032);

      // Warm hollow olive-wood body knock
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(this.jitter(365 * pitchShift, 0.06), t);
      body.frequency.exponentialRampToValueAtTime(this.jitter(175 * pitchShift, 0.04), t + 0.034);
      bGain.gain.setValueAtTime(0.0005, t);
      bGain.gain.linearRampToValueAtTime(0.24 * amp * vol, t + 0.002);
      bGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.038);
      body.connect(bGain);
      bGain.connect(out);
      body.start(t);
      body.stop(t + 0.042);

      // Subtle upper hardwood overtone
      const over = ctx.createOscillator();
      const oGain = ctx.createGain();
      over.type = 'triangle';
      over.frequency.setValueAtTime(this.jitter(710 * pitchShift, 0.06), t);
      over.frequency.exponentialRampToValueAtTime(this.jitter(420 * pitchShift, 0.05), t + 0.018);
      oGain.gain.setValueAtTime(0.0005, t);
      oGain.gain.linearRampToValueAtTime(0.075 * amp * vol, t + 0.0015);
      oGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.022);
      over.connect(oGain);
      oGain.connect(out);
      over.start(t);
      over.stop(t + 0.025);
    };

    strike(0, 1, 1);
    // Whisper-soft second bead settling touch
    strike(0.015, 0.22, 1.12);
  }

  /** Smooth polished amber/resin bead clack — silky, rounded, never metallic */
  private synthAmberBead(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getWarmNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.jitter(1320, 0.07), now);
    bp.Q.setValueAtTime(2.4, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0005, now);
    nGain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.002);
    nGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.022);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.026);

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(this.jitter(640, 0.05), now);
    body.frequency.exponentialRampToValueAtTime(this.jitter(390, 0.04), now + 0.028);
    bGain.gain.setValueAtTime(0.0005, now);
    bGain.gain.linearRampToValueAtTime(0.16 * vol, now + 0.0018);
    bGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.032);
    body.connect(bGain);
    bGain.connect(out);
    body.start(now);
    body.stop(now + 0.036);
  }

  /** Gentle warm water drop falling on still water (no retro chirp) */
  private synthWaterDrop(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = this.jitter(360, 0.05);
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.48, now + 0.048);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.13 * vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.095);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Warm muted bronze meditation bowl hum (low-registered, deeply calm) */
  private synthWarmBowl(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const base = this.jitter(432, 0.015);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(base, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(base * 1.5, now); // warm fifth harmonic

    g1.gain.setValueAtTime(0.0005, now);
    g1.gain.linearRampToValueAtTime(0.085 * vol, now + 0.012);
    g1.gain.exponentialRampToValueAtTime(0.0005, now + 0.24);

    g2.gain.setValueAtTime(0.0005, now);
    g2.gain.linearRampToValueAtTime(0.028 * vol, now + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);

    osc1.connect(g1);
    g1.connect(out);
    osc2.connect(g2);
    g2.connect(out);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.26);
    osc2.stop(now + 0.16);
  }

  /** Crisp yet velvet-damped finger prayer-ring click (zero square wave!) */
  private synthPrayerRingClick(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.getWarmNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this.jitter(1480, 0.04), now);
    bp.Q.setValueAtTime(2.8, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0005, now);
    nGain.gain.linearRampToValueAtTime(0.28 * vol, now + 0.0015);
    nGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.016);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.02);

    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(this.jitter(295, 0.04), now);
    thud.frequency.exponentialRampToValueAtTime(118, now + 0.015);
    tGain.gain.setValueAtTime(0.0005, now);
    tGain.gain.linearRampToValueAtTime(0.18 * vol, now + 0.0015);
    tGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.018);
    thud.connect(tGain);
    tGain.connect(out);
    thud.start(now);
    thud.stop(now + 0.022);
  }

  /** Mosque-safe barely audible velvet pulse */
  private synthMosqueWhisper(ctx: AudioContext, out: AudioNode, now: number, vol: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(210, 0.04), now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.032);
    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.036);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Serene warm wooden double-knock + subtle low resonant chord on finishing 33/100 */
  public playMilestoneChime(volume = 0.72): void {
    const clampedVol = Math.max(0.05, Math.min(1, Number.isFinite(volume) ? volume : 0.72));
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    try {
      // Soft harmonic pair (warm D4 -> F#4 -> A4 -> D5 gentle cascade)
      const freqs = [293.66, 369.99, 440];
      freqs.forEach((freq, idx) => {
        const start = now + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0005, start);
        gain.gain.linearRampToValueAtTime(0.08 * clampedVol, start + 0.035);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.68);
        osc.connect(gain);
        gain.connect(out);
        osc.start(start);
        osc.stop(start + 0.72);
      });
    } catch {
      // ignore
    }
  }
}

export const tapSoundEngine = new TapSoundEngine();
