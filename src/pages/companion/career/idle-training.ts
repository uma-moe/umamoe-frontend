import type { LiveIdleTrainingPayload } from '../companion-live-state';

export type IdleTrainingStatus = { kind: 'running'; secondsLeft: number } | { kind: 'ready' };

export function idleTrainingStatus(
  training: LiveIdleTrainingPayload,
  nowSeconds: number
): IdleTrainingStatus | null {
  switch (training.state) {
    case 'running': {
      // The game keeps reporting a run as running until it is opened again.
      const secondsLeft = training.endTime - nowSeconds;
      return secondsLeft > 0 ? { kind: 'running', secondsLeft } : { kind: 'ready' };
    }
    case 'finished':
      return { kind: 'ready' };
    case 'idle':
    case 'collected':
    case 'unknown':
      return null;
    default: {
      const unhandled: never = training.state;
      return unhandled;
    }
  }
}

export function formatTimeLeft(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const twoDigits = (value: number): string => String(value).padStart(2, '0');

  return `${hours}:${twoDigits(minutes)}:${twoDigits(seconds % 60)}`;
}
