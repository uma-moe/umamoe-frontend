import type { SelectOption } from '@/components/controls/SelectField.svelte';
import type { PlannerStepUp } from '@/lib/carat-planner/carat-planner';

export function plannerStepOptions(stepUp?: PlannerStepUp): SelectOption[] {
  const options: SelectOption[] = [{ value: '0', label: 'No pulls' }];
  if (!stepUp) return options;

  let pulls = 0;
  let cost = 0;
  for (let round = 1; round <= stepUp.rounds; round++) {
    const prefix = stepUp.rounds > 1 ? 'R' + round + ' / ' : '';
    for (const [index, step] of stepUp.steps.entries()) {
      pulls += step.pulls;
      cost += step.cost;
      options.push({
        value: String(pulls),
        label: prefix + 'Step ' + (index + 1) + ' (' + pulls + ' pulls)',
        description: cost.toLocaleString() + ' paid Carats'
      });
    }
  }

  return options;
}
