import { describe, expect, it } from 'vitest';
import type { StaminaResult } from '../../../simulator-repository';
import { hpModes } from './hp-modes';

const sections = (seconds: Record<number, number>) =>
  Array.from({ length: 24 }, (_, index) => seconds[index] ?? 0);

describe('modes of her races', () => {
  it('names how often each came up, how long it lasted and where', () => {
    const result = {
      mode_races: { downhill: 0.5, pace_down: 0.4, rushed: 0.01, blocked: 1 },
      mode_seconds: {
        downhill: sections({ 4: 1, 5: 1, 15: 0.5, 16: 0.1 }),
        pace_down: sections({ 1: 1.2 }),
        rushed: sections({ 3: 0.05 }),
        blocked: sections({ 3: 5 })
      }
    } as unknown as StaminaResult;

    expect(hpModes(result, 2400)).toEqual([
      {
        key: 'pace_down',
        label: 'Pace down',
        races: '40%',
        detail: 'Pace down in 40% of races, for 3.0 s each',
        stretches: [{ at: 100, length: 100 }]
      },
      {
        key: 'downhill',
        label: 'Downhill',
        races: '50%',
        detail: 'Downhill in 50% of races, for 5.2 s each',
        stretches: [
          { at: 400, length: 200 },
          { at: 1500, length: 100 }
        ]
      }
    ]);
  });

  it('has none before a result', () => {
    expect(hpModes(undefined, 2400)).toEqual([]);
  });
});
