import { describe, expect, it } from 'vitest';
import type { CareerRaceRewardEstimate } from '../career-race';
import { describeTurnAction, recommendTurnAction } from './turn-action';

function makeReward(evScore: number): CareerRaceRewardEstimate {
  return {
    isGoal: false,
    isAllStats: false,
    statPerType: 10,
    totalStats: 10,
    statLabel: '+10 stat',
    spGain: 35,
    fanGain: 1800,
    energyDelta: -15,
    hintChancePct: null,
    hasG1Spark: false,
    clearsFanGate: false,
    evScore
  };
}

const speedTraining = { shortLabel: 'Spd', evScore: 80, failRate: 4 };

const goalRace = {
  badge: { id: '1', name: 'Japanese Derby', grade: 'G1' as const },
  rewardEstimate: makeReward(60)
};

function makeOptionalRace(overrides: {
  evScore: number;
  eligible?: boolean;
  aptitudeFit?: 'ideal' | 'playable' | 'mismatch';
}) {
  return {
    name: 'Arima Kinen',
    eligible: overrides.eligible ?? true,
    aptitudeFit: overrides.aptitudeFit ?? 'ideal',
    reward: makeReward(overrides.evScore)
  };
}

describe('recommendTurnAction', () => {
  it('suggests the goal race even when training scores higher', () => {
    const action = recommendTurnAction({
      bestTraining: speedTraining,
      goalRaceToday: goalRace,
      bestRaceToday: null,
      consecutiveRaces: 2,
      mood: 3
    });

    expect(action).toEqual({ kind: 'race', raceName: 'Japanese Derby', isGoal: true, evScore: 60 });
  });

  it('suggests rest when the best training fail rate reaches the limit', () => {
    const riskyTraining = { ...speedTraining, failRate: 15 };

    const action = recommendTurnAction({
      bestTraining: riskyTraining,
      goalRaceToday: null,
      bestRaceToday: makeOptionalRace({ evScore: 200 }),
      consecutiveRaces: 0,
      mood: 5
    });

    expect(action).toEqual({ kind: 'rest', failRate: 15 });
  });

  it.each([1, 3, 4])('suggests rec when mood is %i, below Great', (mood) => {
    const action = recommendTurnAction({
      bestTraining: speedTraining,
      goalRaceToday: null,
      bestRaceToday: makeOptionalRace({ evScore: 200 }),
      consecutiveRaces: 0,
      mood
    });

    expect(action).toEqual({ kind: 'rec' });
  });

  it('suggests rest over rec when the best training is too risky', () => {
    const riskyTraining = { ...speedTraining, failRate: 20 };

    const action = recommendTurnAction({
      bestTraining: riskyTraining,
      goalRaceToday: null,
      bestRaceToday: null,
      consecutiveRaces: 0,
      mood: 2
    });

    expect(action?.kind).toBe('rest');
  });

  it('suggests an optional race that clearly beats training', () => {
    const action = recommendTurnAction({
      bestTraining: speedTraining,
      goalRaceToday: null,
      bestRaceToday: makeOptionalRace({ evScore: 88 }),
      consecutiveRaces: 1,
      mood: 5
    });

    expect(action).toMatchObject({ kind: 'race', raceName: 'Arima Kinen', isGoal: false });
  });

  it('keeps training when the race is only slightly better', () => {
    const action = recommendTurnAction({
      bestTraining: speedTraining,
      goalRaceToday: null,
      bestRaceToday: makeOptionalRace({ evScore: 87 }),
      consecutiveRaces: 0,
      mood: 5
    });

    expect(action).toEqual({ kind: 'train', facilityLabel: 'Spd', evScore: 80 });
  });

  it.each([
    { case: 'a third race in a row', race: makeOptionalRace({ evScore: 200 }), streak: 2 },
    {
      case: 'a race the runner cannot enter',
      race: makeOptionalRace({ evScore: 200, eligible: false }),
      streak: 0
    },
    {
      case: 'a race with poor aptitude',
      race: makeOptionalRace({ evScore: 200, aptitudeFit: 'mismatch' }),
      streak: 0
    }
  ])('skips $case', ({ race, streak }) => {
    const action = recommendTurnAction({
      bestTraining: speedTraining,
      goalRaceToday: null,
      bestRaceToday: race,
      consecutiveRaces: streak,
      mood: 5
    });

    expect(action?.kind).toBe('train');
  });

  it('returns nothing when there is no training or race to suggest, even below Great mood', () => {
    const action = recommendTurnAction({
      bestTraining: null,
      goalRaceToday: null,
      bestRaceToday: null,
      consecutiveRaces: 0,
      mood: 3
    });

    expect(action).toBeNull();
  });
});

describe('describeTurnAction', () => {
  it('labels non-training actions by the action name', () => {
    const rest = describeTurnAction({ kind: 'rest', failRate: 22 });

    expect(rest).toEqual({ label: 'Rest', reason: 'Rest, the best training fails 22%' });
  });
});
