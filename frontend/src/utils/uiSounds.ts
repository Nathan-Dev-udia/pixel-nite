import { UITheme } from '../types';

export type UiSoundKind =
  | 'nav'
  | 'confirm'
  | 'back'
  | 'tab'
  | 'home'
  | 'resume'
  | 'launch'
  | 'notify'
  | 'trophy';

let sharedCtx: AudioContext | null = null;
let lastNavAt = 0;

function getAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  start: number;
  dur: number;
  gain: number;
  attack?: number;
  cutoff?: number;
}

function scheduleTone(ctx: AudioContext, spec: ToneSpec) {
  const now = ctx.currentTime + spec.start;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();

  osc.type = spec.type || 'sine';
  osc.frequency.setValueAtTime(spec.freq, now);
  if (spec.endFreq && spec.endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(spec.endFreq, now + spec.dur);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(spec.cutoff || 3200, now);

  const attack = Math.min(spec.attack ?? 0.006, spec.dur * 0.4);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(spec.gain, now + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur);

  osc.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + spec.dur + 0.02);
}

function getThemePitchFactor(theme: UITheme): number {
  switch (theme) {
    case 'ps5':
      return 1.06; // airy crystalline
    case 'ps4':
      return 0.98; // warm glassy harmonic
    case 'xbox':
      return 0.9; // crisp mellow percussive
    case 'steamdeck':
      return 1.02; // crisp SteamOS click
    default:
      return 1.0; // modern clean chime
  }
}

export function playUiSound(kind: UiSoundKind, theme: UITheme, enabled: boolean): void {
  if (!enabled) return;

  if (kind === 'nav') {
    const nowMs = performance.now();
    if (nowMs - lastNavAt < 45) return;
    lastNavAt = nowMs;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const p = getThemePitchFactor(theme);

  try {
    switch (kind) {
      case 'nav':
        scheduleTone(ctx, {
          freq: (theme === 'xbox' ? 520 : 660) * p,
          endFreq: (theme === 'xbox' ? 420 : 540) * p,
          type: theme === 'ps4' ? 'triangle' : 'sine',
          start: 0,
          dur: 0.036,
          gain: 0.042,
          attack: 0.003,
          cutoff: 2400,
        });
        break;

      case 'confirm':
        scheduleTone(ctx, {
          freq: 523.25 * p,
          endFreq: 587.33 * p,
          type: 'sine',
          start: 0,
          dur: 0.11,
          gain: 0.072,
          cutoff: 3600,
        });
        scheduleTone(ctx, {
          freq: 783.99 * p,
          type: 'triangle',
          start: 0.018,
          dur: 0.095,
          gain: 0.028,
          cutoff: 3000,
        });
        break;

      case 'back':
        scheduleTone(ctx, {
          freq: 466.16 * p,
          endFreq: 349.23 * p,
          type: 'sine',
          start: 0,
          dur: 0.11,
          gain: 0.064,
          cutoff: 2200,
        });
        break;

      case 'tab':
        scheduleTone(ctx, {
          freq: 440 * p,
          endFreq: 587.33 * p,
          type: 'sine',
          start: 0,
          dur: 0.09,
          gain: 0.056,
          cutoff: 3200,
        });
        scheduleTone(ctx, {
          freq: 659.25 * p,
          type: 'sine',
          start: 0.035,
          dur: 0.085,
          gain: 0.032,
          cutoff: 3400,
        });
        break;

      case 'home':
        scheduleTone(ctx, {
          freq: 392.0 * p,
          type: 'sine',
          start: 0,
          dur: 0.26,
          gain: 0.075,
          attack: 0.01,
          cutoff: 2600,
        });
        scheduleTone(ctx, {
          freq: 587.33 * p,
          type: 'sine',
          start: 0.045,
          dur: 0.22,
          gain: 0.05,
          attack: 0.01,
          cutoff: 2800,
        });
        break;

      case 'resume':
        scheduleTone(ctx, {
          freq: 349.23 * p,
          type: 'sine',
          start: 0,
          dur: 0.22,
          gain: 0.072,
          attack: 0.01,
          cutoff: 2800,
        });
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0.05,
          dur: 0.2,
          gain: 0.058,
          attack: 0.01,
          cutoff: 3000,
        });
        break;

      case 'launch':
        // Rich console boot chord: warm root + fifth + gentle octave shimmer
        scheduleTone(ctx, {
          freq: 261.63 * p,
          type: 'sine',
          start: 0,
          dur: 0.78,
          gain: 0.1,
          attack: 0.025,
          cutoff: 2400,
        });
        scheduleTone(ctx, {
          freq: 392.0 * p,
          type: 'triangle',
          start: 0.04,
          dur: 0.72,
          gain: 0.06,
          attack: 0.03,
          cutoff: 2200,
        });
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0.09,
          dur: 0.66,
          gain: 0.075,
          attack: 0.035,
          cutoff: 3600,
        });
        scheduleTone(ctx, {
          freq: 783.99 * p,
          type: 'sine',
          start: 0.14,
          dur: 0.56,
          gain: 0.038,
          attack: 0.04,
          cutoff: 4000,
        });
        break;

      case 'notify':
        scheduleTone(ctx, {
          freq: 659.25 * p,
          type: 'sine',
          start: 0,
          dur: 0.12,
          gain: 0.068,
          cutoff: 3400,
        });
        scheduleTone(ctx, {
          freq: 880.0 * p,
          type: 'sine',
          start: 0.075,
          dur: 0.14,
          gain: 0.055,
          cutoff: 3600,
        });
        break;

      case 'trophy':
        // Bright console trophy triumph chime (3-note rising harmonic shimmer)
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0,
          dur: 0.28,
          gain: 0.085,
          attack: 0.008,
          cutoff: 3800,
        });
        scheduleTone(ctx, {
          freq: 659.25 * p,
          type: 'triangle',
          start: 0.07,
          dur: 0.3,
          gain: 0.065,
          attack: 0.008,
          cutoff: 4000,
        });
        scheduleTone(ctx, {
          freq: 1046.5 * p,
          type: 'sine',
          start: 0.14,
          dur: 0.48,
          gain: 0.09,
          attack: 0.01,
          cutoff: 4400,
        });
        break;
    }
  } catch {
    // Ignore audio errors on systems without active audio output
  }
}
