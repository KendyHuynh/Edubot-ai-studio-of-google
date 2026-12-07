/**
 * 100% Royalty-Free Built-in Classroom Game-Show Music & Sound Cue Engine (Web Audio API).
 * Zero external MP3 dependencies -> zero copyright issues, works 100% offline & on GitHub Pages.
 * Features a full multi-track synth + percussion groove (kick, snare/clap, hi-hat, funky bass,
 * offbeat chord stabs, bouncy pluck lead) through a DynamicsCompressor for loud, punchy,
 * distortion-free Kahoot / Quizizz classroom energy!
 */

export type ClassroomMusicTheme = 'focus_pulse' | 'arcade_spark' | 'lofi_study';

export interface MusicThemeOption {
  id: ClassroomMusicTheme;
  labelVi: string;
  labelEn: string;
}

export const CLASSROOM_MUSIC_THEMES: MusicThemeOption[] = [
  {
    id: 'focus_pulse',
    labelVi: 'Sôi Động (Kiểu Kahoot)',
    labelEn: 'Kahoot-Style Groove',
  },
  {
    id: 'arcade_spark',
    labelVi: 'Đấu Trường (Kiểu Quizizz)',
    labelEn: 'Quizizz Synth Pop',
  },
  {
    id: 'lofi_study',
    labelVi: 'Tập Trung Nhẹ Nhàng',
    labelEn: 'Chill Study Beats',
  },
];

interface ThemePattern {
  bpm: number;
  urgentBpm: number;
  /** 32 eighth-note steps (4 bars): Lead melody Hz (0 = rest) */
  melody: number[];
  /** 32 eighth-note steps: Funky bassline Hz (0 = rest) */
  bass: number[];
  /** 32 eighth-note steps: Chord stab frequencies (empty = rest) */
  chords: number[][];
  /** 32 eighth-note steps: 1 = kick */
  kick: number[];
  /** 32 eighth-note steps: 1 = snare/clap */
  snare: number[];
  /** 32 eighth-note steps: 1 = closed hat, 2 = open hat */
  hat: number[];
  leadFilterHz: number;
  leadGain: number;
  bassGain: number;
  chordGain: number;
  drumScale: number;
}

// Note frequency helpers (Hz)
const N = {
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  Bb5: 932.33,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
};

