import { fetchLogScores } from '../logs/log-scores.svelte';
import { examplePace } from '../logs/example-pace';
import { fetchPaceScenarios, type PaceScenario } from '../turn-pace';

type State =
  { status: 'loading' | 'error' | 'inactive' } | { status: 'ready'; scenario?: PaceScenario };

export function loadPace(
  getScope: () => { id: number; example: boolean; fullReport: boolean } | null
) {
  let current = $state.raw<State>({ status: 'inactive' });
  let retry = $state(0);
  $effect(() => {
    retry;
    const scope = getScope();
    if (!scope) {
      current = { status: 'inactive' };
      return;
    }

    if (scope.example) {
      current = { status: 'ready', scenario: examplePace(scope.id) };
      return;
    }

    const controller = new AbortController();
    current = { status: 'loading' };
    const loadBenchmarks = scope.fullReport ? fetchLogScores : fetchPaceScenarios;
    void loadBenchmarks(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) current = { status: 'ready', scenario: data.get(scope.id) };
      })
      .catch(() => {
        if (!controller.signal.aborted) current = { status: 'error' };
      });
    return () => controller.abort();
  });

  return {
    get status() {
      return current.status;
    },
    get scenario() {
      return current.status === 'ready' ? current.scenario : undefined;
    },
    retry: () => retry++
  };
}
