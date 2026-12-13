import type { RaceGrade } from '@/components/game/race-types';
import { raceBanner } from '@/lib/game-assets/art-links';
import { MONTH_LABELS, SCHEDULE_YEARS } from '@/lib/game-data/racing/race-schedule-import';
import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
import type { GameRegion } from '../../companion-live-state';
import { turnToCalendarSlot } from '../career-race';
import type { MasterRouteGoal } from '../local-master';
import { bundledRouteGoals } from './generated/trainee-routes';

export interface CareerRace {
  name: string;
  grade: RaceGrade | 'Debut' | null;
  image?: string;
  course?: string;
  needFans?: number;
}

interface RaceGoal extends CareerRace {
  kind: 'race';
  placement: string;
}

type Objective = RaceGoal | { kind: 'fans' | 'results' | 'scenario'; name: string };

export interface GoalDay {
  turn: number;
  slotId: string;
  year: string;
  date: string;
  choices: Objective[];
}

interface RouteOptions {
  cardId: number | null;
  scenarioId: number | null;
  region: GameRegion;
  localRoutes?: ReadonlyMap<number, readonly MasterRouteGoal[]>;
  programs?: ReadonlyMap<number, RaceProgramEntry> | null;
}

const grades = new Map<number, RaceGrade>([
  [100, 'G1'],
  [200, 'G2'],
  [300, 'G3'],
  [400, 'OP'],
  [500, 'Pre-OP']
]);
const resultGrades = new Map([
  [100, 'G1'],
  [200, 'G2 or higher'],
  [300, 'graded']
]);

function goalDate(turn: number): GoalDay | null {
  const slot = turn === 12 ? { year: 'junior', month: 6, half: 2 } : turnToCalendarSlot(turn);
  if (!slot) return null;

  const year = SCHEDULE_YEARS.find((item) => item.id === slot.year);
  if (!year) return null;

  return {
    turn,
    slotId: [slot.year, slot.month, slot.half].join('-'),
    year: year.shortLabel,
    date: (slot.half === 1 ? 'Early ' : 'Late ') + MONTH_LABELS[slot.month - 1],
    choices: []
  };
}

function resultGoal(goal: MasterRouteGoal): string {
  const count = goal.value2;
  const grade = resultGrades.get(goal.conditionId);
  const races = [count, grade, count === 1 ? 'race' : 'races'].filter(Boolean).join(' ');
  return goal.value1 === 1 ? 'Win ' + races : 'Top ' + goal.value1 + ' in ' + races;
}

function raceObjective({
  goal,
  details,
  program
}: {
  goal: MasterRouteGoal;
  details?: MasterRouteGoal;
  program?: RaceProgramEntry;
}): RaceGoal {
  const grade = grades.get(goal.grade ?? details?.grade ?? 0) ?? program?.grade ?? null;
  const thumbnail = goal.thumbnailId ?? details?.thumbnailId;
  const distance = goal.distance ?? details?.distance ?? program?.distance;
  const ground = goal.ground ?? details?.ground ?? program?.ground;
  let surface = program?.surface;
  if (ground === 1) surface = 'Turf';
  if (ground === 2) surface = 'Dirt';
  const length = distance ? distance.toLocaleString('en-US') + ' m' : '';
  const course = [surface, length].filter(Boolean).join(' ');

  const debut = goal.turn === 12;
  let placement = 'Run';
  if (goal.value1 === 1) placement = 'Win';
  else if (goal.value1 > 1) placement = 'Top ' + goal.value1;

  return {
    kind: 'race',
    name:
      goal.raceName ||
      details?.raceName ||
      program?.name ||
      (debut ? 'Junior Make Debut' : 'Goal race'),
    grade: debut ? 'Debut' : grade,
    placement,
    course,
    needFans: goal.needFans ?? details?.needFans ?? program?.needFanCount,
    image: thumbnail ? raceBanner(thumbnail) : program?.image
  };
}

function addGoal(days: Map<number, GoalDay>, turn: number, objective: Objective) {
  const day = days.get(turn) ?? goalDate(turn);
  if (!day) return;

  // Several routes use different program IDs for the same race on the same turn.
  if (day.choices.some((item) => item.kind === objective.kind && item.name === objective.name))
    return;

  day.choices.push(objective);
  days.set(turn, day);
}

function routeDays({ cardId, region, scenarioId, localRoutes, programs }: RouteOptions) {
  const days = new Map<number, GoalDay>();
  // Project L'Arc and Beyond Dreams replace the normal trainee route.
  if (!cardId || scenarioId === 6 || scenarioId === 13) return days;

  const trackblazer = scenarioId === 4;

  const charaId = cardId >= 100000 ? Math.floor(cardId / 100) : cardId;
  const bundled = bundledRouteGoals(region, charaId);
  const local = localRoutes?.get(charaId)?.filter((goal) => goal.scenarioGroupId === 100);
  const route = local?.length ? local : bundled;

  for (const goal of route) {
    if (trackblazer && goal.turn > 12) continue;

    if (goal.conditionType === 1) {
      // The connected game provides placements but can omit the course and fan requirement.
      const details = local?.length
        ? bundled.find((row) => row.conditionType === 1 && row.conditionId === goal.conditionId)
        : undefined;
      const race = raceObjective({ goal, details, program: programs?.get(goal.conditionId) });
      addGoal(days, goal.turn, race);
    } else if (goal.conditionType === 2) {
      addGoal(days, goal.turn, { kind: 'results', name: resultGoal(goal) });
    } else if (goal.conditionType === 3) {
      addGoal(days, goal.turn, {
        kind: 'fans',
        name: 'Reach ' + goal.value1.toLocaleString('en-US') + ' fans'
      });
    }
  }

  if (trackblazer) {
    for (const turn of [24, 48, 72]) {
      addGoal(days, turn, { kind: 'scenario', name: 'Meet the Result Points target' });
    }
  }

  return days;
}

export function traineeGoals(options: RouteOptions) {
  const days = [...routeDays(options).values()].sort((a, b) => a.turn - b.turn);
  const fixedRaces: RaceGoal[] = [];
  const milestones: GoalDay[] = [];
  let raceCount = 0;

  for (const day of days) {
    const first = day.choices[0];
    if (first?.kind === 'race') {
      raceCount++;
      if (day.choices.length === 1) fixedRaces.push(first);
    } else {
      milestones.push(day);
    }
  }

  const races = raceCount + (raceCount === 1 ? ' race' : ' races');
  const count = milestones.length;
  const summary =
    count === 0 ? races : races + ', ' + count + (count === 1 ? ' milestone' : ' milestones');

  return { days, fixedRaces, milestones, raceCount, summary };
}

export type TraineeGoals = ReturnType<typeof traineeGoals>;
