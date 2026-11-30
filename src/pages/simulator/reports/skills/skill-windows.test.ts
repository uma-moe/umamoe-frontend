import { expect, it } from 'vitest';
import { startHistogram, windowGrid, windowSkills } from './skill-windows';
import type { MonteCarloResult, SimulatorProcTrace } from '../../simulator-repository';

const SKILL = 200101;
const TARGET_SPEED = 27;

/** One race per start time: the runner in slot 0 fires the skill once, for four seconds, on herself. */
function racesStartingAt(starts: number[]): MonteCarloResult {
  const traces = starts.map((start): SimulatorProcTrace => ({
    activations: [[0, SKILL, 0, 0, start, start * 20, 4, 1, 0, 1]],
    effects: [[0, TARGET_SPEED, 1, 0.35]]
  }));

  return {
    schema_version: 5,
    engine_build: 'test',
    runs: starts.length,
    seeds: starts.map((_, run) => run),
    finish_order: starts.map(() => [0]),
    finish_times: starts.map(() => [100]),
    skill_procs: traces
  };
}

function onlySkill(starts: number[]) {
  const grid = windowGrid(0, 100);
  return windowSkills(racesStartingAt(starts), 0, [SKILL], new Map(), grid, [])[0]!;
}

it('draws a skill as a boxplot of its starts, with whiskers around 95% of them', () => {
  const everySecondFromTenToFifty = Array.from({ length: 41 }, (_, index) => 10 + index);

  const skill = onlySkill(everySecondFromTenToFifty);

  expect(skill.spread).toEqual({ low: 11, q1: 20, median: 30, q3: 40, high: 49 });
  expect(skill.box).toEqual({ from: 20, to: 40 });
  expect(skill.whisker).toEqual({ from: 11, to: 49 });
  expect(skill.median).toBe(30);
  expect(skill.fixed).toBe(false);
});

it('names what the skill does and where it usually starts', () => {
  const skill = onlySkill([20, 30, 40]);

  expect(skill).toMatchObject({
    kind: 'speed',
    effect: '+0.35 m/s',
    duration: 4,
    distance: 600,
    races: 3,
    rate: 100
  });
});

it('treats a skill that starts at the same moment every race as fixed', () => {
  const skill = onlySkill([30, 30.5, 31, 31.5]);

  expect(skill.fixed).toBe(true);
});

it('bins the starts between the whiskers and scales the bars to the fullest bin', () => {
  const twoEarlyOneLate = [10, 10, 10, 10, 20, 20];

  const histogram = startHistogram(onlySkill(twoEarlyOneLate), 2);

  expect(histogram.bars).toEqual([1, 0.5]);
  expect(histogram.at(15)).toBe(0.5);
  expect(histogram.at(25)).toBeUndefined();
});
