import type { CareerStep } from '../turns';
import { observedRolls, type TrainingRoll } from '../rolls';
import { statNames } from '../../logs/compare';
import { colors, goddess, type Color, type InsightTree, type Shard, type Offer } from './snapshot';

export const attributes = [...statNames, 'SP'];

export function shardName(shard: Shard) {
  const stat = shard.stat === null ? '' : attributes[shard.stat];
  return [shard.color, stat].filter(Boolean).join(' ');
}

export function contenders(slots: InsightTree['slots']) {
  if (!slots || slots.length !== 8 || slots.some((shard) => !shard)) return null;

  const left = slots[0]?.color;
  const right = slots[4]?.color;
  if (!left || !right) return null;
  if (left === right) return { options: [left], reason: 'Same color' };

  const a = slots.filter((s) => s?.color === left).length;
  const b = slots.filter((s) => s?.color === right).length;
  if (a === b) return { options: [left, right], reason: '50/50' };

  return { options: [a > b ? left : right], reason: Math.max(a, b) + ' to ' + Math.min(a, b) };
}

function raisedLevel(before: InsightTree, after: InsightTree) {
  const raised = colors.filter((color) => {
    const a = before.levels[color];
    const b = after.levels[color];
    return a != null && b != null && b === a + 1;
  });

  return raised.length === 1 ? raised[0] : null;
}

function addedShards(tree: InsightTree, next?: InsightTree | null) {
  const slots = tree.slots;
  const after = next?.slots;
  if (!slots || !after || tree.active) return [];

  const size = slots.filter(Boolean).length;
  if (
    slots
      .slice(0, size)
      .some((s, i) => !s || s.color !== after[i]?.color || s.stat !== after[i]?.stat)
  )
    return [];

  const additions = after.slice(size).filter((shard) => shard !== null);
  if (additions.length > 3 || after.slice(size, size + additions.length).includes(null)) return [];

  return additions;
}

export function insightTurn(step: CareerStep) {
  const tree = step.row.scenario?.tree;
  if (!tree) return null;

  const next = step.next?.scenario?.tree;
  const filled = tree.slots?.filter(Boolean).length ?? null;
  const available = step.row.turn >= 3 && !tree.active && filled !== 8;
  const offers = available ? tree.offers : new Map<number, Offer>();
  const chosen = step.chosen ? offers.get(step.chosen.facility) : undefined;
  const additions = addedShards(tree, next);

  return { step, tree, filled, offers, chosen, additions };
}
type InsightTurn = NonNullable<ReturnType<typeof insightTurn>>;

export function scenarioNotes(step: CareerStep) {
  const scenario = step.row.scenario;
  const notes: string[] = [];
  if (!scenario) return notes;

  for (const [name, value] of Object.entries(scenario.values)) notes.push(name + ' ' + value);

  if (step.chosen) {
    const detail = scenario.facilities.get(step.chosen.facility);
    if (detail) notes.push(detail);
  }

  const turn = insightTurn(step);
  if (!turn) return notes;

  if (turn.tree.active) notes.push(goddess[turn.tree.active] + ' Wisdom');
  const singleGain = turn.additions.length === 1 ? turn.additions[0] : null;
  const matchesChoice =
    singleGain &&
    turn.chosen &&
    !turn.chosen.doubled &&
    turn.chosen.color === singleGain.color &&
    turn.chosen.stat === singleGain.stat;
  if (turn.chosen && !matchesChoice)
    notes.push(
      shardName(turn.chosen) +
        (turn.chosen.doubled && turn.filled !== 7 ? ' ×2' : '') +
        (step.row.inferred ? ' estimated' : ' selected')
    );
  if (turn.additions.length) notes.push('Gained ' + turn.additions.map(shardName).join(', '));
  if (step.row.conditions.includes(102)) notes.push('Pure Passion');

  return notes;
}

function wisdomHistory(turns: InsightTurn[]) {
  const events = [];
  let lastFull: InsightTurn | undefined;
  let previous: InsightTurn | undefined;
  for (const turn of turns) {
    const { step, tree, filled } = turn;
    const contiguous = previous?.step.next?.turn === step.row.turn;
    if (!contiguous || filled !== 8) lastFull = undefined;
    if (filled === 8 && !lastFull) lastFull = turn;

    // A level increase can recover a missing activation, but only across adjacent turns.
    const level = previous && contiguous ? raisedLevel(previous.tree, tree) : null;
    const recovered = level && previous && !previous.tree.active && !tree.active;
    const priorFull = contiguous && previous?.filled === 8 ? previous : undefined;
    const full = lastFull ?? priorFull;
    if (tree.active || recovered) {
      const outcome = tree.active ?? level;
      const board = full?.tree.slots ?? null;
      const roll = contenders(board);
      const known = outcome && roll?.options.includes(outcome);
      const opponent =
        known && roll?.options.length === 2
          ? roll.options.find((color) => color !== outcome)
          : undefined;
      events.push({
        step,
        opponent,
        outcome,
        board,
        roll: known ? roll : null,
        ready: full?.step.row.turn ?? null,
        confirmed: Boolean(tree.active)
      });
      lastFull = undefined;
    }
    previous = turn;
  }
  return events;
}

