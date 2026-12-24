import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';

export type RaceFocus = { runner: number; time?: number };
export type LoadRecording = (
  signal: AbortSignal
) => Promise<ParsedRaceCapture | ParsedRaceCapture[]>;

export interface RaceRecording {
  captures: ParsedRaceCapture[];
  focus?: RaceFocus;
}

export class PopupBlocked extends Error {
  constructor() {
    super('Allow pop-ups to open Race Analysis in a new tab.');
  }
}

const analysisPage = '/competitive/race-analysis';
const channelPrefix = 'uma.moe/race-analysis/';
const timeoutMs = 60000;

export function sharedRaceAnalysisHref(shareId: string) {
  return analysisPage + '?share=' + encodeURIComponent(shareId);
}

export function takeRaceToken() {
  const match = /^#recording=([0-9a-f-]{36})$/.exec(location.hash);
  if (!match) return;

  history.replaceState(history.state, '', location.pathname + location.search);
  return match[1];
}

function playable(value: unknown): value is ParsedRaceCapture {
  return (
    typeof value === 'object' &&
    value !== null &&
    'source' in value &&
    (value.source === 'horseact' || value.source === 'api') &&
    'fileName' in value &&
    typeof value.fileName === 'string' &&
    'runners' in value &&
    Array.isArray(value.runners) &&
    value.runners.length > 0 &&
    'frames' in value &&
    Array.isArray(value.frames) &&
    value.frames.length > 0 &&
    'events' in value &&
    Array.isArray(value.events) &&
    'track' in value &&
    typeof value.track === 'object' &&
    value.track !== null
  );
}

function readRecording(data: unknown): RaceRecording {
  if (!data || typeof data !== 'object' || !('captures' in data) || !Array.isArray(data.captures)) {
    throw new Error('Missing recording.');
  }

  const captures: unknown[] = data.captures;
  if (!captures.length || !captures.every(playable)) {
    throw new Error('Incomplete recording.');
  }

  const focus = 'focus' in data ? data.focus : undefined;
  if (
    !focus ||
    typeof focus !== 'object' ||
    !('runner' in focus) ||
    typeof focus.runner !== 'number' ||
    !Number.isSafeInteger(focus.runner) ||
    !captures[0]?.runners.some((runner) => runner.index === focus.runner)
  )
    return { captures };

  const time =
    'time' in focus && typeof focus.time === 'number' && Number.isFinite(focus.time)
      ? focus.time
      : undefined;

  return { captures, focus: { runner: focus.runner, time } };
}

// The new tab gets only a one-use channel name. The recording never enters browser storage.
export async function openRaceAnalysis(load: LoadRecording, focus?: RaceFocus): Promise<void> {
  const token = crypto.randomUUID();
  const channel = new BroadcastChannel(channelPrefix + token);
  const tab = window.open('', '_blank');
  if (!tab) {
    channel.close();
    throw new PopupBlocked();
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const closed = window.setInterval(() => {
    if (tab.closed) controller.abort();
  }, 500);

  try {
    tab.opener = null;
    const ready = new Promise<void>((resolve) => {
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data === 'ready') resolve();
      };
    });

    tab.location.replace(
      new URL(analysisPage + '#recording=' + token, window.location.origin).href
    );

    const cancelled = new Promise<never>((_, reject) => {
      controller.signal.onabort = () =>
        reject(new Error('Race Analysis could not open this recording.'));
    });
    const [recording] = await Promise.race([
      Promise.all([load(controller.signal), ready]),
      cancelled
    ]);
    controller.signal.throwIfAborted();

    const captures = Array.isArray(recording) ? recording : [recording];
    channel.postMessage(readRecording({ captures, focus }));
  } catch (error) {
    tab.close();
    throw error;
  } finally {
    controller.signal.onabort = null;
    controller.abort();
    window.clearTimeout(timeout);
    window.clearInterval(closed);
    channel.close();
  }
}

export function receiveRaceAnalysis(token: string, signal: AbortSignal): Promise<RaceRecording> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const channel = new BroadcastChannel(channelPrefix + token);
    const timer = window.setTimeout(cancel, timeoutMs);

    function cleanup() {
      signal.removeEventListener('abort', cancel);
      window.clearTimeout(timer);
      channel.close();
    }

    function cancel() {
      cleanup();
      reject(new Error('Open the race again from the original tab.'));
    }

    signal.addEventListener('abort', cancel, { once: true });
    channel.onmessageerror = cancel;
    channel.onmessage = (event: MessageEvent<unknown>) => {
      cleanup();
      try {
        resolve(readRecording(event.data));
      } catch (error) {
        reject(error);
      }
    };
    channel.postMessage('ready');
  });
}

export async function sharedRaceAnalysis(
  shareId: string,
  signal: AbortSignal
): Promise<RaceRecording> {
  const [{ getSharedReplay }, { parseRaceCaptures }] = await Promise.all([
    import('@/pages/profile/collection/replays/replay-sharing'),
    import('@/lib/race/capture/race-capture-parser')
  ]);
  signal.throwIfAborted();
  const shared = await getSharedReplay(shareId, signal);
  signal.throwIfAborted();

  return readRecording({ captures: parseRaceCaptures(shared.payload, shared.title + '.json') });
}
