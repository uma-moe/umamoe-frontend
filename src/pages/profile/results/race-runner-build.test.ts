import { expect, it } from 'vitest';
import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { matchRaceRunner, raceBuilds } from './race-runner-build';
import type { Entrant } from './race-fields';

const first: Entrant = { card: 100101, team: 1, gate: 4, rank: 6, own: true };
const second: Entrant = { ...first, team: 2, gate: 2, rank: 1, own: false };
const field = [first, second];
const runner: RaceRunner = {
  index: 0,
  cardId: first.card,
  name: 'Special Week',
  stats: { speed: 1100 },
  isPlayer: true,
  skillIds: [200001],
  aptitudes: {},
  raw: { frame_order: 4, team_id: 1 }
};

it('finds the right build when two teams used the same outfit', () => {
  const rival = { ...runner, name: 'Rival', raw: { frameOrder: 2, teamId: 2 } };

  const found = matchRaceRunner(first, field, [rival, runner]);

  expect(found).toBe(runner);
  expect(matchRaceRunner(second, field, [rival, runner])).toBe(rival);
});

it('does not pick an outfit by itself when the replay cannot identify its team or gate', () => {
  const missingIdentity = { ...runner, raw: {} };

  expect(matchRaceRunner(first, field, [missingIdentity])).toBeUndefined();
  expect(matchRaceRunner(first, [first], [missingIdentity, missingIdentity])).toBeUndefined();
});

it('rejects contradictions in any recorded identity field', () => {
  const wrongCard = { ...runner, cardId: 100102 };
  const wrongGate = { ...runner, raw: { team_id: 1, frame_order: 2 } };
  const wrongTeam = { ...runner, raw: { team_id: 2, frame_order: 4 } };

  expect(matchRaceRunner(first, field, [wrongCard, wrongGate, wrongTeam])).toBeUndefined();
});

it('accepts a unique team match without a gate and keeps a stat of zero', () => {
  const available = { ...runner, raw: { team_id: 1 }, stats: { stamina: 0 }, skillIds: [] };

  expect(matchRaceRunner(first, field, [available])).toBe(available);
});

it('rejects an empty build', () => {
  const missing = { ...runner, stats: {}, skillIds: [] };

  expect(matchRaceRunner(first, field, [missing])).toBeUndefined();
});

it('offers details only for a playable source belonging to the selected race', () => {
  const race = { entrants: field, number: 2, round: 1 };
  const input = { accountId: 'owner', characters: new Map(), race };
  const replay = { meeting: 4, round: 1, race: 2 };

  expect(raceBuilds(input)).toBeUndefined();
  expect(raceBuilds({ ...input, race: { ...race, replay } })).toBeUndefined();
  expect(
    raceBuilds({ ...input, race: { ...race, replay: { ...replay, canReconstruct: true } } })
  ).toBeTypeOf('function');
  expect(
    raceBuilds({ ...input, race: { ...race, replay: { ...replay, round: 2, replayId: 'wrong' } } })
  ).toBeUndefined();
});

it('accepts a renumbered team only after matching all three gates and cards', () => {
  const entrants = [
    first,
    { ...first, gate: 3, card: 100201 },
    { ...first, gate: 8, card: 100301 }
  ];
  const runners = entrants.map((member) => ({
    ...runner,
    cardId: member.card,
    raw: { frame_order: member.gate, team_id: 0 }
  }));

  expect(matchRaceRunner(first, entrants, runners)).toBe(runners[0]);
  expect(matchRaceRunner(first, entrants, runners.slice(0, 2))).toBeUndefined();
  const changed = runners.map((item, index) => (index === 1 ? { ...item, cardId: 106701 } : item));
  expect(matchRaceRunner(first, entrants, changed)).toBeUndefined();
});
