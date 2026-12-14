import { recordsRepository } from './records-repository';
import type { GameRegion } from '@/pages/companion/companion-repository';
import type { Population, PopulationKind } from './collection-progress';

export function loadPopulation(scope: () => { kind: PopulationKind; region?: GameRegion }) {
  let population = $state.raw<Population>({ status: 'loading' });
  let retry = $state(0);

  $effect(() => {
    retry;
    const { kind, region } = scope();
    const controller = new AbortController();
    population = { status: 'loading' };

    recordsRepository
      .population(kind, region, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) population = result;
      })
      .catch(() => {
        if (!controller.signal.aborted) population = { status: 'unavailable' };
      });

    return () => controller.abort();
  });

  return {
    get value() {
      return population;
    },
    retry: () => retry++
  };
}
