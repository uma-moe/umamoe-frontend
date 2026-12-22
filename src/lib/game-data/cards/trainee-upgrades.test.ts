import { describe, expect, it } from 'vitest';
import { readTraineeLevel, readTraineeUpgrades } from './trainee-upgrades';

describe('trainee upgrades', () => {
  it.each([undefined, null, '3', 0, 3.2, 6, NaN])('rejects invalid level %s', (value) => {
    expect(readTraineeLevel(value)).toBeUndefined();
  });

  it('keeps only the upgrade fields sent to the roster', () => {
    const upgrades = readTraineeUpgrades({
      rarity: 3,
      unused: 'extra',
      hint_levels: [{ skill_id: 23, level: 0, unused: 'extra' }]
    });

    expect(upgrades).toStrictEqual({ rarity: 3, hint_levels: [{ skill_id: 23, level: 0 }] });
  });

  it('accepts 32 hints and omits oversized lists', () => {
    const hints = Array.from({ length: 32 }, (_, index) => ({ skill_id: index + 1, level: 1 }));
    const oversized = [...hints, { skill_id: 33, level: 2 }];

    expect(readTraineeUpgrades({ hint_levels: hints })).toStrictEqual({ hint_levels: hints });
    expect(readTraineeUpgrades({ hint_levels: oversized })).toStrictEqual({});
  });

  it.each([
    null,
    {},
    { skill_id: 0, level: 1 },
    { skill_id: 5.2, level: 1 },
    { skill_id: 42, level: 2 },
    { skill_id: 23, level: -1 },
    { skill_id: 23, level: 1.5 },
    { skill_id: 23, level: 6 }
  ])('omits the whole hint list for an invalid or repeated entry %j', (entry) => {
    const hints = [{ skill_id: 42, level: 1 }, entry];

    expect(readTraineeUpgrades({ hint_levels: hints })).toStrictEqual({});
  });
});
