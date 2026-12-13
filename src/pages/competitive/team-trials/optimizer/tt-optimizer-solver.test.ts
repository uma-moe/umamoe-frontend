import { describe, expect, it } from 'vitest';
import { assignSlot, createEmptyLineup, toggleSlotLock } from './tt-lineup-inference';
import { createEmptyMetricsMatrix, type TtCandidateCategoryMetrics } from './tt-optimizer-client';
import { computeSlotSwapAdvice, solveOptimalLineup } from './tt-optimizer-solver';
import {
  candidateFromRawRecord,
  TT_CATEGORIES,
  type TtCategory,
  type TtVeteranCandidate
} from './tt-veterans';

function makeCandidate(id: number, cardId: number, name: string): TtVeteranCandidate {
  return candidateFromRawRecord(
    {
      trained_chara_id: id,
      card_id: cardId,
      name,
      speed: 1200 + (id % 50),
      stamina: 850,
      power: 1050,
      guts: 650,
      wiz: 950,
      running_style: 2,
      proper_distance_short: 7,
      proper_distance_mile: 7,
      proper_distance_middle: 7,
      proper_distance_long: 7,
      proper_ground_turf: 7,
      proper_ground_dirt: 7
    },
    'companion'
  )!;
}

function makeMetrics(index: number, meanScore: number): TtCandidateCategoryMetrics {
  return {
    candidate_index: index,
    mean_score: meanScore,
    p25_score: meanScore - 1500,
    p75_score: meanScore + 1500,
    stdev_score: 2000,
    win_rate: 0.25,
    top3_rate: 0.65,
    full_spurt_rate: 0.9,
    stamina_collapse_rate: 0.02,
    expected_skill_procs: 4.5,
    score_breakdown: {
      placing: meanScore * 0.4,
      margin: meanScore * 0.05,
      white_skills: meanScore * 0.2,
      gold_skills: meanScore * 0.15,
      unique_skills: meanScore * 0.1,
      strong_start: meanScore * 0.05,
      bonuses: meanScore * 0.05
    }
  };
}

