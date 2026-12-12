const MUTE_KEY = 'medpsychic_muted';

class RetroSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      localStorage.setItem(MUTE_KEY, String(next));
    } catch {
      // Ignore storage failures
    }
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'square',
    volume = 0.06,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playClick(): void {
    this.tone(660, 0.045, 'square', 0.045);
  }

  playPotDrop(): void {
    this.tone(523.25, 0.08, 'triangle', 0.08, 0);
    this.tone(659.25, 0.08, 'triangle', 0.08, 0.06);
    this.tone(783.99, 0.14, 'triangle', 0.08, 0.12);
  }

  playCardDeal(): void {
    this.tone(330, 0.05, 'square', 0.04, 0);
    this.tone(440, 0.06, 'square', 0.04, 0.045);
    this.tone(587.33, 0.09, 'square', 0.045, 0.09);
  }

  playTickWarning(): void {
    this.tone(987.77, 0.06, 'square', 0.05);
  }

  playGrade(points: 0 | 0.5 | 1): void {
    if (points === 1) {
      this.tone(587.33, 0.07, 'square', 0.055, 0);
      this.tone(783.99, 0.07, 'square', 0.055, 0.06);
      this.tone(1046.5, 0.14, 'square', 0.06, 0.12);
    } else if (points === 0.5) {
      this.tone(493.88, 0.07, 'triangle', 0.07, 0);
      this.tone(587.33, 0.09, 'triangle', 0.07, 0.08);
    } else {
      this.tone(196, 0.12, 'sawtooth', 0.055, 0);
      this.tone(146.83, 0.18, 'sawtooth', 0.055, 0.1);
    }
  }

  playVictory(): void {
    const notes = [
      { f: 523.25, d: 0.1, t: 0 },
      { f: 659.25, d: 0.1, t: 0.1 },
      { f: 783.99, d: 0.1, t: 0.2 },
      { f: 1046.5, d: 0.28, t: 0.3 },
      { f: 783.99, d: 0.1, t: 0.58 },
      { f: 1046.5, d: 0.38, t: 0.7 },
    ];
    for (const n of notes) {
      this.tone(n.f, n.d, 'square', 0.055, n.t);
    }
  }
}

export const soundFx = new RetroSoundEngine();
