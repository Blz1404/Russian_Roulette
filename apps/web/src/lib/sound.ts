/**
 * Sound engine for Russian Roulette Online.
 * Automatically tries `/assets/audio/sfx/<base>.mp3` then `<base>.ogg`,
 * falling back to lightweight Web Audio synthesis if neither file is installed yet.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private missingCache = new Set<string>();
  private timerAudio: HTMLAudioElement | null = null;
  private _muted = false;

  get muted(): boolean {
    return this._muted;
  }

  set muted(val: boolean) {
    this._muted = val;
    if (val) this.stopTimer();
  }

  private playStem(stem: string, volume: number, fallback?: () => void): void {
    if (this.muted || typeof window === 'undefined') return;
    const candidates = [`/assets/audio/sfx/${stem}.mp3`, `/assets/audio/sfx/${stem}.ogg`].filter(
      (u) => !this.missingCache.has(u),
    );
    this.tryCandidates(candidates, 0, volume, fallback);
  }

  private tryCandidates(
    urls: string[],
    idx: number,
    volume: number,
    fallback?: () => void,
  ): void {
    if (idx >= urls.length) {
      fallback?.();
      return;
    }
    const url = urls[idx]!;
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, volume));
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      this.missingCache.add(url);
      this.tryCandidates(urls, idx + 1, volume, fallback);
    };
    audio.addEventListener('error', fail, { once: true });
    void audio.play().catch(fail);
  }

  private ensure(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  spin(): void {
    this.playStem('revolver_spin', 0.72, () => this.synthSpin());
  }

  private synthSpin(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const offsets = [0, 0.045, 0.095, 0.155, 0.225, 0.31, 0.41];
    offsets.forEach((t, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1100 - i * 60, ctx.currentTime + t);
      gain.gain.setValueAtTime(0.08, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.025);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.03);
    });
  }

  click(): void {
    this.playStem('gun_click', 0.78, () => this.synthClick());
  }

  private synthClick(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1600, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.04);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.055);
  }

  bang(): void {
    this.playStem('gun_shot', 0.82, () => this.synthBang());
  }

  private synthBang(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const dur = 0.45;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.09));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.45, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start();
  }

  heal(): void {
    this.playStem('heal', 0.62, () => {
      const ctx = this.ensure();
      if (!ctx) return;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.07);
        gain.gain.setValueAtTime(0.11, ctx.currentTime + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.07 + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.07);
        osc.stop(ctx.currentTime + i * 0.07 + 0.24);
      });
    });
  }

  loadBullet(): void {
    this.playStem('add_bullet', 0.68, () =>
      this.playStem('load_bullet', 0.68, () => {
        const ctx = this.ensure();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(680, ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.13);
      }),
    );
  }

  deathWishActivate(): void {
    this.playStem('death_wish_activate', 0.52, () => this.synthDeathWish());
  }

  deathWishTrigger(): void {
    this.playStem('death_wish_trigger', 0.8, () => this.synthDeathWish());
  }

  private synthDeathWish(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(75, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }

  luckyDraw(): void {
    this.playStem('lucky_draw', 0.68, () => {
      const ctx = this.ensure();
      if (!ctx) return;
      [440, 330].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
        gain.gain.setValueAtTime(0.16, ctx.currentTime + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.08 + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.08);
        osc.stop(ctx.currentTime + i * 0.08 + 0.22);
      });
    });
  }

  eliminated(): void {
    this.playStem('eliminated', 0.7);
  }

  cardFlip(): void {
    this.playStem('card_flip', 0.42);
  }

  yourTurn(): void {
    this.playStem('your_turn', 0.38);
  }

  /**
   * Starts a single subtle, low-volume (14%) timer sound for the final 5 seconds
   * without stacking overlapping clips, and stops immediately when the turn ends.
   */
  startTimer(): void {
    if (this._muted || typeof window === 'undefined') return;
    if (!this.timerAudio) {
      this.timerAudio = new Audio('/assets/audio/sfx/timer_tick.mp3');
      this.timerAudio.loop = true;
      this.timerAudio.volume = 0.14;
    }
    if (this.timerAudio.paused) {
      this.timerAudio.currentTime = 0;
      void this.timerAudio.play().catch(() => {});
    }
  }

  stopTimer(): void {
    if (this.timerAudio && !this.timerAudio.paused) {
      this.timerAudio.pause();
      this.timerAudio.currentTime = 0;
    }
  }
}

export const sfx = new SoundEngine();
