import { inheritanceLuck, type InheritanceEvent } from './activations';
import { loadInheritanceExpectation, type InheritanceExpectation } from './expectation';

interface Lineage {
  parents: unknown[];
  trainee: number | null;
}

type Estimate =
  | { status: 'loading' | 'error'; estimate: null }
  | { status: 'ready'; estimate: InheritanceExpectation | null };

export function inheritanceReport(events: () => InheritanceEvent[], lineage: () => Lineage | null) {
  let attempt = $state(0);
  let result = $state.raw<Estimate>({ status: 'loading', estimate: null });
  const rows = $derived(
    events().map((event) => ({
      event,
      result: inheritanceLuck(event, result.estimate)
    }))
  );

  $effect(() => {
    attempt;
    const source = lineage();
    if (!source || !events().length) {
      result = { status: 'ready', estimate: null };
      return;
    }

    let current = true;
    result = { status: 'loading', estimate: null };
    void loadInheritanceExpectation(source.parents, source.trainee).then(
      (estimate) => {
        if (current) result = { status: 'ready', estimate };
      },
      () => {
        if (current) result = { status: 'error', estimate: null };
      }
    );

    return () => {
      current = false;
    };
  });

  return {
    get rows() {
      return rows;
    },
    get state() {
      return result;
    },
    retry: () => attempt++
  };
}

export type InheritanceReport = ReturnType<typeof inheritanceReport>;
