import type { GameAudioCue, GameAudioEvent } from '../engine/gameController.ts';

const CUE_FILES: Record<GameAudioCue, string> = {
  shell_tap: '/sfx/shell_tap.wav',
  shell_crack: '/sfx/shell_crack.wav',
  peel_clean: '/sfx/peel_clean.wav',
  white_rip: '/sfx/white_rip.wav',
  hot_sizzle: '/sfx/hot_sizzle.wav',
  plate_plop: '/sfx/plate_plop.wav',
  crunch_fail: '/sfx/crunch_fail.wav',
  mistake_bonk: '/sfx/mistake_bonk.wav',
  wrong_buzzer: '/sfx/wrong_buzzer.wav',
  sad_trombone: '/sfx/sad_trombone.wav',
  fly_buzz: '/sfx/fly_buzz.wav',
  egg_squeak: '/sfx/egg_squeak.wav',
};

const MUTE_STORAGE_KEY = 'peel-issue:muted';

/**
 * Native Web Audio API sound manager.
 * - Unlocks AudioContext on the first pointer gesture (iOS / FB IAB safe).
 * - Applies +/-8% natural pitch jitter so repeated taps & rips never sound robotic.
 * - Escalates `peel_clean` pitch by +1 semitone per consecutive clean shard.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private buffers = new Map<GameAudioCue, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      } catch {
        this.muted = false;
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Call inside any pointerdown/click handler to unlock Web Audio on mobile WebViews. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }
  }

  play(event: GameAudioEvent): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const buffer = this.buffers.get(event.cue);
    if (!buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // Natural +/-8% pitch jitter, plus +1 semitone rising pitch on clean peel combos
    const jitter = 1 + (Math.random() * 2 - 1) * 0.08;
    if (event.cue === 'peel_clean' && event.combo && event.combo > 1) {
      const semitones = Math.min(10, event.combo - 1);
      src.playbackRate.value = Math.pow(2, semitones / 12) * (1 + (Math.random() * 2 - 1) * 0.02);
    } else {
      src.playbackRate.value = jitter;
    }

    const gain = ctx.createGain();
    const intensity = event.intensity ?? 0.85;
    gain.gain.value = Math.max(0.25, Math.min(1, intensity));

    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(0);
  }

  private async preloadAll(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const entries = Object.entries(CUE_FILES) as [GameAudioCue, string][];
    await Promise.all(
      entries.map(async ([cue, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers.set(cue, decoded);
        } catch {
          // Graceful silent fallback if offline or decode fails
        }
      }),
    );
  }
}

export const soundManager = new SoundManager();
