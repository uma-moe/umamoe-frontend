import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { beforeAll, describe, expect, it } from 'vitest';
import type { ProfileVeteran } from '@/pages/profile/profile-repository';
import { scanForDeletion, type ScanEntry } from './deletion-scan';
import { rosterVerdicts, type VeteranVerdict } from './roster-verdict';

setupResourceFixtures();

const SPEED = 10; // blue, activates 90% at 3★: one copy is enough
const MILE = 320; // pink, activates 5%: three copies are worth holding
const DIRT = 120; // pink, on one veteran only

function veteran(cardId: number, sparks: number[]): ProfileVeteran {
  return {
    id: `${cardId}-${sparks.join('_')}`,
    member_id: cardId,
    card_id: cardId,
    distance_type: null,
    running_style: null,
    speed: null,
    stamina: null,
    power: null,
    guts: null,
    wiz: null,
    rank_score: null,
    creation_time: '2024-01-01 00:00:00',
    factor_info_array: sparks.map((base) => ({ factor_id: base * 10 + 3, level: 0 }))
  };
}

/**
 * Two models judge the same pool: the roster pill and the deletion scan. They must not
 * contradict each other. The scan additionally applies removals in order, so it can call a
 * veteran risky further down the list than it looks on its own — that is the plan, not a
 * disagreement about what the veteran is worth.
 */
describe('roster verdicts and the deletion scan agree', () => {
  let veterans: ProfileVeteran[];
  let verdicts: Map<ProfileVeteran, VeteranVerdict>;
  let entries: Map<ProfileVeteran, ScanEntry>;

  // Built inside a hook, not at describe scope: the factor fixtures that give a spark its
  // type are not attached yet when the suite is collected.
  beforeAll(() => {
    veterans = [
      veteran(1, []), // nothing at 3★
      veteran(2, [DIRT]), // the only copy of a pink
      veteran(3, [MILE]),
      veteran(4, [MILE]), // two pinks where three are worth holding: neither is spare
      veteran(5, [SPEED]),
      veteran(6, [SPEED]) // one blue between them is enough: either can go
    ];
    verdicts = rosterVerdicts(veterans);
    entries = new Map(scanForDeletion(veterans).entries.map((entry) => [entry.veteran, entry]));
  });

  const toneOf = (veteran: ProfileVeteran) => verdicts.get(veteran)!.tone;
  const tierOf = (veteran: ProfileVeteran) => entries.get(veteran)!.tier;
  const describeOne = (veteran: ProfileVeteran) =>
    `${veteran.id}: ${toneOf(veteran)} vs ${tierOf(veteran)}`;

  it('never offers to delete a veteran the roster says to keep', () => {
    const contradictions = veterans
      .filter((veteran) => {
        const keeps = ['keep', 'scarce', 'loop'].includes(toneOf(veteran));
        return keeps && ['free', 'safe'].includes(tierOf(veteran));
      })
      .map(describeOne);

    expect(contradictions).toEqual([]);
  });

  it('never calls the only copy of a spark expendable', () => {
    const onlyCopy = veterans.find((veteran) => toneOf(veteran) === 'scarce')!;
    expect(tierOf(onlyCopy)).toBe('protected');
  });

  it('never calls a spark the pool is short of expendable', () => {
    const needed = veterans.filter((veteran) => toneOf(veteran) === 'keep');
    expect(needed.length).toBeGreaterThan(0);
    for (const veteran of needed) expect(['risky', 'protected']).toContain(tierOf(veteran));
  });

  it('calls the same veteran free in both', () => {
    for (const veteran of veterans)
      expect(tierOf(veteran) === 'free').toBe(toneOf(veteran) === 'free-cut');
  });

  it('only calls a veteran safe when the roster calls it a cut', () => {
    const safe = veterans.filter((veteran) => tierOf(veteran) === 'safe');
    expect(safe.length).toBeGreaterThan(0);
    for (const veteran of safe) expect(toneOf(veteran)).toBe('cut');
  });
});
