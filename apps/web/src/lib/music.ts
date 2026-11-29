export interface MusicTrack {
  title: string;
  file: string;
}

/**
 * Menu & ambient playlist. Drop your .ogg files into:
 * apps/web/public/assets/audio/music/
 */
export const MUSIC_TRACKS: readonly MusicTrack[] = [
  { title: 'Wrong Side of Town', file: 'Wrong Side of Town.ogg' },
  { title: 'Shadow of Night', file: 'Shadow of Night.ogg' },
  { title: 'Pale Fog and Empty Streets', file: 'Pale Fog and Empty Streets.ogg' },
  { title: 'Stalked By Hell', file: 'Stalked By Hell.ogg' },
  { title: 'Infection in the Walls', file: 'Infection in the Walls.ogg' },
];

class MusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private index = 0;
  private enabled = true;
  private started = false;
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        if (!this.started && this.enabled) {
          this.playCurrent();
        }
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
    }
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  currentTrack(): MusicTrack {
    return MUSIC_TRACKS[this.index]!;
  }

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.volume = 0.28;
      this.audio.addEventListener('ended', () => this.next());
      this.audio.addEventListener('error', () => {
        // File not dropped in yet; stay silent without crashing
        this.started = false;
      });
    }
    return this.audio;
  }

  private playCurrent(): void {
    const el = this.ensureAudio();
    const track = MUSIC_TRACKS[this.index]!;
    const oggSrc = `/assets/audio/music/${encodeURIComponent(track.file)}`;
    const mp3Src = oggSrc.replace(/\.ogg$/i, '.mp3');
    const canOgg = Boolean(el.canPlayType('audio/ogg; codecs="vorbis"'));
    const targetSrc = canOgg ? oggSrc : mp3Src;
    if (!el.src.endsWith(targetSrc)) {
      el.src = targetSrc;
    }
    this.started = true;
    void el.play().catch(() => {
      this.started = false;
    });
    this.notify();
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    const el = this.ensureAudio();
    if (this.enabled) {
      this.playCurrent();
    } else {
      el.pause();
    }
    this.notify();
    return this.enabled;
  }

  next(): void {
    this.index = (this.index + 1) % MUSIC_TRACKS.length;
    if (this.enabled) this.playCurrent();
    else this.notify();
  }
}

export const music = new MusicPlayer();
