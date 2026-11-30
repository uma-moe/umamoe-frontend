import { describe, expect, it } from 'vitest';
import type { StaminaResult } from '../../../simulator-repository';
import { hpLedger, type HpLedger } from './hp-ledger';
import type { HpSkillTrigger } from './hp-triggers';

const race: StaminaResult = {
  model: 'fixture',
  course_id: 10504,
  seed: 1,
  survived: true,
  full_spurt: true,
  max_hp: 2397,
  remaining_hp: 2,
  hp_deficit: 0,
  minimum_hp: 2,
  consumed_hp: 2347,
  recovered_hp: 0,
  debuff_hp_loss: 48,
  wasted_recovery_hp: 0,
  effects_applied: 1,
  exhausted_at: null,
  finish_time_seconds: 96.1,
  last_spurt_start_distance_m: 1334,
  last_spurt_decision: 1,
  spurt_calculation_times: [60],
  spurt_calculation_distances: [1334],
  check_hp: [1363],
  full_spurt_need_hp: [1216],
  spurt_calculation_results: [1]
};

function skill(fields: Partial<HpSkillTrigger> & { skillId: number }): HpSkillTrigger {
  return {
    name: 'Skill ' + fields.skillId,
    level: 1,
    kind: 'velocity',
    tags: ['velocity'],
    fired: true,
    distances: [500],
    times: [20],
    ...fields
  };
}

const addsUp = (ledger: HpLedger) =>
  ledger.maxHp + ledger.running + ledger.skillsTotal + ledger.recovery - ledger.debuffs;

describe('hpLedger', () => {
  it('gives each skill that changed her HP a line and leaves the rest to running', () => {
    const owned = [
      skill({ skillId: 1, hpImpact: -11.2 }),
      skill({ skillId: 2, hpImpact: -54.4 }),
      skill({ skillId: 3, hpImpact: 0.2 }),
      skill({ skillId: 4, hpImpact: -6, fired: false, distances: [] }),
      skill({ skillId: 5 })
    ];

    const ledger = hpLedger(race, owned);

    expect(ledger.skills.map((line) => [line.skillId, line.hp])).toEqual([
      [2, -54],
      [1, -11]
    ]);
    expect(ledger.skillsTotal).toBe(-65);
    expect(ledger.debuffs).toBe(48);
    expect(ledger.running).toBe(-2282);
    expect(addsUp(ledger)).toBe(ledger.finish);
  });

  it('takes a skill’s own HP cost out of the race’s debuffs, so it is counted once', () => {
    const selfCost = skill({ skillId: 7, kind: 'debuff', hpImpact: -49, hpDelta: -47.94 });

    const ledger = hpLedger(race, [selfCost]);

    expect(ledger.skillsTotal).toBe(-49);
    expect(ledger.debuffs).toBe(0);
    expect(addsUp(ledger)).toBe(2);
  });

  it('keeps the recovery her listed skills did not give', () => {
    const recovering = { ...race, recovered_hp: 300, remaining_hp: 302 };
    const ownRecovery = skill({ skillId: 8, kind: 'recovery', hpImpact: 131, hpDelta: 131.8 });

    const ledger = hpLedger(recovering, [ownRecovery]);

    expect(ledger.recovery).toBe(168);
    expect(ledger.skillsTotal).toBe(131);
    expect(addsUp(ledger)).toBe(302);
  });

  it('counts a recovery once even when the skill’s effects are unknown', () => {
    const recovering = { ...race, recovered_hp: 300, remaining_hp: 302 };
    const unknownRecovery = skill({ skillId: 9, kind: 'other', hpImpact: 131 });

    const ledger = hpLedger(recovering, [unknownRecovery]);

    expect(ledger.recovery).toBe(169);
    expect(ledger.running).toBe(-2347);
    expect(addsUp(ledger)).toBe(302);
  });

  it('ends on how far short she was when she ran out', () => {
    const exhausted = {
      ...race,
      remaining_hp: 0,
      hp_deficit: 120,
      exhausted_at: { time_seconds: 90, distance_m: 1900 }
    };

    const ledger = hpLedger(exhausted, []);

    expect(ledger.exhausted).toBe(true);
    expect(ledger.finish).toBe(-120);
    expect(ledger.skills).toEqual([]);
    expect(addsUp(ledger)).toBe(-120);
  });
});
