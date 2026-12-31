import type { CareerFacilityColumn, CareerScheduledRace } from '@/components/game/career-types';
import type { CareerOptionalRaceToday } from '../career-race';
import type { DateOption } from './date-options';

// Above this fail rate on the best training, the expected loss outweighs a turn of rest.
export const REST_FAIL_RATE_PCT = 15;

// Players aim to stay at Great mood, so any lower mood is worth a recreation turn.
export const GREAT_MOOD = 5;

// A date that returns this much energy on average is worth taking instead of a plain rest.
export const DATE_ENERGY_FOR_REST = 30;

// Some turns cannot be spent on dates (races, Summer Camp), so leave a few turns per date left.
export const TURNS_PER_REMAINING_DATE = 4;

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
  | { kind: 'restAndRec'; reason: 'energy'; failRate: number }
  | { kind: 'restAndRec'; reason: 'mood' }
  | { kind: 'date'; date: DateOption; reason: 'chain' | 'energy' | 'mood' }
  | { kind: 'race'; raceName: string; isGoal: boolean; evScore: number | null };

/**
 * Picks the turn action to suggest, in priority order: goal race, a date chain running out of
 * time, rest (or an energy date), rec (or a date) below Great mood, optional race, training.
 */
export function recommendTurnAction(params: {
  bestTraining: TrainingOption | null;
  goalRaceToday: GoalRace | null;
  bestRaceToday: OptionalRace | null;
  consecutiveRaces: number;
  mood: number;
  turnsLeft: number;
  /** The game merges Rest and Recreation during Summer Camp, and blocks dates. */
  isSummerCamp: boolean;
  dateOptions: readonly DateOption[];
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

  // Without a training offer this is not a normal home turn, so Rec may not be available.
  const isHomeTurn = bestTraining !== null;
  const dateOptions = isHomeTurn && !params.isSummerCamp ? params.dateOptions : [];

  const urgentDate = findUrgentDate(dateOptions, params.turnsLeft);
  if (urgentDate) return { kind: 'date', date: urgentDate, reason: 'chain' };

  const bestFailRate = bestTraining?.failRate ?? null;
  if (bestFailRate !== null && bestFailRate >= REST_FAIL_RATE_PCT) {
    const energyDate = findEnergyDate(dateOptions);
    if (energyDate) return { kind: 'date', date: energyDate, reason: 'energy' };

    if (params.isSummerCamp) {
      return { kind: 'restAndRec', reason: 'energy', failRate: bestFailRate };
    }

    return { kind: 'rest', failRate: bestFailRate };
  }

  if (isHomeTurn && mood < GREAT_MOOD) {
    const moodDate = findMoodDate(dateOptions);
    if (moodDate) return { kind: 'date', date: moodDate, reason: 'mood' };

    return params.isSummerCamp ? { kind: 'restAndRec', reason: 'mood' } : { kind: 'rec' };
  }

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

// The card furthest behind goes first, since it needs the most of the remaining turns.
function findUrgentDate(dates: readonly DateOption[], turnsLeft: number): DateOption | null {
  const behind = dates.filter(
    (date) => date.datesLeft > 0 && turnsLeft <= date.datesLeft * TURNS_PER_REMAINING_DATE
  );

  return behind.sort((a, b) => b.datesLeft - a.datesLeft)[0] ?? null;
}

function findEnergyDate(dates: readonly DateOption[]): DateOption | null {
  const energyDates = dates.filter((date) => date.averageUsableEnergy >= DATE_ENERGY_FOR_REST);

  return energyDates.sort((a, b) => b.averageUsableEnergy - a.averageUsableEnergy)[0] ?? null;
}

// Rec always raises mood, so a date only replaces it when the date raises mood too.
function findMoodDate(dates: readonly DateOption[]): DateOption | null {
  const moodDates = dates.filter((date) => date.averageMood > 0);

  return moodDates.sort((a, b) => b.averageMood - a.averageMood || b.score - a.score)[0] ?? null;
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
        reason: 'Rec, mood is below Great'
      };
    case 'restAndRec':
      return {
        label: 'Rest & Rec',
        reason:
          action.reason === 'energy'
            ? `Rest & Rec, the best training fails ${action.failRate}%`
            : 'Rest & Rec, mood is below Great'
      };
    case 'date':
      return { label: 'Date', reason: describeDateReason(action) };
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

function describeDateReason(action: Extract<TurnAction, { kind: 'date' }>): string {
  const { date } = action;
  const energy = `about +${Math.round(date.averageEnergy)} E (${date.energyRange.min} to ${date.energyRange.max})`;

  switch (action.reason) {
    case 'chain':
      return `Date ${date.partnerName}, ${date.datesLeft} dates left to finish the chain`;
    case 'energy':
      return `Date ${date.partnerName} instead of resting, ${energy}`;
    case 'mood':
      return `Date ${date.partnerName}, mood is below Great, ${energy}`;
    default: {
      const unhandled: never = action.reason;
      return unhandled;
    }
  }
}