const PATTERNS: Record<ClassroomMusicTheme, ThemePattern> = {
  // 1) Bouncy Kahoot-style funky game-show groove (D minor -> Bb -> F -> C, 124 BPM!)
  focus_pulse: {
    bpm: 124,
    urgentBpm: 140,
    melody: [
      // Bar 1: Dm7 bouncy hook
      N.D5, 0, N.F5, N.A5, 0, N.G5, N.F5, N.E5,
      // Bar 2: Bbmaj7 lift
      N.D5, 0, N.Bb4, N.D5, N.F5, 0, N.G5, 0,
      // Bar 3: Fmaj7 bright peak
      N.A5, 0, N.G5, N.F5, N.A5, 0, N.C6, N.A5,
      // Bar 4: C turnaround tension
      N.G5, 0, N.E5, N.G5, N.A5, N.G5, N.E5, 0,
    ],
    bass: [
      // Funky octave syncopated bassline
      N.D3, 0, N.D3, N.A2, 0, N.D3, N.C3, 0,
      N.Bb2, 0, N.Bb2, N.F2, 0, N.Bb2, N.C3, 0,
      N.F2, 0, N.F2, N.C3, 0, N.F2, N.G2, 0,
      N.C3, 0, N.C3, N.G2, 0, N.C3, N.A2, N.C3,
    ],
    chords: [
      [], [], [N.D4, N.F4, N.A4], [], [], [N.D4, N.F4, N.A4], [], [],
      [], [], [N.D4, N.F4, N.Bb4], [], [], [N.D4, N.F4, N.Bb4], [], [],
      [], [], [N.C4, N.F4, N.A4], [], [], [N.C4, N.F4, N.A4], [], [],
      [], [], [N.C4, N.E4, N.G4], [], [], [N.C4, N.E4, N.G4], [], [N.C4, N.E4, N.G4],
    ],
    kick: [
      1, 0, 0, 1, 1, 0, 0, 0,
      1, 0, 0, 1, 1, 0, 1, 0,
      1, 0, 0, 1, 1, 0, 0, 0,
      1, 0, 0, 1, 1, 0, 1, 0,
    ],
    snare: [
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 1,
    ],
    hat: [
      1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 2,
    ],
    leadFilterHz: 2600,
    leadGain: 0.24,
    bassGain: 0.28,
    chordGain: 0.11,
    drumScale: 1.0,
  },

  // 2) Upbeat Quizizz-style energetic synth-pop (C -> G -> Am -> F, 128 BPM!)
  arcade_spark: {
    bpm: 128,
    urgentBpm: 144,
    melody: [
      // Bar 1: C major sparkling hook
      N.E5, N.G5, N.C6, 0, N.B5, N.G5, N.E5, 0,
      // Bar 2: G major drive
      N.D5, N.G5, N.B5, 0, N.A5, N.G5, N.D5, 0,
      // Bar 3: Am uplifting lift
      N.E5, N.A5, N.C6, 0, N.D6, N.C6, N.A5, N.G5,
      // Bar 4: F -> G resolve
      N.A5, 0, N.G5, N.E5, N.G5, 0, N.B5, 0,
    ],
    bass: [
      N.C3, 0, N.C3, 0, N.C3, 0, N.E3, 0,
      N.G2, 0, N.G2, 0, N.G2, 0, N.B3 / 2, 0,
      N.A2, 0, N.A2, 0, N.A2, 0, N.E3, 0,
      N.F2, 0, N.F2, 0, N.G2, 0, N.G2, N.B3 / 2,
    ],
    chords: [
      [N.C4, N.E4, N.G4], [], [], [N.C4, N.E4, N.G4], [], [], [N.C4, N.E4, N.G4], [],
      [N.B3, N.D4, N.G4], [], [], [N.B3, N.D4, N.G4], [], [], [N.B3, N.D4, N.G4], [],
      [N.C4, N.E4, N.A4], [], [], [N.C4, N.E4, N.A4], [], [], [N.C4, N.E4, N.A4], [],
      [N.C4, N.F4, N.A4], [], [], [N.B3, N.D4, N.G4], [], [], [N.B3, N.D4, N.G4], [],
    ],
    kick: [
      1, 0, 1, 0, 1, 0, 1, 0,
      1, 0, 1, 0, 1, 0, 1, 0,
      1, 0, 1, 0, 1, 0, 1, 0,
      1, 0, 1, 0, 1, 0, 1, 1,
    ],
    snare: [
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
    ],
    hat: [
      1, 2, 1, 2, 1, 2, 1, 2,
      1, 2, 1, 2, 1, 2, 1, 2,
      1, 2, 1, 2, 1, 2, 1, 2,
      1, 2, 1, 2, 1, 2, 1, 2,
    ],
    leadFilterHz: 3200,
    leadGain: 0.23,
    bassGain: 0.27,
    chordGain: 0.105,
    drumScale: 1.05,
  },

  // 3) Warm Chill Study Beats (Fmaj7 -> Em7 -> Dm7 -> Cmaj7, 96 BPM)
  lofi_study: {
    bpm: 96,
    urgentBpm: 112,
    melody: [
      N.A5, 0, N.G5, 0, N.E5, 0, N.G5, 0,
      N.G5, 0, N.E5, 0, N.D5, 0, N.E5, 0,
      N.F5, 0, N.E5, 0, N.C5, 0, N.D5, 0,
      N.E5, 0, N.G5, 0, N.C6, 0, N.G5, 0,
    ],
    bass: [
      N.F2, 0, 0, 0, 0, N.F2, N.C3, 0,
      N.E3 / 2, 0, 0, 0, 0, N.E3 / 2, N.G2, 0,
      N.D3 / 2, 0, 0, 0, 0, N.D3 / 2, N.A2, 0,
      N.C3, 0, 0, 0, 0, N.G2, N.G2, 0,
    ],
    chords: [
      [N.F4, N.A4, N.C5, N.E5], [], [], [], [N.F4, N.A4, N.C5], [], [], [],
      [N.E4, N.G4, N.B4, N.D5], [], [], [], [N.E4, N.G4, N.B4], [], [], [],
      [N.D4, N.F4, N.A4, N.C5], [], [], [], [N.D4, N.F4, N.A4], [], [], [],
      [N.C4, N.E4, N.G4, N.B4], [], [], [], [N.C4, N.E4, N.G4], [], [], [],
    ],
    kick: [
      1, 0, 0, 0, 0, 1, 0, 0,
      1, 0, 0, 0, 0, 1, 0, 0,
      1, 0, 0, 0, 0, 1, 0, 0,
      1, 0, 0, 0, 1, 0, 0, 0,
    ],
    snare: [
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
      0, 0, 1, 0, 0, 0, 1, 0,
    ],
    hat: [
      1, 0, 1, 1, 1, 0, 1, 0,
      1, 0, 1, 1, 1, 0, 1, 0,
      1, 0, 1, 1, 1, 0, 1, 0,
      1, 0, 1, 1, 1, 0, 1, 1,
    ],
    leadFilterHz: 1800,
    leadGain: 0.19,
    bassGain: 0.24,
    chordGain: 0.095,
    drumScale: 0.72,
  },
};

