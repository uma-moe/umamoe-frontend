import type { RevealCue } from './reveal-cues';

export interface GachaSounds {
  /** Call from the press that starts a pull: a browser only lets audio start inside a gesture. */
  unlock(): void;
  /** Plays a pull's cues from now, replacing whatever an earlier pull still had to play. */
  play(cues: readonly RevealCue[]): void;
  /** Cuts off everything still due. */
  stop(): void;
  close(): void;
}

const C6 = 1046.5;
/** C major pentatonic from C6: any of these notes sound right against any other. */
const SCALE = [C6, 1174.66, 1318.51, 1567.98, 1760, 2093, 2637.02];
const MASTER_LEVEL = 0.7;
/** Long enough for the audio thread to pick the first cue up on time. */
const SCHEDULE_AHEAD_SECONDS = 0.03;
const FADE_SECONDS = 0.015;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

interface Voice {
  context: BaseAudioContext;
  output: AudioNode;
}

interface Tone {
  at: number;
  frequency: number;
  peak: number;
  decay: number;
  /** Where the pitch has slid to by the end of the decay. */
  glideTo?: number;
  type?: OscillatorType;
  attack?: number;
}

interface Rush {
  at: number;
  duration: number;
  peak: number;
  filter: BiquadFilterType;
  from: number;
  to: number;
}

/** The pull sounds for one dialog. No audio context exists until the first pull is heard. */
export function createGachaSounds(): GachaSounds {
  let context: AudioContext | undefined;
  let master: AudioNode | undefined;
  let pullBus: GainNode | undefined;

  function audio(): { context: AudioContext; master: AudioNode } | undefined {
    if (context && master) return { context, master };
    if (typeof AudioContext === 'undefined') return undefined;

    context = new AudioContext();
    // Ten cards can land within half a second, so their sum is levelled rather than clipped.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 6;
    const level = context.createGain();
    level.gain.value = MASTER_LEVEL;
    level.connect(limiter).connect(context.destination);
    master = level;

    return { context, master };
  }

  function resume(running: AudioContext): void {
    if (running.state === 'suspended') void running.resume().catch(() => {});
  }

  function stop(): void {
    if (!context || !pullBus) return;

    const ending = pullBus;
    pullBus = undefined;
    ending.gain.setTargetAtTime(0, context.currentTime, FADE_SECONDS);
    window.setTimeout(() => ending.disconnect(), 250);
  }

  return {
    unlock() {
      const ready = audio();
      if (ready) resume(ready.context);
    },
    play(cues) {
      const ready = audio();
      if (!ready || !cues.length) return;

      stop();
      resume(ready.context);
      pullBus = ready.context.createGain();
      pullBus.connect(ready.master);
      scheduleCues(
        ready.context,
        pullBus,
        cues,
        ready.context.currentTime + SCHEDULE_AHEAD_SECONDS
      );
    },
    stop,
    close() {
      stop();
      void context?.close().catch(() => {});
      context = undefined;
      master = undefined;
    }
  };
}

/** Writes the cues into any audio context, so the same sounds can be rendered offline to check them. */
export function scheduleCues(
  context: BaseAudioContext,
  output: AudioNode,
  cues: readonly RevealCue[],
  startTime: number
): void {
  const voice: Voice = { context, output };
  for (const cue of cues) {
    const at = startTime + cue.at / 1000;

    switch (cue.name) {
      case 'deal':
        deal(voice, at);
        break;
      case 'turn':
        turn(voice, at, cue.index);
        break;
      case 'land':
        land(voice, at, cue.index);
        break;
      case 'chime':
        chime(voice, at, cue.index);
        break;
      case 'sparkle':
        sparkle(voice, at);
        break;
      case 'gold-wave':
        goldWave(voice, at, cue.index);
        break;
      case 'rainbow-wave':
        rainbowWave(voice, at);
        break;
      case 'gates':
        gates(voice, at);
        break;
      default:
        unknownCue(cue.name);
    }
  }
}

function unknownCue(name: never): void {
  console.warn('No pull sound is defined for this cue.', name);
}

/** Three quick flicks: the cards being dealt onto the board. */
function deal(voice: Voice, at: number): void {
  for (let flick = 0; flick < 3; flick++) {
    rush(voice, {
      at: at + flick * 0.045,
      duration: 0.055,
      peak: 0.22,
      filter: 'bandpass',
      from: 3200,
      to: 1400
    });
  }
}

/** A card leaving the table: a short brush of air, a little lower for each card along the row. */
function turn(voice: Voice, at: number, index: number): void {
  rush(voice, {
    at,
    duration: 0.09,
    peak: 0.18,
    filter: 'bandpass',
    from: 2600 - index * 40,
    to: 900
  });
}

