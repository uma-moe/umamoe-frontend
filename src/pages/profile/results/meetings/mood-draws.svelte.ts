import { drawRaceMoods } from './meeting-repository';
import type { LobbyOutcome } from './win-rates';

type Status =
  | { kind: 'idle' }
  | { kind: 'running'; meeting: number; completed: number; total: number }
  | { kind: 'failed'; meeting: number; message: string };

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

    try {
      for (const [completed, lobby] of pending.entries()) {
        status = { kind: 'running', meeting, completed, total: pending.length };
        const result = await drawRaceMoods(owner, lobby, signal);
        if (signal.aborted) return;

        onresult(result);
      }

      status = { kind: 'idle' };
    } catch {
      if (signal.aborted) return;

      status = {
        kind: 'failed',
        meeting,
        message: 'Mood draws stopped. Completed races are saved.'
      };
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
