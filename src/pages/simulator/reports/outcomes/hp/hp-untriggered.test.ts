import { describe, expect, it } from 'vitest';
import {
  runningStyleValue,
  silentReason,
  witActivationChance,
  type HpRaceFacts
} from './hp-untriggered';

/** A Pace Chaser at Nakayama, turf 2,000 m, right-handed, on firm ground in sunny spring. */
const race: HpRaceFacts = {
  runningStyle: runningStyleValue('Senko'),
  distanceType: 3,
  surface: 1,
  rotation: 1,
  ground: 1,
  weather: 1,
  season: 1,
  trackId: 10005,
  distance: 2000
};

describe('silentReason', () => {
  it('names the style, distance, surface or direction a skill is for when the race is another', () => {
    const reasons = [
      'running_style==3&phase_random==1&order_rate>=40',
      'distance_type==2&straight_random==1',
      'ground_type==2&accumulatetime>=5&infront_near_lane_time>=3',
      'rotation==2'
    ].map((conditions) => silentReason(conditions, race));

    expect(reasons).toEqual([
      { kind: 'ruled-out', text: 'Late Surger only' },
      { kind: 'ruled-out', text: 'Mile only' },
      { kind: 'ruled-out', text: 'Dirt only' },
      { kind: 'ruled-out', text: 'Left-handed only' }
    ]);
  });

  it('lists every ground the alternatives would take', () => {
    const wetConditions = 'ground_condition==2@ground_condition==3@ground_condition==4';
    const muddy = 'ground_type==2&ground_condition==3@ground_type==2&ground_condition==4';

    expect(silentReason(wetConditions, race)).toEqual({
      kind: 'ruled-out',
      text: 'Good, Soft or Heavy ground only'
    });
    expect(silentReason(muddy, race)).toEqual({
      kind: 'ruled-out',
      text: 'Dirt only, Soft or Heavy ground only'
    });
  });

  it('reads a term that excludes the race the same way', () => {
    expect(silentReason('ground_condition!=1&phase==1', race)).toEqual({
      kind: 'ruled-out',
      text: 'Good, Soft or Heavy ground only'
    });
    expect(silentReason('is_basis_distance==0&phase==2', race)).toEqual({
      kind: 'ruled-out',
      text: 'Non-standard distances only'
    });
  });

  it('counts a skill as missed when one alternative fits the race', () => {
    const eitherStyle =
      'running_style==2&distance_rate>=50&is_overtake==1@running_style==3&distance_rate>=50&is_overtake==1';

    expect(silentReason(eitherStyle, race)).toEqual({ kind: 'missed' });
    expect(silentReason('phase_random==1', race)).toEqual({ kind: 'missed' });
    expect(silentReason('', race)).toEqual({ kind: 'missed' });
  });
});

describe('witActivationChance', () => {
  it('follows the game’s wit roll and never drops under a fifth', () => {
    expect(witActivationChance(556, 3)).toBeCloseTo(0.8381, 4);
    expect(witActivationChance(1200, 5)).toBeCloseTo(1 - 90 / 1248, 4);
    expect(witActivationChance(100, 1)).toBe(0.2);
    expect(witActivationChance(0, 3)).toBe(0.2);
  });
});
