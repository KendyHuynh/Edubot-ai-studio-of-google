/**
 * 100% Royalty-Free Built-in Classroom Focus Music & Sound Cue Engine (Web Audio API).
 * Zero external MP3 dependencies -> zero copyright issues, works 100% offline & on GitHub Pages.
 * Produces warm, pleasant Kahoot/Lo-Fi/Arcade focus loops that automatically duck/stop on reveal.
 */

export type ClassroomMusicTheme = 'focus_pulse' | 'lofi_study' | 'arcade_spark';

export interface MusicThemeOption {
  id: ClassroomMusicTheme;
  labelVi: string;
  labelEn: string;
}

export const CLASSROOM_MUSIC_THEMES: MusicThemeOption[] = [
  {
    id: 'focus_pulse',
    labelVi: 'Nhạc Tập Trung',
    labelEn: 'Focus Pulse',
  },
  {
    id: 'lofi_study',
    labelVi: 'Lo-Fi Học Tập',
    labelEn: 'Lo-Fi Study',
  },
  {
    id: 'arcade_spark',
    labelVi: 'Đấu Trường Sôi Nổi',
    labelEn: 'Arcade Spark',
  },
];

interface ThemePattern {
  bpm: number;
  melody: number[]; // Hz (0 = rest)
  bass: number[]; // Hz (0 = rest)
  wave: OscillatorType;
  filterHz: number;
  melodyGain: number;
  bassGain: number;
}

// Musical pentatonic / major-7th scales (copyright-free original procedural progressions)
const PATTERNS: Record<ClassroomMusicTheme, ThemePattern> = {
  // Bright marimba-like focus groove (C major pentatonic, 114 BPM)
  focus_pulse: {
    bpm: 114,
    melody: [
      523.25, 0, 659.25, 587.33, 783.99, 0, 659.25, 0,
      587.33, 0, 659.25, 783.99, 880.0, 0, 783.99, 0,
      523.25, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0,
      440.0, 0, 523.25, 587.33, 659.25, 0, 587.33, 0,
    ],
    bass: [
      130.81, 0, 0, 0, 196.0, 0, 0, 0,
      146.83, 0, 0, 0, 196.0, 0, 0, 0,
      174.61, 0, 0, 0, 130.81, 0, 0, 0,
      164.81, 0, 0, 0, 196.0, 0, 196.0, 0,
    ],
    wave: 'triangle',
    filterHz: 1850,
    melodyGain: 0.052,
    bassGain: 0.068,
  },
  // Warm gentle Lo-Fi chords & Rhodes arpeggio (Fmaj7 - Em7 - Dm7 - Cmaj7, 88 BPM)
  lofi_study: {
    bpm: 88,
    melody: [
      523.25, 0, 659.25, 0, 783.99, 0, 659.25, 0,
      493.88, 0, 587.33, 0, 783.99, 0, 587.33, 0,
      440.0, 0, 523.25, 0, 659.25, 0, 523.25, 0,
      392.0, 0, 493.88, 0, 587.33, 0, 523.25, 0,
    ],
    bass: [
      174.61, 0, 0, 0, 0, 0, 174.61, 0,
      164.81, 0, 0, 0, 0, 0, 164.81, 0,
      146.83, 0, 0, 0, 0, 0, 146.83, 0,
      130.81, 0, 0, 0, 0, 0, 196.0, 0,
    ],
    wave: 'sine',
    filterHz: 1200,
    melodyGain: 0.048,
    bassGain: 0.062,
  },
  // Upbeat classroom arena spark (G major energetic arpeggio, 126 BPM)
  arcade_spark: {
    bpm: 126,
    melody: [
      392.0, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 0,
      440.0, 523.25, 659.25, 880.0, 783.99, 659.25, 587.33, 0,
      392.0, 493.88, 587.33, 783.99, 987.77, 880.0, 783.99, 0,
      659.25, 587.33, 493.88, 587.33, 783.99, 0, 587.33, 0,
    ],
    bass: [
      196.0, 0, 196.0, 0, 146.83, 0, 146.83, 0,
      164.81, 0, 164.81, 0, 130.81, 0, 130.81, 0,
      196.0, 0, 196.0, 0, 146.83, 0, 146.83, 0,
      130.81, 0, 146.83, 0, 196.0, 0, 0, 0,
    ],
    wave: 'triangle',
    filterHz: 2300,
    melodyGain: 0.046,
    bassGain: 0.065,
  },
};

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

