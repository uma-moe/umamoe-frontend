import {
  placementOdds,
  placementProfile,
  type RegionData,
  type PlacementProfile
} from '@/lib/game-data/support-cards/specialty';
import type { DeckCardSlot } from '../training-types';
import type { CareerStep } from './turns';
import { observedRolls, trialDistribution, type TrainingRoll } from './rolls';

export interface FriendshipBoard {
  ready: number;
  hits: number;
  taken: number;
  expected: number;
  high: boolean;
  tail: number;
  percentile: number;
  cards: { id: number; on: boolean; chance: number; facility: number | undefined }[];
}

interface Trial extends TrainingRoll {
  taken: boolean;
}

interface Draw {
  profile: PlacementProfile;
  bond: number | undefined;
  facility: number | undefined;
  chosen: boolean;
  odds: NonNullable<ReturnType<typeof placementOdds>>;
}

type PlacementKind = 'on' | 'off' | 'absent';
export type LuckMetric = 'friendship' | 'preferred' | 'stack' | PlacementKind;

export function statSupports(deck: DeckCardSlot[], region: RegionData | undefined) {
  if (!region) return [];

  return deck.flatMap((slot, index) => {
    const profile = placementProfile(slot, region);
    return profile ? [{ ...profile, position: index + 1 }] : [];
  });
}

export function defaultPreference(cards: PlacementProfile[]) {
  const counts = new Map<number, number>();
  for (const card of cards) counts.set(card.facility, (counts.get(card.facility) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

export type StatSupport = ReturnType<typeof statSupports>[number];

function drawCard(step: CareerStep, profile: StatSupport): Draw | null {
  const bond = step.row.bonds.get(profile.position) ?? step.row.bonds.get(profile.id);
  const odds = placementOdds(profile, bond);
  if (!odds) return null;

  const rooms = step.row.offeredFacilities.filter((f) =>
    f.partners.some((p) => p.slotIdx === profile.position - 1)
  );
  if (rooms.length > 1) return null;

  return { profile, bond, odds, facility: rooms[0]?.facility, chosen: rooms[0]?.isChosen ?? false };
}

function isOnStat(draw: Draw) {
  return draw.facility === draw.profile.facility;
}

function friendship(turn: number, ready: Draw[]): Trial {
  const none = ready.reduce((p, d) => p * (1 - d.odds.on), 1);
  return {
    turn,
    chance: 1 - none,
    hit: ready.some(isOnStat),
    taken: ready.some((d) => d.chosen && isOnStat(d))
  };
}

// Two rainbows on different facilities do not make a stack.
function stack(turn: number, ready: Draw[]): Trial | null {
  const groups = new Map<number, Draw[]>();
  for (const draw of ready) {
    const stat = draw.profile.facility;
    const group = groups.get(stat) ?? [];
    group.push(draw);
    groups.set(stat, group);
  }

  let noStack = 1;
  let hit = false;
  let taken = false;
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const { probabilities } = trialDistribution(group.map((d) => d.odds.on));
    noStack *= (probabilities[0] ?? 0) + (probabilities[1] ?? 0);

    const matching = group.filter(isOnStat);
    if (matching.length >= 2) {
      hit = true;
      if (matching.some((d) => d.chosen)) taken = true;
    }
  }

  if (noStack === 1) return null;
  return { turn, chance: 1 - noStack, hit, taken };
}

function summarize(metric: LuckMetric, trials: Trial[]) {
  const hits = trials.filter((t) => t.hit);
  return {
    metric,
    trials,
    hits,
    taken: hits.filter((t) => t.taken).length,
    ...observedRolls(
      trials.map((t) => t.chance),
      hits.length
    )
  };
}

export type LuckRow = ReturnType<typeof summarize>;

function completeBoard(step: CareerStep) {
  const facilities = step.row.offeredFacilities;
  return (
    facilities.length === 5 && facilities.every((f, i) => f.facility === i && f.partnersRecorded)
  );
}

export function placementLuck({
  steps,
  cards,
  preferred
}: {
  steps: CareerStep[];
  cards: StatSupport[];
  preferred: number;
}) {
  const trials: Record<LuckMetric, Trial[]> = {
    friendship: [],
    preferred: [],
    stack: [],
    on: [],
    off: [],
    absent: []
  };
  const boards = new Map<number, FriendshipBoard>();
  let incomplete = 0;
  let unknownBonds = 0;
  let measured = 0;
  let forced = 0;
  for (const step of steps) {
    if (!step.row.offeredFacilities.length) continue;
    if (!completeBoard(step)) {
      incomplete++;
      continue;
    }

    const draws = cards.flatMap((card) => drawCard(step, card) ?? []);
    if (!draws.length || draws.length !== cards.length) {
      incomplete++;
      continue;
    }

    measured++;
    const turn = step.row.turn;
    for (const draw of draws) {
      let outcome: PlacementKind = 'off';
      if (draw.facility == null) outcome = 'absent';
      else if (isOnStat(draw)) outcome = 'on';

      for (const metric of ['on', 'off', 'absent'] as const) {
        trials[metric].push({
          turn,
          chance: draw.odds[metric],
          hit: outcome === metric,
          taken: draw.chosen
        });
      }
    }

    if (step.row.scenario?.tree?.active === 'yellow') {
      forced++;
      continue;
    }

    // Missing bond is often correlated with a card being absent.
    if (draws.some((d) => d.bond == null)) {
      unknownBonds++;
      continue;
    }

    const ready = draws.filter((d) => d.bond != null && d.bond >= 80);
    if (!ready.length) continue;

    const chances = ready.map((d) => d.odds.on);
    const matches = ready.filter(isOnStat);
    const outcome = observedRolls(chances, matches.length);
    boards.set(turn, {
      ready: ready.length,
      hits: matches.length,
      taken: matches.filter((d) => d.chosen).length,
      expected: outcome.expected,
      high: outcome.high,
      tail: outcome.tail,
      percentile: Math.round(outcome.percentile * 100),
      cards: ready.map((draw) => ({
        id: draw.profile.id,
        on: isOnStat(draw),
        chance: draw.odds.on,
        facility: draw.facility
      }))
    });

    trials.friendship.push(friendship(turn, ready));
    const selected = ready.filter((d) => d.profile.facility === preferred);
    if (selected.length) trials.preferred.push(friendship(turn, selected));
    const double = stack(turn, ready);
    if (double) trials.stack.push(double);
  }

  const metrics: LuckMetric[] = ['friendship'];
  if (cards.length > 1) metrics.push('preferred');
  if (cards.length > 1) metrics.push('stack');
  metrics.push('on', 'off', 'absent');
  const rows = metrics.map((key) => summarize(key, trials[key]));
  return { boards, rows, measured, incomplete, unknownBonds, forced };
}