// Rows are training facilities, columns are R/B/Y, then the five stats and SP.
// Counts from mee1080/umasim, data/grand_masters_memo.md, shard survey.
const sampleSize = 324;
const samples = [
  [112, 98, 114, 89, 18, 84, 16, 25, 92],
  [116, 104, 104, 33, 80, 25, 87, 25, 74],
  [100, 115, 109, 22, 72, 93, 29, 18, 90],
  [104, 115, 105, 62, 26, 60, 70, 28, 78],
  [108, 108, 108, 91, 16, 29, 10, 77, 101]
];

function witDoubles(turns: InsightTurn[]) {
  const rolls = turns.flatMap((turn) => {
    const offer = turn.offers.get(4);
    if (!offer?.quantityKnown || turn.filled === null || turn.filled >= 7) return [];

    const wit = turn.step.row.offeredFacilities.find((f) => f.facility === 4);
    if (!wit?.isRainbow) return [];

    return [{ turn: turn.step.row.turn, doubled: offer.doubled }];
  });
  const wins = rolls.filter((r) => r.doubled).length;

  // The same survey found 32 doubles on 68 Wit friendship offers.
  const chance = 32 / 68;
  return {
    rolls,
    chance,
    wins,
    ...observedRolls(
      rolls.map(() => chance),
      wins
    )
  };
}

function measureOffers(turns: InsightTurn[], target: Color | number) {
  const column = typeof target === 'number' ? target + 3 : colors.indexOf(target);
  const matches = (s: Shard) => s.color === target || s.stat === target;
  const chances: number[] = [];
  const trials: TrainingRoll[] = [];
  const hits: {
    inferred: boolean;
    turn: number;
    facility: number;
    chosen: boolean;
    doubled: boolean;
  }[] = [];
  let collected = 0;

  for (const turn of turns) {
    collected += turn.additions.filter(matches).length;
    for (const [facility, offer] of turn.offers) {
      const rate = samples[facility]?.[column];
      if (rate == null || (typeof target === 'number' && offer.stat === null)) continue;

      const hit = matches(offer);
      const chance = rate / sampleSize;
      chances.push(chance);

      if (typeof target !== 'number') trials.push({ turn: turn.step.row.turn, chance, hit });
      if (hit)
        hits.push({
          turn: turn.step.row.turn,
          facility,
          chosen: turn.chosen === offer,
          inferred: turn.step.row.inferred,
          doubled: offer.doubled && turn.filled !== 7
        });
    }
  }

  return {
    name: typeof target === 'number' ? attributes[target] : goddess[target],
    total: chances.length,
    trials,
    hits,
    collected,
    picked: hits.filter((hit) => hit.chosen && !hit.inferred).length,
    inferred: hits.filter((hit) => hit.chosen && hit.inferred).length,
    doubles: hits.filter((hit) => hit.doubled).length,
    ...observedRolls(chances, hits.length)
  };
}

export function grandmasters(steps: CareerStep[]) {
  const turns = steps.flatMap((step) => insightTurn(step) ?? []);
  const history = wisdomHistory(turns);
  const resolved = history.filter((e) => e.outcome && e.roll?.options.includes(e.outcome));
  const summary = colors.map((color) => {
    const ties = resolved.filter(
      (e) => e.roll?.options.length === 2 && e.roll.options.includes(color)
    );
    const trials = ties.map((e) => ({
      turn: e.step.row.turn,
      chance: 0.5,
      hit: e.outcome === color
    }));
    const wins = trials.filter((t) => t.hit).length;
    const caused = resolved.filter(
      (e) => e.roll?.options.length === 1 && e.outcome === color
    ).length;
    const level = turns.findLast((t) => t.tree.levels[color] != null)?.tree.levels[color];
    const uses = history.filter((e) => e.outcome === color).length;
    return {
      color,
      level,
      uses,
      caused,
      wins,
      ties: ties.length,
      trials,
      roll: observedRolls(
        trials.map((t) => t.chance),
        wins
      )
    };
  });
  const offers = [...colors, ...attributes.map((_, i) => i)].map((target) =>
    measureOffers(turns, target)
  );
  const passion = turns.filter((t) => t.step.row.conditions.includes(102));
  const groupTraining = turns.filter((t) =>
    t.step.chosen?.partners.some((p) => p.cardId === 30137)
  );
  const passionTraining = groupTraining.filter((t) => t.step.row.conditions.includes(102));

  return {
    turns,
    history,
    wit: witDoubles(turns),
    summary,
    offers,
    passion,
    groupTraining,
    passionTraining,
    additions: turns.reduce((sum, t) => sum + t.additions.length, 0),
    unresolved: history.length - resolved.length
  };
}
