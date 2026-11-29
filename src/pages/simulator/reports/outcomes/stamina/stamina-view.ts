import type { MonteCarloInput } from '../../../requests/race-sim-request';
import type { SimulatorUma } from '../../../simulator-uma';

// The stamina estimate needs the stat, style and motivation the batch ran with.
export function staminaInput(
  input: MonteCarloInput | undefined,
  umas: SimulatorUma[],
  source: number
) {
  const runner = input?.runners.find((row) => row.source_input_index === source);
  if (runner) return runner;
  const trainee = umas[source]?.trainee;
  return trainee
    ? ({
        stats: { stamina: Number(trainee.stamina) },
        running_style: trainee.runningStyle,
        motivation: Number(trainee.motivation)
      } as Pick<MonteCarloInput['runners'][number], 'stats' | 'running_style' | 'motivation'>)
    : undefined;
}
