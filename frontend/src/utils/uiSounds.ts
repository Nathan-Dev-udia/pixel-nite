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
let masterBus: DynamicsCompressorNode | null = null;
let lastNavAt = 0;

function getAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctx();
      masterBus = sharedCtx.createDynamicsCompressor();
      masterBus.threshold.setValueAtTime(-10, sharedCtx.currentTime);
      masterBus.knee.setValueAtTime(12, sharedCtx.currentTime);
      masterBus.ratio.setValueAtTime(4, sharedCtx.currentTime);
      masterBus.attack.setValueAtTime(0.003, sharedCtx.currentTime);
      masterBus.release.setValueAtTime(0.12, sharedCtx.currentTime);
      masterBus.connect(sharedCtx.destination);
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockUiAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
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
  filter.frequency.setValueAtTime(spec.cutoff || 3600, now);

  const attack = Math.min(spec.attack ?? 0.006, spec.dur * 0.4);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(spec.gain, now + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur);

  osc.connect(filter);
  filter.connect(amp);
  amp.connect(masterBus || ctx.destination);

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

function playSoundNow(ctx: AudioContext, kind: UiSoundKind, theme: UITheme): void {
  const p = getThemePitchFactor(theme);

  try {
    switch (kind) {
      case 'nav':
        // Crisp glassy tap + subtle air overtone (D-pad / arrow keys)
        scheduleTone(ctx, {
          freq: (theme === 'xbox' ? 540 : 720) * p,
          endFreq: (theme === 'xbox' ? 430 : 580) * p,
          type: theme === 'ps4' ? 'triangle' : 'sine',
          start: 0,
          dur: 0.052,
          gain: 0.17,
          attack: 0.003,
          cutoff: 3200,
        });
        scheduleTone(ctx, {
          freq: (theme === 'xbox' ? 1080 : 1440) * p,
          type: 'sine',
          start: 0,
          dur: 0.032,
          gain: 0.055,
          attack: 0.002,
          cutoff: 4200,
        });
        break;

      case 'confirm':
        // Warm bright crystalline confirmation chord (X / Enter)
        scheduleTone(ctx, {
          freq: 523.25 * p,
          endFreq: 587.33 * p,
          type: 'sine',
          start: 0,
          dur: 0.13,
          gain: 0.21,
          cutoff: 3800,
        });
        scheduleTone(ctx, {
          freq: 783.99 * p,
          type: 'triangle',
          start: 0.016,
          dur: 0.12,
          gain: 0.11,
          cutoff: 3400,
        });
        scheduleTone(ctx, {
          freq: 1046.5 * p,
          type: 'sine',
          start: 0.028,
          dur: 0.11,
          gain: 0.055,
          cutoff: 4400,
        });
        break;

      case 'back':
        // Smooth descending two-tone dismiss (Circle / Esc)
        scheduleTone(ctx, {
          freq: 493.88 * p,
          endFreq: 349.23 * p,
          type: 'sine',
          start: 0,
          dur: 0.12,
          gain: 0.19,
          cutoff: 2600,
        });
        scheduleTone(ctx, {
          freq: 293.66 * p,
          type: 'sine',
          start: 0.025,
          dur: 0.1,
          gain: 0.075,
          cutoff: 1800,
        });
        break;

      case 'tab':
        // Unmistakable airy two-note rising sweep (L1 / R1 / Tab / Options)
        scheduleTone(ctx, {
          freq: 480 * p,
          endFreq: 640 * p,
          type: 'sine',
          start: 0,
          dur: 0.1,
          gain: 0.19,
          cutoff: 3600,
        });
        scheduleTone(ctx, {
          freq: 784 * p,
          type: 'sine',
          start: 0.03,
          dur: 0.095,
          gain: 0.11,
          cutoff: 4000,
        });
        break;

      case 'home':
        scheduleTone(ctx, {
          freq: 392.0 * p,
          type: 'sine',
          start: 0,
          dur: 0.28,
          gain: 0.2,
          attack: 0.01,
          cutoff: 2800,
        });
        scheduleTone(ctx, {
          freq: 587.33 * p,
          type: 'sine',
          start: 0.045,
          dur: 0.24,
          gain: 0.14,
          attack: 0.01,
          cutoff: 3200,
        });
        break;

      case 'resume':
        scheduleTone(ctx, {
          freq: 349.23 * p,
          type: 'sine',
          start: 0,
          dur: 0.24,
          gain: 0.19,
          attack: 0.01,
          cutoff: 3000,
        });
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0.05,
          dur: 0.22,
          gain: 0.15,
          attack: 0.01,
          cutoff: 3200,
        });
        break;

      case 'launch':
        // Rich console boot chord: warm root + fifth + gentle octave shimmer
        scheduleTone(ctx, {
          freq: 261.63 * p,
          type: 'sine',
          start: 0,
          dur: 0.82,
          gain: 0.24,
          attack: 0.025,
          cutoff: 2600,
        });
        scheduleTone(ctx, {
          freq: 392.0 * p,
          type: 'triangle',
          start: 0.04,
          dur: 0.76,
          gain: 0.15,
          attack: 0.03,
          cutoff: 2400,
        });
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0.09,
          dur: 0.7,
          gain: 0.18,
          attack: 0.035,
          cutoff: 3800,
        });
        scheduleTone(ctx, {
          freq: 783.99 * p,
          type: 'sine',
          start: 0.14,
          dur: 0.6,
          gain: 0.1,
          attack: 0.04,
          cutoff: 4200,
        });
        break;

      case 'notify':
        scheduleTone(ctx, {
          freq: 659.25 * p,
          type: 'sine',
          start: 0,
          dur: 0.13,
          gain: 0.18,
          cutoff: 3600,
        });
        scheduleTone(ctx, {
          freq: 880.0 * p,
          type: 'sine',
          start: 0.075,
          dur: 0.15,
          gain: 0.14,
          cutoff: 3800,
        });
        break;

      case 'trophy':
        // Bright console trophy triumph chime (3-note rising harmonic shimmer)
        scheduleTone(ctx, {
          freq: 523.25 * p,
          type: 'sine',
          start: 0,
          dur: 0.3,
          gain: 0.21,
          attack: 0.008,
          cutoff: 4000,
        });
        scheduleTone(ctx, {
          freq: 659.25 * p,
          type: 'triangle',
          start: 0.07,
          dur: 0.32,
          gain: 0.16,
          attack: 0.008,
          cutoff: 4200,
        });
        scheduleTone(ctx, {
          freq: 1046.5 * p,
          type: 'sine',
          start: 0.14,
          dur: 0.5,
          gain: 0.23,
          attack: 0.01,
          cutoff: 4600,
        });
        break;
    }
  } catch {
    // Ignore audio errors on systems without active audio output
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

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => {
        playSoundNow(ctx, kind, theme);
      })
      .catch(() => {});
    return;
  }

  playSoundNow(ctx, kind, theme);
}