class ClassroomMusicController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timerId: number | null = null;
  private step = 0;
  private theme: ClassroomMusicTheme = 'focus_pulse';
  private playing = false;
  private urgent = false;

  private ensureContext(): AudioContext | null {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = createAudioContext();
      if (!this.ctx) return null;
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private scheduleNote(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    filterHz: number,
    delaySec = 0,
  ) {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || freq <= 0) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, now);
    filter.Q.setValueAtTime(0.8, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.05, durationSec));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);

    osc.start(now);
    osc.stop(now + Math.max(0.06, durationSec + 0.02));
  }

  private scheduleSoftPulse(volume: number) {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;
    // Ultra-gentle woodblock / rim click using short high-pitched sine decay (no harsh noise)
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.025);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  private tickStep() {
    if (!this.playing) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const pat = PATTERNS[this.theme] ?? PATTERNS.focus_pulse;
    const idx = this.step % pat.melody.length;
    const speedFactor = this.urgent ? 1.12 : 1.0;
    const stepSec = 60 / (pat.bpm * speedFactor) / 2; // eighth notes

    const melFreq = pat.melody[idx] ?? 0;
    const bassFreq = pat.bass[idx] ?? 0;

    if (melFreq > 0) {
      this.scheduleNote(melFreq, stepSec * 1.45, pat.wave, pat.melodyGain, pat.filterHz);
      // Warm soft harmonic shimmer an octave above at low gain
      if (this.theme !== 'lofi_study') {
        this.scheduleNote(melFreq * 2, stepSec * 0.7, 'sine', pat.melodyGain * 0.22, pat.filterHz);
      }
    }
    if (bassFreq > 0) {
      this.scheduleNote(bassFreq, stepSec * 2.2, 'sine', pat.bassGain, 520);
    }
    if (idx % 2 === 1) {
      this.scheduleSoftPulse(this.urgent ? 0.024 : 0.013);
    }

    this.step = (this.step + 1) % pat.melody.length;
    this.timerId = window.setTimeout(() => this.tickStep(), Math.round(stepSec * 1000));
  }

  public start(theme: ClassroomMusicTheme = 'focus_pulse', urgent = false) {
    this.theme = theme;
    this.urgent = urgent;
    if (this.playing) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.25);
    }
    this.playing = true;
    this.step = 0;
    this.tickStep();
  }

  public setTheme(theme: ClassroomMusicTheme) {
    this.theme = theme;
  }

  public setUrgent(urgent: boolean) {
    this.urgent = urgent;
  }

  public stop() {
    this.playing = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain && this.ctx.state === 'running') {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.001, this.masterGain.gain.value), now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      } catch {
        // Non-fatal
      }
    }
  }

  /**
   * Bright ascending crystal chime played immediately when a new question appears
   * to capture students' attention and boost focus!
   */
  public playQuestionAppearCue(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((hz, i) => {
      this.scheduleNote(hz, 0.26, 'triangle', 0.095, 2800, i * 0.065);
    });
  }

  public playCountdownTick(enabled = true, urgent = false) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.scheduleNote(urgent ? 987.77 : 783.99, 0.08, 'sine', urgent ? 0.09 : 0.06, 2400);
  }

  public playRevealChime(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    [587.33, 739.99, 880.0].forEach((hz, i) => {
      this.scheduleNote(hz, 0.34, 'triangle', 0.085, 2600, i * 0.07);
    });
  }

  public playLeaderboardFanfare(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((hz, i) => {
      this.scheduleNote(hz, 0.38, 'triangle', 0.095, 3200, i * 0.08);
    });
  }
}

export const classroomMusic = new ClassroomMusicController();
