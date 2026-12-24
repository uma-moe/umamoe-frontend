import { HttpError } from '@/services/http/http-client';
import { drawRaceMoods } from './meeting-repository';
import type { LobbyOutcome } from './win-rates';

type Status =
  | { kind: 'idle' }
  | { kind: 'running'; meeting: number; completed: number; total: number }
  | { kind: 'failed'; meeting: number; message: string };

const consecutiveFailureLimit = 3;

function stoppedReason(error: unknown) {
  if (!(error instanceof HttpError)) return 'Could not load mood draws.';
  if (error.status === 401 || error.status === 403) return 'Sign in as the owner to draw moods.';
  if (error.status === 429) return 'Simulator busy. Try again later.';

  return undefined;
}

export function createMoodDraws(
  account: () => string | undefined,
  onresult: (row: LobbyOutcome) => void
) {
  let controller: AbortController | undefined;
  let status = $state.raw<Status>({ kind: 'idle' });

  function cancel() {
    controller?.abort();
    controller = undefined;
    status = { kind: 'idle' };
  }

  async function calculate(pending: LobbyOutcome[]) {
    const first = pending[0];
    const owner = account();
    if (!first || !owner || controller) return;

    const meeting = first.meeting;
    controller = new AbortController();
    const { signal } = controller;

    let failures = 0;
    let consecutiveFailures = 0;
    try {
      for (const [completed, lobby] of pending.entries()) {
        status = { kind: 'running', meeting, completed, total: pending.length };
        let result: LobbyOutcome;
        try {
          result = await drawRaceMoods(owner, lobby, signal);
        } catch (error) {
          if (signal.aborted) return;

          failures++;
          consecutiveFailures++;
          const reason = stoppedReason(error);
          if (reason || consecutiveFailures >= consecutiveFailureLimit) {
            const message =
              reason ?? 'Paused after ' + consecutiveFailures + ' failed draws in a row.';
            status = { kind: 'failed', meeting, message };
            return;
          }

          continue;
        }

        if (signal.aborted) return;

        consecutiveFailures = 0;
        onresult(result);
      }

      if (failures) {
        const message =
          'Could not draw moods for ' + failures + (failures === 1 ? ' race.' : ' races.');
        status = { kind: 'failed', meeting, message };
        return;
      }

      status = { kind: 'idle' };
    } finally {
      if (!signal.aborted) controller = undefined;
    }
  }

  $effect(() => {
    account();
    return cancel;
  });

  return {
    get status() {
      return status;
    },
    calculate,
    cancel
  };
}

export type MoodDraws = ReturnType<typeof createMoodDraws>;