/** A plain card settling: a soft wooden tap. */
function land(voice: Voice, at: number, index: number): void {
  const frequency = 600 + (index % 3) * 35;
  tone(voice, { at, frequency, glideTo: frequency * 0.7, peak: 0.2, decay: 0.09 });
}

/** A middle-rarity card: two bell notes a fifth apart, on a note that moves along the row. */
function chime(voice: Voice, at: number, index: number): void {
  const frequency = note(index % 5);
  bell(voice, { at, frequency, peak: 0.1, decay: 0.7 });
  bell(voice, { at: at + 0.06, frequency: frequency * 1.5, peak: 0.07, decay: 0.8 });
}

/** A top-rarity card: a run up the scale over a warm chord, with glints trailing after it. */
function sparkle(voice: Voice, at: number): void {
  [0, 2, 3, 5, 6].forEach((degree, step) => {
    bell(voice, { at: at + step * 0.055, frequency: note(degree), peak: 0.12, decay: 1 });
  });

  for (const frequency of [523.25, 783.99]) {
    tone(voice, { at, frequency, peak: 0.04, decay: 0.9, type: 'triangle', attack: 0.06 });
  }

  const glints = [3135.96, 4186.01, 3520, 5274.04, 4186.01, 6271.93];
  glints.forEach((frequency, step) => {
    bell(voice, { at: at + 0.14 + step * 0.045, frequency, peak: 0.03, decay: 0.45 });
  });
}

/** A wave taking gates gold: two rising notes. The second wave sits a step higher. */
function goldWave(voice: Voice, at: number, index: number): void {
  const lift = index === 0 ? 1 : 1.122;
  bell(voice, { at, frequency: 783.99 * lift, peak: 0.07, decay: 0.4 });
  bell(voice, { at: at + 0.07, frequency: 1046.5 * lift, peak: 0.08, decay: 0.5 });
}

/** The wave that takes a gate rainbow: a quick climb with a rising breath under it. */
function rainbowWave(voice: Voice, at: number): void {
  SCALE.slice(0, 6).forEach((frequency, step) => {
    bell(voice, { at: at + step * 0.038, frequency, peak: 0.085, decay: 0.6 });
  });
  rush(voice, { at, duration: 0.32, peak: 0.09, filter: 'highpass', from: 2000, to: 7000 });
}

/** The gates swinging open: air moving, then the doors meeting their stops. */
function gates(voice: Voice, at: number): void {
  rush(voice, { at, duration: 0.26, peak: 0.22, filter: 'lowpass', from: 500, to: 3000 });
  tone(voice, { at: at + 0.05, frequency: 150, glideTo: 60, peak: 0.3, decay: 0.14 });
}

function note(degree: number): number {
  return SCALE[degree % SCALE.length] ?? C6;
}

/** A struck bell: the note with two quieter overtones that are not whole multiples of it. */
function bell(voice: Voice, { at, frequency, peak, decay }: Tone): void {
  tone(voice, { at, frequency, peak, decay });
  tone(voice, { at, frequency: frequency * 2.756, peak: peak * 0.25, decay: decay * 0.5 });
  tone(voice, { at, frequency: frequency * 5.404, peak: peak * 0.08, decay: decay * 0.25 });
}

function tone(voice: Voice, { at, frequency, peak, decay, glideTo, type, attack }: Tone): void {
  const { context, output } = voice;
  const oscillator = context.createOscillator();
  oscillator.type = type ?? 'sine';
  oscillator.frequency.setValueAtTime(frequency, at);
  if (glideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(glideTo, at + decay);

  const end = at + (attack ?? 0.004) + decay;
  oscillator.connect(shaped(context, at, peak, attack ?? 0.004, decay)).connect(output);
  oscillator.start(at);
  oscillator.stop(end + 0.02);
}

/** Filtered noise whose colour sweeps from one frequency to another: air, cloth, a card's edge. */
function rush(voice: Voice, { at, duration, peak, filter, from, to }: Rush): void {
  const { context, output } = voice;
  const source = context.createBufferSource();
  source.buffer = noiseOf(context);

  const colour = context.createBiquadFilter();
  colour.type = filter;
  colour.Q.value = 0.9;
  colour.frequency.setValueAtTime(from, at);
  colour.frequency.exponentialRampToValueAtTime(to, at + duration);

  source
    .connect(colour)
    .connect(shaped(context, at, peak, 0.004, duration))
    .connect(output);
  source.start(at);
  source.stop(at + duration + 0.03);
}

/** A gain that rises to `peak`, then dies away. Exponential ramps cannot reach zero, so it ends just above it. */
function shaped(
  context: BaseAudioContext,
  at: number,
  peak: number,
  attack: number,
  decay: number
): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  return gain;
}

function noiseOf(context: BaseAudioContext): AudioBuffer {
  const existing = noiseBuffers.get(context);
  if (existing) return existing;

  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;

  noiseBuffers.set(context, buffer);
  return buffer;
}