describe('tt-optimizer-solver', () => {
  it('solves exact Min-Cost Max-Flow respecting global charaId uniqueness, locked slots, and Slot 1 Ace ordering', () => {
    const c1OutfitA = makeCandidate(1, 100101, 'Special Week A');
    const c1OutfitB = makeCandidate(2, 100102, 'Special Week B');
    const c2 = makeCandidate(3, 100201, 'Silence Suzuka');
    const c3 = makeCandidate(4, 100301, 'Tokai Teio');
    const c4 = makeCandidate(5, 100401, 'Maruzensky');
    const c5 = makeCandidate(6, 100501, 'Oguri Cap');

    const metrics = createEmptyMetricsMatrix();
    metrics.sprint.set(c1OutfitA.buildSignature, makeMetrics(0, 32000));
    metrics.sprint.set(c1OutfitB.buildSignature, makeMetrics(1, 35000));
    metrics.sprint.set(c2.buildSignature, makeMetrics(2, 34000));
    metrics.sprint.set(c3.buildSignature, makeMetrics(3, 31000));
    metrics.sprint.set(c4.buildSignature, makeMetrics(4, 29000));
    metrics.sprint.set(c5.buildSignature, makeMetrics(5, 28000));

    metrics.mile.set(c1OutfitB.buildSignature, makeMetrics(1, 39000));
    metrics.mile.set(c2.buildSignature, makeMetrics(2, 31000));
    metrics.mile.set(c3.buildSignature, makeMetrics(3, 33000));
    metrics.mile.set(c4.buildSignature, makeMetrics(4, 30000));
    metrics.mile.set(c5.buildSignature, makeMetrics(5, 27000));

    let baseLineup = createEmptyLineup('replay');
    baseLineup = assignSlot(baseLineup, 'sprint', 0, c5);
    baseLineup = toggleSlotLock(baseLineup, 'sprint', 0);

    const eligibleByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
      sprint: [c1OutfitA, c1OutfitB, c2, c3, c4, c5],
      mile: [c1OutfitB, c2, c3, c4, c5],
      medium: [],
      long: [],
      dirt: []
    };

    const result = solveOptimalLineup({ eligibleByCategory, metrics, baseLineup });

    expect(result.lineup.slots.sprint[0].candidate?.charaId).toBe(c5.charaId);
    expect(result.lineup.slots.sprint[0].locked).toBe(true);

    const assignedCharas = new Set<number>();
    for (const cat of TT_CATEGORIES) {
      for (const slot of result.lineup.slots[cat]) {
        if (slot.candidate) {
          expect(assignedCharas.has(slot.candidate.charaId)).toBe(false);
          assignedCharas.add(slot.candidate.charaId);
        }
      }
    }

    expect(result.lineup.slots.mile[0].candidate?.charaId).toBe(c1OutfitB.charaId);
    expect(result.summary.totalScore).toBe(28000 + 34000 + 39000 + 33000 + 30000);
  });

  it('partitions free upgrades with +50 highlight and computes true pinned cross-slot net delta', () => {
    const curSprint0 = makeCandidate(10, 101001, 'Cur Sprint Ace');
    const curSprint1 = makeCandidate(11, 101101, 'Cur Sprint 2');
    const curSprint2 = makeCandidate(12, 101201, 'Cur Sprint 3');
    const curMile0 = makeCandidate(13, 101301, 'Cur Mile Ace');
    const curMile1 = makeCandidate(14, 101401, 'Cur Mile 2');
    const curMile2 = makeCandidate(15, 101501, 'Cur Mile 3');
    const freeSprintUpgrade = makeCandidate(16, 101601, 'Free Sprint Upgrade');
    const freeSmallUpgrade = makeCandidate(17, 101701, 'Small Upgrade');
    const freeMileReplacement = makeCandidate(18, 101801, 'Free Mile Sub');

    const metrics = createEmptyMetricsMatrix();
    metrics.sprint.set(curSprint0.buildSignature, makeMetrics(0, 30000));
    metrics.sprint.set(curSprint1.buildSignature, makeMetrics(1, 29000));
    metrics.sprint.set(curSprint2.buildSignature, makeMetrics(2, 28000));
    metrics.sprint.set(freeSprintUpgrade.buildSignature, makeMetrics(3, 30600));
    metrics.sprint.set(freeSmallUpgrade.buildSignature, makeMetrics(4, 30020));
    metrics.sprint.set(curMile0.buildSignature, makeMetrics(5, 34000));
    metrics.sprint.set(freeMileReplacement.buildSignature, makeMetrics(8, 25000));

    metrics.mile.set(curMile0.buildSignature, makeMetrics(5, 31000));
    metrics.mile.set(curMile1.buildSignature, makeMetrics(6, 30000));
    metrics.mile.set(curMile2.buildSignature, makeMetrics(7, 29000));
    metrics.mile.set(freeMileReplacement.buildSignature, makeMetrics(8, 30500));
    metrics.mile.set(freeSprintUpgrade.buildSignature, makeMetrics(3, 27000));
    metrics.mile.set(freeSmallUpgrade.buildSignature, makeMetrics(4, 26000));

    let lineup = createEmptyLineup('replay');
    lineup = assignSlot(lineup, 'sprint', 0, curSprint0);
    lineup = assignSlot(lineup, 'sprint', 1, curSprint1);
    lineup = assignSlot(lineup, 'sprint', 2, curSprint2);
    lineup = assignSlot(lineup, 'mile', 0, curMile0);
    lineup = assignSlot(lineup, 'mile', 1, curMile1);
    lineup = assignSlot(lineup, 'mile', 2, curMile2);

    const eligibleByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
      sprint: [
        curSprint0,
        curSprint1,
        curSprint2,
        freeSprintUpgrade,
        freeSmallUpgrade,
        curMile0,
        freeMileReplacement
      ],
      mile: [
        curMile0,
        curMile1,
        curMile2,
        freeMileReplacement,
        freeSprintUpgrade,
        freeSmallUpgrade
      ],
      medium: [],
      long: [],
      dirt: []
    };

    const advice = computeSlotSwapAdvice({ lineup, eligibleByCategory, metrics });
    const sprintAceAdvice = advice.sprint[0];

    expect(sprintAceAdvice.hasUpgradeHighlight).toBe(true);
    expect(sprintAceAdvice.bestFreeDelta).toBe(600);
    expect(sprintAceAdvice.freeUpgrades.map((u) => u.candidate.charaId)).toEqual([
      freeSprintUpgrade.charaId,
      freeSmallUpgrade.charaId,
      freeMileReplacement.charaId
    ]);

    expect(advice.sprint[1].hasUpgradeHighlight).toBe(true);

    const crossMile = sprintAceAdvice.crossSlotSwaps.find(
      (s) => s.candidate.charaId === curMile0.charaId
    )!;
    expect(crossMile).toBeDefined();
    expect(crossMile.fromCategory).toBe('mile');
    expect(crossMile.fromSlotIndex).toBe(0);
    expect(crossMile.blockedByLock).toBe(false);
    expect(crossMile.slotDelta).toBe(4000);
    expect(crossMile.replacementCandidate?.charaId).toBe(freeMileReplacement.charaId);
    expect(crossMile.resultingLineup).not.toBeNull();
    expect(crossMile.netDelta).toBe(
      34000 +
        30600 +
        30020 +
        30500 +
        30000 +
        29000 -
        (30000 + 29000 + 28000 + 31000 + 30000 + 29000)
    );
  });

  it('prefers unique running styles per category when preferUniqueStyles is enabled', () => {
    const makeStyled = (id: number, cardId: number, name: string, style: number) =>
      candidateFromRawRecord(
        {
          trained_chara_id: id,
          card_id: cardId,
          name,
          speed: 1200,
          stamina: 850,
          power: 1050,
          guts: 650,
          wiz: 950,
          running_style: style,
          proper_distance_short: 7,
          proper_ground_turf: 7
        },
        'companion'
      )!;

    const pace1 = makeStyled(101, 102001, 'Pace One', 2);
    const pace2 = makeStyled(102, 102101, 'Pace Two', 2);
    const pace3 = makeStyled(103, 102201, 'Pace Three', 2);
    const front1 = makeStyled(104, 102301, 'Front One', 1);
    const late1 = makeStyled(105, 102401, 'Late One', 3);

    const metrics = createEmptyMetricsMatrix();
    metrics.sprint.set(pace1.buildSignature, makeMetrics(0, 32000));
    metrics.sprint.set(pace2.buildSignature, makeMetrics(1, 31500));
    metrics.sprint.set(pace3.buildSignature, makeMetrics(2, 31200));
    metrics.sprint.set(front1.buildSignature, makeMetrics(3, 30800));
    metrics.sprint.set(late1.buildSignature, makeMetrics(4, 30600));

    const eligibleByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
      sprint: [pace1, pace2, pace3, front1, late1],
      mile: [],
      medium: [],
      long: [],
      dirt: []
    };

    const baseLineup = createEmptyLineup('replay');
    const rawResult = solveOptimalLineup({ eligibleByCategory, metrics, baseLineup });
    const rawStyles = rawResult.lineup.slots.sprint.map((s) => s.candidate?.runningStyle);
    expect(rawStyles).toEqual([2, 2, 2]);

    const uniqueResult = solveOptimalLineup({
      eligibleByCategory,
      metrics,
      baseLineup,
      preferUniqueStyles: true
    });
    const uniqueStyles = new Set(
      uniqueResult.lineup.slots.sprint.map((s) => s.candidate?.runningStyle)
    );
    expect(uniqueStyles).toEqual(new Set([1, 2, 3]));
  });
});
