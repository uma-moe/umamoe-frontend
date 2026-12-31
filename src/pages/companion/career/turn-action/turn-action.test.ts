import { describe, expect, it } from 'vitest';
import type { CareerRaceRewardEstimate } from '../career-race';
import type { DateOption } from './date-options';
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

function makeDate(overrides: Partial<DateOption> = {}): DateOption {
  return {
    partnerName: 'Riko Kashimoto',
    datesLeft: 3,
    averageEnergy: 20,
    energyRange: { min: 15, max: 25 },
    averageUsableEnergy: 20,
    averageMood: 1,
    score: 40,
    ...overrides
  };
}

const speedTraining = { shortLabel: 'Spd', evScore: 80, failRate: 4 };

const goalRace = {
  badge: { id: '1', name: 'Japanese Derby', grade: 'G1' as const },
  rewardEstimate: makeReward(60)
};

// A Great-mood home turn early in the career with nothing pulling away from training.
const calmTurn: Parameters<typeof recommendTurnAction>[0] = {
  bestTraining: speedTraining,
  goalRaceToday: null,
  bestRaceToday: null,
  consecutiveRaces: 0,
  mood: 5,
  turnsLeft: 40,
  isSummerCamp: false,
  dateOptions: []
};

describe('recommendTurnAction', () => {
  it('suggests the goal race even when training scores higher', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      goalRaceToday: goalRace,
      consecutiveRaces: 2,
      mood: 3
    });

    expect(action).toEqual({ kind: 'race', raceName: 'Japanese Derby', isGoal: true, evScore: 60 });
  });

  it('suggests rest when the best training fail rate reaches the limit', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestTraining: { ...speedTraining, failRate: 15 },
      bestRaceToday: makeOptionalRace({ evScore: 200 })
    });

    expect(action).toEqual({ kind: 'rest', failRate: 15 });
  });

  it.each([1, 3, 4])('suggests rec when mood is %i, below Great', (mood) => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestRaceToday: makeOptionalRace({ evScore: 200 }),
      mood
    });

    expect(action).toEqual({ kind: 'rec' });
  });

  it('suggests rest over rec when the best training is too risky', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestTraining: { ...speedTraining, failRate: 20 },
      mood: 2
    });

    expect(action?.kind).toBe('rest');
  });

  it('suggests an optional race that clearly beats training', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestRaceToday: makeOptionalRace({ evScore: 88 }),
      consecutiveRaces: 1
    });

    expect(action).toMatchObject({ kind: 'race', raceName: 'Arima Kinen', isGoal: false });
  });

  it('keeps training when the race is only slightly better', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestRaceToday: makeOptionalRace({ evScore: 87 })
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
      ...calmTurn,
      bestRaceToday: race,
      consecutiveRaces: streak
    });

    expect(action?.kind).toBe('train');
  });

  it('returns nothing when there is no training or race to suggest, even below Great mood', () => {
    const action = recommendTurnAction({ ...calmTurn, bestTraining: null, mood: 3 });

    expect(action).toBeNull();
  });
});

describe('recommendTurnAction during Summer Camp', () => {
  it('suggests the merged action instead of rest when training is risky', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      isSummerCamp: true,
      bestTraining: { ...speedTraining, failRate: 25 }
    });

    expect(action).toEqual({ kind: 'restAndRec', reason: 'energy', failRate: 25 });
  });

  it('suggests the merged action instead of rec below Great mood', () => {
    const action = recommendTurnAction({ ...calmTurn, isSummerCamp: true, mood: 4 });

    expect(action).toEqual({ kind: 'restAndRec', reason: 'mood' });
  });
});

