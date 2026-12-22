import { appHttp } from '@/services/http/app-http';
import { fetchPaceScenarios, readPaceScenarios, type PaceScenario } from '../turn-pace';
import { examplePace } from './example-pace';

type ScoreState =
  | { status: 'loading' | 'error' | 'inactive' }
  | { status: 'ready'; benchmarks: ReadonlyMap<number, PaceScenario> };

export async function fetchLogScores(signal: AbortSignal) {
  try {
    const data = await fetchPaceScenarios(signal);
    if (data.size > 0) return data;
  } catch (error) {
    if (signal.aborted) throw error;
  }

  // The ratings snapshot remains available without the optional turn-by-turn publication.
  const snapshot = await appHttp.request<unknown>('/api/v4/companion/log-scores', { signal });
  return readPaceScenarios(snapshot);
}

export function loadLogScores(enabled: () => boolean = () => true) {
  let state = $state.raw<ScoreState>({ status: 'inactive' });
  let attempt = $state(0);

  $effect(() => {
    attempt;
    if (!enabled()) {
      state = { status: 'inactive' };
      return;
    }

    const controller = new AbortController();
    state = { status: 'loading' };

    void fetchLogScores(controller.signal).then(
      (benchmarks) => {
        if (!controller.signal.aborted) state = { status: 'ready', benchmarks };
      },
      () => {
        if (!controller.signal.aborted) state = { status: 'error' };
      }
    );

    return () => controller.abort();
  });

  return {
    get benchmarks() {
      return state.status === 'ready' ? state.benchmarks : undefined;
    },
    get failed() {
      return state.status === 'error';
    },
    scenario(id: number, example: boolean) {
      if (example) return { status: 'ready', scenario: examplePace(id) };
      if (state.status !== 'ready') return { status: state.status, scenario: undefined };

      return { status: state.status, scenario: state.benchmarks.get(id) };
    },
    retry: () => attempt++
  };
}

export type LogScores = ReturnType<typeof loadLogScores>;
