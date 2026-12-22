import { appHttp } from '@/services/http/app-http';
import { readCmScores } from './cm-score';

type ScoreState =
  | { status: 'inactive' | 'loading' | 'error' }
  | { status: 'ready'; benchmarks: ReturnType<typeof readCmScores> };

export function loadCmScores(enabled: () => boolean) {
  let state = $state.raw<ScoreState>({ status: 'inactive' });
  let attempt = $state(0);

  $effect(() => {
    if (!enabled()) {
      state = { status: 'inactive' };
      return;
    }

    attempt;
    const controller = new AbortController();
    const { signal } = controller;
    state = { status: 'loading' };

    void appHttp
      .request<unknown>('/api/v4/companion/cm-scores', { signal })
      .then(readCmScores)
      .then(
        (benchmarks) => {
          if (!signal.aborted) state = { status: 'ready', benchmarks };
        },
        () => {
          if (!signal.aborted) state = { status: 'error' };
        }
      );

    return () => controller.abort();
  });

  return {
    get status() {
      return state.status;
    },
    get benchmarks() {
      return state.status === 'ready' ? state.benchmarks : undefined;
    },
    retry: () => attempt++
  };
}

export type CmScores = ReturnType<typeof loadCmScores>;