describe('recommendTurnAction with dates', () => {
  it('suggests the best date over plain rec below Great mood', () => {
    const weakDate = makeDate({ partnerName: 'Tazuna', score: 20 });
    const strongDate = makeDate({ partnerName: 'Riko', score: 50 });

    const action = recommendTurnAction({
      ...calmTurn,
      mood: 4,
      dateOptions: [strongDate, weakDate]
    });

    expect(action).toEqual({ kind: 'date', date: strongDate, reason: 'mood' });
  });

  it('prefers the date that raises mood most, then the higher score', () => {
    const noMoodDate = makeDate({ partnerName: 'Tazuna', averageMood: 0, score: 90 });
    const smallMoodDate = makeDate({ partnerName: 'Riko', averageMood: 1, score: 60 });
    const bigMoodDate = makeDate({ partnerName: 'Darley', averageMood: 2, score: 30 });

    const action = recommendTurnAction({
      ...calmTurn,
      mood: 3,
      dateOptions: [noMoodDate, smallMoodDate, bigMoodDate]
    });

    expect(action).toEqual({ kind: 'date', date: bigMoodDate, reason: 'mood' });
  });

  it('keeps plain rec when no date raises mood', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      mood: 3,
      dateOptions: [makeDate({ averageMood: 0 })]
    });

    expect(action).toEqual({ kind: 'rec' });
  });

  it('suggests a date instead of rest when it returns enough usable energy', () => {
    const energyDate = makeDate({ averageUsableEnergy: 30 });

    const action = recommendTurnAction({
      ...calmTurn,
      bestTraining: { ...speedTraining, failRate: 25 },
      dateOptions: [energyDate]
    });

    expect(action).toEqual({ kind: 'date', date: energyDate, reason: 'energy' });
  });

  it('keeps rest when no date returns enough energy', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestTraining: { ...speedTraining, failRate: 25 },
      dateOptions: [makeDate({ averageEnergy: 45, averageUsableEnergy: 29 })]
    });

    expect(action?.kind).toBe('rest');
  });

  it('does not suggest a date over training at Great mood while there is time left', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      turnsLeft: 13,
      dateOptions: [makeDate({ datesLeft: 3, score: 500 })]
    });

    expect(action?.kind).toBe('train');
  });

  it('suggests the card furthest behind once the career is running out of turns', () => {
    const almostDone = makeDate({ partnerName: 'Tazuna', datesLeft: 1 });
    const farBehind = makeDate({ partnerName: 'Riko', datesLeft: 3 });

    const action = recommendTurnAction({
      ...calmTurn,
      turnsLeft: 12,
      bestRaceToday: makeOptionalRace({ evScore: 200 }),
      dateOptions: [almostDone, farBehind]
    });

    expect(action).toEqual({ kind: 'date', date: farBehind, reason: 'chain' });
  });

  it.each([
    { case: 'below Great mood', mood: 3, turnsLeft: 40 },
    { case: 'with a chain running out of time', mood: 5, turnsLeft: 12 }
  ])('never suggests a date during summer camp $case', ({ mood, turnsLeft }) => {
    const action = recommendTurnAction({
      ...calmTurn,
      mood,
      turnsLeft,
      isSummerCamp: true,
      dateOptions: [makeDate({ datesLeft: 3 })]
    });

    expect(action?.kind).not.toBe('date');
  });

  it('never suggests a date outside a normal home turn', () => {
    const action = recommendTurnAction({
      ...calmTurn,
      bestTraining: null,
      turnsLeft: 2,
      dateOptions: [makeDate()]
    });

    expect(action).toBeNull();
  });
});

describe('describeTurnAction', () => {
  it('labels non-training actions by the action name', () => {
    const rest = describeTurnAction({ kind: 'rest', failRate: 22 });

    expect(rest).toEqual({ label: 'Rest', reason: 'Rest, the best training fails 22%' });
  });

  it('explains a date with its average energy and range', () => {
    const date = makeDate({ averageEnergy: 27.5, energyRange: { min: 20, max: 35 } });

    const described = describeTurnAction({ kind: 'date', date, reason: 'energy' });

    expect(described.reason).toBe('Date Riko Kashimoto instead of resting, about +28 E (20 to 35)');
  });
});
