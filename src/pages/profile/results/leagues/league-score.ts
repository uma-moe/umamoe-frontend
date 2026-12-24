import type { Runner } from '../../records/records-data';
import type { Field } from '../race-fields';
import type { LeagueStart } from './league-records';

export function leagueTier(tier: number) {
  const name = ['Bronze', 'Silver', 'Gold', 'Platinum'][Math.floor(tier / 10) - 1];
  const level = tier % 10;
  if (!name || level < 1 || level > 4 || !Number.isInteger(level)) return 'League rank ' + tier;

  return name + ' ' + level;
}

// Placement points before league score caps. The official total comes from the game.
export function placementPoints(place: number) {
  if (!Number.isInteger(place) || place < 1 || place > 12) return undefined;

  return [100, 60, 40, 30, 20][place - 1] ?? 10;
}

function teamPoints(places: (number | null)[]) {
  if (places.length !== 3 || new Set(places).size !== 3) return undefined;

  let total = 0;
  for (const place of places) {
    if (place == null) return undefined;

    const points = placementPoints(place);
    if (points == null) return undefined;

    total += points;
  }

  return total;
}

export function fieldPoints(field: Field) {
  return teamPoints(field.entrants.filter((entry) => entry.own).map((entry) => entry.rank));
}

type Finish = LeagueStart & { runner: Runner };

export function leagueRaces(runners: Runner[]) {
  const races = new Map<string, Finish[]>();
  for (const runner of runners) {
    for (const start of runner.leagueStarts ?? []) {
      if (start.tier == null) continue;

      const key = start.tier + '/' + start.number;
      const finishes = races.get(key) ?? [];
      finishes.push({ ...start, runner });
      races.set(key, finishes);
    }
  }

  return Array.from(races)
    .flatMap(([key, finishes]) => {
      // Runner histories can be truncated or contain a reused race number.
      const first = finishes[0];
      if (!first?.tier || new Set(finishes.map((row) => row.runner.veteran)).size !== 3) return [];

      const points = teamPoints(finishes.map((row) => row.rank));
      if (points == null) return [];

      finishes.sort((a, b) => a.rank - b.rank);
      return [{ key, tier: first.tier, number: first.number, finishes, points }];
    })
    .sort((a, b) => a.tier - b.tier || a.number - b.number);
}
