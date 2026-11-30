import { describe, expect, it } from 'vitest';
import type { ComparedRaces, RangedRoomEstimate } from '../../simulator-repository';
import {
  figureDifferenceText,
  figureRangeText,
  figureText,
  figureVerdict,
  isEvenDifference,
  pairedDifference,
  roomAverage,
  runnerRooms
} from './team-runner-figures';

// Four rooms: a win on a full spurt, a full spurt her first check had refused, a short spurt, and a room she ran dry in.
const races: ComparedRaces = {
  place: [1, 3, 2, 6],
  finish_time: [95.1, 95.6, 95.4, 96.8],
  lengths_behind: [0, 2.1, 1.2, 7.5],
  max_hp: [2000, 2000, 2000, 2000],
  final_hp: [310, 120, 40, 0],
  exhausted_at: [null, null, null, 1520],
  spurt: [1, 1, 2, 8],
  spurt_start: [1067, 1110, 1140, null],
  check_distance: [1067, 1067, 1067, 1067],
  check_hp: [900, 700, 640, 500],
  need_hp: [700, 720, 720, 720],
  check_result: [1, 2, 2, 8],
  rushed_seconds: [0, 0, 0, 3.5],
  late_start: [false, false, false, true],
  start_delay: [0.05, 0.06, 0.04, 0.12],
  hp_events: [[], [], [], []],
  hp_curve: ''
};

describe('team runner figures', () => {
  it('reads each figure room by room', () => {
    const rooms = runnerRooms(races);

    expect(rooms.winRate).toEqual([1, 0, 0, 0]);
    expect(rooms.place).toEqual([1, 3, 2, 6]);
    expect(rooms.time).toEqual([95.1, 95.6, 95.4, 96.8]);
    expect(rooms.survived).toEqual([1, 1, 1, 0]);
    expect(rooms.finishHp).toEqual([310, 120, 40, 0]);
  });

  it('counts a spurt as full only when her first check allowed it', () => {
    const withoutCheck = { ...races, check_result: [null, null, null, null] };

    expect(runnerRooms(races).fullSpurt).toEqual([1, 0, 0, 0]);
    expect(runnerRooms(withoutCheck).fullSpurt).toEqual([1, 1, 0, 0]);
  });

  it('averages the rooms and has no average without any', () => {
    expect(roomAverage([310, 120, 40, 0])).toBe(117.5);
    expect(roomAverage([])).toBeUndefined();
  });

  it('pairs two runners room by room', () => {
    const survived = [1, 1, 1, 1, 1, 1, 1, 1];
    const baseline = [1, 0, 1, 0, 1, 1, 0, 1];

    const difference = pairedDifference(survived, baseline);

    expect(difference?.samples).toBe(8);
    expect(difference?.mean).toBe(0.375);
    expect(difference?.standard_error).toBeCloseTo(0.183, 3);
    expect(difference?.ci[0]).toBeCloseTo(0.016, 3);
    expect(difference?.ci[1]).toBeCloseTo(0.734, 3);
  });

  it('has no spread when every room moved alike, and no difference when the rooms do not match', () => {
    const shifted = pairedDifference([120, 220, 320], [100, 200, 300]);

    expect(shifted?.mean).toBe(20);
    expect(shifted?.ci).toEqual([20, 20]);
    expect(pairedDifference([1, 0], [1])).toBeUndefined();
    expect(pairedDifference([], [])).toBeUndefined();
  });

  it('calls a higher share better and a higher place or time worse', () => {
    const range = (ci: [number, number]): RangedRoomEstimate => ({
      samples: 500,
      mean: (ci[0] + ci[1]) / 2,
      standard_error: 0,
      ci
    });

    expect(figureVerdict('winRate', range([0.01, 0.03]))).toBe('better');
    expect(figureVerdict('winRate', range([-0.03, -0.01]))).toBe('worse');
    expect(figureVerdict('time', range([0.02, 0.08]))).toBe('worse');
    expect(figureVerdict('place', range([-0.4, -0.1]))).toBe('better');
    expect(figureVerdict('time', range([-0.02, 0.01]))).toBe('unclear');
  });

  it('writes each figure in its own unit', () => {
    expect(figureText('winRate', 0.4213)).toBe('42.1%');
    expect(figureText('survived', 1)).toBe('100.0%');
    expect(figureText('place', 2.44)).toBe('2.4');
    expect(figureText('time', 117.268)).toBe('1:57.27');
    expect(figureText('finishHp', 1408.6)).toBe('1,409');
  });

  it('signs a difference and leaves an even one unsigned', () => {
    expect(figureDifferenceText('winRate', 0.0124)).toBe('+1.2');
    expect(figureDifferenceText('fullSpurt', -0.176)).toBe('−17.6');
    expect(figureDifferenceText('survived', -0.0004)).toBe('0.0');
    expect(figureDifferenceText('place', -0.13)).toBe('−0.1');
    expect(figureDifferenceText('time', 0.034)).toBe('+0.03');
    expect(figureDifferenceText('time', -0.004)).toBe('0.00');
    expect(figureDifferenceText('finishHp', 1129.4)).toBe('+1,129');
    expect(figureDifferenceText('finishHp', -0.3)).toBe('0');
  });

  it('calls a difference even once it rounds to nothing', () => {
    expect(isEvenDifference('survived', -0.0004)).toBe(true);
    expect(isEvenDifference('survived', 0.002)).toBe(false);
    expect(isEvenDifference('finishHp', 0.4)).toBe(true);
    expect(isEvenDifference('finishHp', -1)).toBe(false);
  });

  it('says where a difference likely lies in the figure’s unit', () => {
    const range = (ci: [number, number]) => ({ samples: 500, mean: 0, standard_error: 0, ci });

    expect(figureRangeText('winRate', range([-0.004, 0.028]))).toBe('likely −0.4 to +2.8 points');
    expect(figureRangeText('time', range([-0.052, -0.011]))).toBe('likely −0.05 to −0.01 s');
    expect(figureRangeText('finishHp', range([96.2, 161.8]))).toBe('likely +96 to +162 HP');
  });
});
