import { describe, expect, it, vi } from 'vitest';
import type { MonteCarloResult } from '../../simulator-repository';
import type { SimulatorUma } from '../../simulator-uma';
import { raceReplayKpis, representativeRaces } from './representative-races';

/** Five races between two runners; runner 0 finishes in the given times and wins only her two fastest. */
function batch(ownTimes: number[]): MonteCarloResult {
  const rivalTime = 100.5;

  return {
    schema_version: 5,
    engine_build: 'test',
    runs: ownTimes.length,
    seeds: ownTimes.map((_, race) => race),
    finish_order: ownTimes.map((time) => (time < rivalTime ? [0, 1] : [1, 0])),
    finish_times: ownTimes.map((time) => [time, rivalTime])
  };
}

const umas = [{ name: 'Alpha', cardId: 100101 }, { name: 'Bravo' }] as SimulatorUma[];

describe('representativeRaces', () => {
  it('picks her fastest race, the one at her median finish and her slowest', () => {
    const result = batch([101, 99, 103, 100, 102]);

    const races = representativeRaces(result, 0);

    expect(races).toEqual([
      { id: 'fastest', label: 'Fastest race', race: 1, finishTime: 99, place: 1 },
      { id: 'average', label: 'Average race', race: 0, finishTime: 101, place: 2 },
      { id: 'slowest', label: 'Slowest race', race: 2, finishTime: 103, place: 2 }
    ]);
  });

  it('takes a race she ran as the average of an even number of races', () => {
    const result = batch([100, 101, 102, 103]);

    const average = representativeRaces(result, 0)[1]!;

    expect(average).toMatchObject({ race: 1, finishTime: 101 });
  });

  it('lists a race once when a small batch has fewer than three to tell apart', () => {
    const races = representativeRaces(batch([100, 101]), 0);

    expect(races.map((entry) => entry.id)).toEqual(['fastest', 'slowest']);
  });

  it('has no races for a runner the batch holds no finish for', () => {
    expect(representativeRaces(batch([]), 0)).toEqual([]);
  });
});

describe('raceReplayKpis', () => {
  it('shows each race as a tile whose button replays that race', () => {
    const onwatch = vi.fn();

    const [fastest] = raceReplayKpis({
      result: batch([101, 99, 103, 100, 102]),
      umas,
      followed: 0,
      onwatch
    });
    fastest!.action!.onselect();

    expect(fastest).toMatchObject({
      label: 'Fastest race',
      subjects: [{ text: 'Alpha', cardId: 100101 }],
      detail: '1st of 2, race 2'
    });
    expect(onwatch).toHaveBeenCalledWith(1);
  });
});
