import { PULL_RECORDINGS, pullTakes, type PullTake } from './pull-recordings';
import type { RevealCue } from './reveal-cues';

export interface GachaSounds {
  /** Downloads the recordings ahead of the first pull. Needs no gesture. */
  preload(): void;
  /** Call from the press that starts a pull: a browser only lets audio start inside a gesture. */
  unlock(): void;
  /** Plays a pull's cues from now, replacing whatever an earlier pull still had to play. */
  play(cues: readonly RevealCue[]): void;
  /** Cuts off everything still due. */
  stop(): void;
  close(): void;
}

type RecordingFiles = ReadonlyMap<string, ArrayBuffer>;
type Recordings = ReadonlyMap<string, AudioBuffer>;

const MASTER_LEVEL = 0.8;
/** Long enough for the audio thread to pick the first cue up on time. */
const SCHEDULE_AHEAD_SECONDS = 0.03;
const FADE_SECONDS = 0.015;
/** A cue this late still plays at once. Past it the moment has gone, and the cue is dropped. */
const LATE_TOLERANCE_SECONDS = 0.12;

/** The pull sounds for one dialog. No audio context exists until the first pull is heard. */
export function createGachaSounds(): GachaSounds {
  let context: AudioContext | undefined;
  let master: AudioNode | undefined;
  let pullBus: GainNode | undefined;
  let files: Promise<RecordingFiles> | undefined;
  let recordings: Promise<Recordings> | undefined;

  function audio(): { context: AudioContext; master: AudioNode } | undefined {
    if (context && master) return { context, master };
    if (typeof AudioContext === 'undefined') return undefined;

    context = new AudioContext();
    // Ten cards can land within half a second, so their sum is levelled rather than clipped.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 6;
    const level = context.createGain();
    level.gain.value = MASTER_LEVEL;
    level.connect(limiter).connect(context.destination);
    master = level;

    return { context, master };
  }

  function download(): Promise<RecordingFiles> {
    files ??= fetchRecordings().catch((error: unknown) => {
      files = undefined;
      throw error;
    });

    return files;
  }

  /** Resolves empty when the recordings cannot be had: the pull then plays in silence. */
  function decoded(running: AudioContext): Promise<Recordings> {
    recordings ??= download()
      .then((downloaded) => decodeRecordings(running, downloaded))
      .catch((error: unknown) => {
        recordings = undefined;
        console.warn('The pull sounds could not be loaded.', error);
        return new Map<string, AudioBuffer>();
      });

    return recordings;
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
    preload() {
      // A failed download is tried again, and reported, by the pull that needs it.
      void download().catch(() => undefined);
    },
    unlock() {
      const ready = audio();
      if (!ready) return;

      resume(ready.context);
      void decoded(ready.context);
    },
    play(cues) {
      const ready = audio();
      if (!ready || !cues.length) return;

      stop();
      resume(ready.context);
      const bus = ready.context.createGain();
      bus.connect(ready.master);
      pullBus = bus;

      const startTime = ready.context.currentTime + SCHEDULE_AHEAD_SECONDS;
      void decoded(ready.context).then((loaded) => {
        // A newer pull, a skip or the dialog closing can replace this pull while it loads.
        if (pullBus === bus) scheduleTakes(ready.context, bus, pullTakes(cues), loaded, startTime);
      });
    },
    stop,
    close() {
      stop();
      void context?.close().catch(() => {});
      context = undefined;
      master = undefined;
      recordings = undefined;
    }
  };
}

/** Writes a pull's takes into any audio context, so the same mix can be rendered offline to check it. */
export function scheduleTakes(
  context: BaseAudioContext,
  output: AudioNode,
  takes: readonly PullTake[],
  recordings: Recordings,
  startTime: number
): void {
  for (const take of takes) {
    const buffer = recordings.get(take.url);
    const at = startTime + take.at / 1000;
    const lateBy = context.currentTime - at;
    if (!buffer || lateBy > LATE_TOLERANCE_SECONDS) continue;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    source.start(Math.max(at, context.currentTime));
  }
}

async function fetchRecordings(): Promise<RecordingFiles> {
  const downloaded = await Promise.all(
    PULL_RECORDINGS.map(async (url): Promise<[string, ArrayBuffer]> => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Pull sound ${url} returned ${response.status}.`);

      return [url, await response.arrayBuffer()];
    })
  );

  return new Map(downloaded);
}

export async function decodeRecordings(
  context: BaseAudioContext,
  files: RecordingFiles
): Promise<Recordings> {
  const decoded = await Promise.all(
    [...files].map(async ([url, bytes]): Promise<[string, AudioBuffer]> => {
      // Decoding takes the bytes it is given, and a later audio context needs them again.
      return [url, await context.decodeAudioData(bytes.slice(0))];
    })
  );

  return new Map(decoded);
}