const VOLUME_STORAGE_KEY = 'edubot_classroom_music_volume_v1';

function loadSavedVolume(): number {
  if (typeof window === 'undefined') return 0.88;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 0.1 && parsed <= 1) {
      return parsed;
    }
  } catch {
    // Non-fatal
  }
  return 0.88;
}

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
  private mixBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private step = 0;
  private theme: ClassroomMusicTheme = 'focus_pulse';
  private playing = false;
  private urgent = false;
  private userVolume = loadSavedVolume();

  private ensureContext(): AudioContext | null {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = createAudioContext();
      if (!this.ctx) return null;

      this.mixBus = this.ctx.createGain();
      this.mixBus.gain.value = 1.0;

      // Studio loudness maximizer / limiter so classroom speakers sound loud, punchy, and clip-free
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.userVolume;

      this.mixBus.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Pre-build 0.25s reusable white-noise buffer for crisp snare/clap & hi-hats
      const bufSize = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public getVolume(): number {
    return this.userVolume;
  }

  public setVolume(vol: number) {
    const clamped = Math.max(0.1, Math.min(1, Number.isFinite(vol) ? vol : 0.88));
    this.userVolume = clamped;
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // Non-fatal
    }
    if (this.ctx && this.masterGain && this.playing) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
    }
  }

  private playPluckLead(
    freq: number,
    durationSec: number,
    volume: number,
    filterHz: number,
    delaySec = 0,
  ) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus || freq <= 0) return;

    const now = ctx.currentTime + delaySec;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Rich dual-oscillator game-show synth pluck (triangle body + bright detuned sawtooth edge)
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, now);
    osc2.detune.setValueAtTime(6, now);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.35, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(7200, filterHz * 2.1), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, filterHz * 0.72), now + 0.11);
    filter.Q.setValueAtTime(1.6, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.08, durationSec));

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    osc1.start(now);
    osc2.start(now);
    const stopAt = now + Math.max(0.09, durationSec + 0.02);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  private playBass(freq: number, durationSec: number, volume: number) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus || freq <= 0) return;

    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const punch = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, now);
    punch.type = 'sawtooth';
    punch.frequency.setValueAtTime(freq, now);

    const punchGain = ctx.createGain();
    punchGain.gain.setValueAtTime(0.28, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(780, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.12);
    filter.Q.setValueAtTime(1.2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.1, durationSec));

    sub.connect(filter);
    punch.connect(punchGain);
    punchGain.connect(filter);
    filter.connect(gain);
    gain.connect(bus);

    sub.start(now);
    punch.start(now);
    const stopAt = now + Math.max(0.12, durationSec + 0.02);
    sub.stop(stopAt);
    punch.stop(stopAt);
  }

  private playChordStab(notes: number[], durationSec: number, volumePerVoice: number) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus || notes.length === 0) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.exponentialRampToValueAtTime(950, now + Math.min(0.18, durationSec));
    filter.Q.setValueAtTime(0.9, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volumePerVoice * Math.min(3.2, notes.length), now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.09, durationSec));

    filter.connect(gain);
    gain.connect(bus);

    const stopAt = now + Math.max(0.1, durationSec + 0.02);
    for (const hz of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(stopAt);
    }
  }

  private playKick(scale = 1) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.095);

    gain.gain.setValueAtTime(0.42 * scale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(bus);

    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playSnare(scale = 1) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Crisp clap/snare noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, now);
    bp.Q.setValueAtTime(1.0, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.24 * scale, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(bus);
    noise.start(now);
    noise.stop(now + 0.12);

    // Subtle body thump
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, now);
    body.frequency.exponentialRampToValueAtTime(110, now + 0.055);
    bGain.gain.setValueAtTime(0.14 * scale, now);
    bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    body.connect(bGain);
    bGain.connect(bus);
    body.start(now);
    body.stop(now + 0.08);
  }

  private playHiHat(open: boolean, scale = 1, delaySec = 0) {
    const ctx = this.ctx;
    const bus = this.mixBus;
    if (!ctx || !bus || !this.noiseBuffer) return;

    const now = ctx.currentTime + delaySec;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, now);

    const gain = ctx.createGain();
    const dur = open ? 0.085 : 0.032;
    gain.gain.setValueAtTime((open ? 0.11 : 0.085) * scale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(bus);
    noise.start(now);
    noise.stop(now + dur + 0.01);
  }

  private tickStep() {
    if (!this.playing) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const pat = PATTERNS[this.theme] ?? PATTERNS.focus_pulse;
    const idx = this.step % pat.melody.length;
    const bpm = this.urgent ? pat.urgentBpm : pat.bpm;
    const stepSec = 60 / bpm / 2; // eighth-note grid

    const melFreq = pat.melody[idx] ?? 0;
    const bassFreq = pat.bass[idx] ?? 0;
    const chord = pat.chords[idx] ?? [];
    const kickHit = pat.kick[idx] ?? 0;
    const snareHit = pat.snare[idx] ?? 0;
    const hatHit = pat.hat[idx] ?? 0;

    if (melFreq > 0) {
      this.playPluckLead(melFreq, stepSec * 1.45, pat.leadGain, pat.leadFilterHz);
    }
    if (bassFreq > 0) {
      this.playBass(bassFreq, stepSec * 1.85, pat.bassGain);
    }
    if (chord.length > 0) {
      const stabLen = this.theme === 'lofi_study' ? stepSec * 3.4 : stepSec * 0.95;
      this.playChordStab(chord, stabLen, pat.chordGain);
    }
    if (kickHit > 0) {
      this.playKick(pat.drumScale);
    }
    if (snareHit > 0) {
      this.playSnare(pat.drumScale);
    }
    if (hatHit > 0) {
      this.playHiHat(hatHit === 2, pat.drumScale);
      // Driving 16th-note double hi-hat excitement in the final 5 seconds!
      if (this.urgent) {
        this.playHiHat(false, pat.drumScale * 0.75, stepSec * 0.5);
      }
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
      this.masterGain.gain.setValueAtTime(0.01, ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(this.userVolume, ctx.currentTime + 0.16);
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
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      } catch {
        // Non-fatal
      }
    }
  }

  private restoreCueVolume() {
    if (this.ctx && this.masterGain && !this.playing) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.userVolume, now);
    }
  }

  /**
   * Bright energetic Kahoot-style rising chime played when a new question appears!
   */
  public playQuestionAppearCue(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.restoreCueVolume();
    const notes = [N.C5, N.E5, N.G5, N.C6];
    notes.forEach((hz, i) => {
      this.playPluckLead(hz, 0.28, 0.24, 3400, i * 0.055);
    });
  }

  public playCountdownTick(enabled = true, urgent = false) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.restoreCueVolume();
    this.playPluckLead(urgent ? N.C6 : N.G5, 0.09, urgent ? 0.26 : 0.18, 3600);
  }

  public playRevealChime(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.restoreCueVolume();
    [N.D5, 739.99, N.A5, N.D6].forEach((hz, i) => {
      this.playPluckLead(hz, 0.36, 0.22, 3400, i * 0.06);
    });
  }

  public playLeaderboardFanfare(enabled = true) {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.restoreCueVolume();
    const notes = [N.C5, N.E5, N.G5, N.C6, 1318.51];
    notes.forEach((hz, i) => {
      this.playPluckLead(hz, 0.42, 0.24, 3800, i * 0.075);
    });
    this.playChordStab([N.C4, N.E4, N.G4, N.C5], 0.55, 0.12);
  }
}

export const classroomMusic = new ClassroomMusicController();
