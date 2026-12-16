import type { CareerFacilityColumn, CareerScheduledRace } from '@/components/game/career-types';
import type { CareerOptionalRaceToday } from '../career-race';

// Above this fail rate on the best training, the expected loss outweighs a turn of rest.
export const REST_FAIL_RATE_PCT = 15;

// Players aim to stay at Great mood, so any lower mood is worth a recreation turn.
export const GREAT_MOOD = 5;

// A third race in a row risks a mood drop or a negative condition.
export const MAX_RACES_IN_A_ROW = 2;

// Training also builds bond and hints that the EV undervalues, so a race has to win clearly.
export const RACE_EV_MARGIN = 1.1;

type TrainingOption = Pick<CareerFacilityColumn, 'shortLabel' | 'evScore' | 'failRate'>;
type GoalRace = Pick<CareerScheduledRace, 'badge' | 'rewardEstimate'>;
type OptionalRace = Pick<CareerOptionalRaceToday, 'name' | 'eligible' | 'aptitudeFit' | 'reward'>;

export type TurnAction =
  | { kind: 'train'; facilityLabel: string; evScore: number }
  | { kind: 'rest'; failRate: number }
  | { kind: 'rec' }
  | { kind: 'race'; raceName: string; isGoal: boolean; evScore: number | null };

/** Picks the turn action to suggest, in priority order: goal race, rest, rec, optional race, training. */
export function recommendTurnAction(params: {
  bestTraining: TrainingOption | null;
  goalRaceToday: GoalRace | null;
  bestRaceToday: OptionalRace | null;
  consecutiveRaces: number;
  mood: number;
}): TurnAction | null {
  const { bestTraining, goalRaceToday, bestRaceToday, consecutiveRaces, mood } = params;

  if (goalRaceToday) {
    return {
      kind: 'race',
      raceName: goalRaceToday.badge.name,
      isGoal: true,
      evScore: goalRaceToday.rewardEstimate?.evScore ?? null
    };
  }

  const bestFailRate = bestTraining?.failRate ?? null;
  if (bestFailRate !== null && bestFailRate >= REST_FAIL_RATE_PCT) {
    return { kind: 'rest', failRate: bestFailRate };
  }

  // Without a training offer this is not a normal home turn, so Rec may not be available.
  const isHomeTurn = bestTraining !== null;
  if (isHomeTurn && mood < GREAT_MOOD) return { kind: 'rec' };

  const trainingEv = bestTraining?.evScore ?? 0;
  if (
    bestRaceToday &&
    isOptionalRaceWorthIt({ race: bestRaceToday, trainingEv, consecutiveRaces })
  ) {
    return {
      kind: 'race',
      raceName: bestRaceToday.name,
      isGoal: false,
      evScore: bestRaceToday.reward.evScore
    };
  }

  if (!bestTraining) return null;

  return { kind: 'train', facilityLabel: bestTraining.shortLabel, evScore: bestTraining.evScore };
}

function isOptionalRaceWorthIt(params: {
  race: OptionalRace;
  trainingEv: number;
  consecutiveRaces: number;
}): boolean {
  const { race, trainingEv, consecutiveRaces } = params;

  if (!race.eligible) return false;
  if (race.aptitudeFit === 'mismatch') return false;

  const racesInARowAfterThis = consecutiveRaces + 1;
  if (racesInARowAfterThis > MAX_RACES_IN_A_ROW) return false;

  return race.reward.evScore >= trainingEv * RACE_EV_MARGIN;
}

/** Short label and reason for showing a recommendation in the UI. */
export function describeTurnAction(action: TurnAction): { label: string; reason: string } {
  switch (action.kind) {
    case 'train':
      return {
        label: action.facilityLabel,
        reason: `Train ${action.facilityLabel}, highest EV (${Math.round(action.evScore)})`
      };
    case 'rest':
      return {
        label: 'Rest',
        reason: `Rest, the best training fails ${action.failRate}%`
      };
    case 'rec':
      return {
        label: 'Rec',
        reason: 'Rec or a friend date, mood is below Great'
      };
    case 'race':
      return {
        label: 'Race',
        reason: action.isGoal
          ? `Race ${action.raceName}, it is a goal race`
          : `Race ${action.raceName}, it beats the best training EV`
      };
    default: {
      const unhandled: never = action;
      return unhandled;
    }
  }
}
