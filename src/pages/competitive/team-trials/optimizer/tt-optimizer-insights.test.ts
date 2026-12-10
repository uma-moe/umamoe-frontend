import { describe, expect, it } from 'vitest';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { assignSlot, createEmptyLineup } from './tt-lineup-inference';
import { createEmptyMetricsMatrix, type TtCandidateCategoryMetrics } from './tt-optimizer-client';
import {
  auditCategoryLineup,
  buildActualPerformanceIndex,
  formatSkillSummaryCompact,
  summarizeCandidateSkills
} from './tt-optimizer-insights';
import { candidateFromRawRecord, type TtVeteranCandidate } from './tt-veterans';

function makeCandidate(
  id: number,
  cardId: number,
  name: string,
  runningStyle: number,
  styleApts: [number, number, number, number] = [7, 7, 7, 5],
  skillIds: number[] = [100101, 200101, 200202, 200301]
): TtVeteranCandidate {
  return candidateFromRawRecord(
    {
      trained_chara_id: id,
      card_id: cardId,
      name,
      rank_score: 12000 + id * 50,
      speed: 1200,
      stamina: 800,
      power: 1000,
      guts: 600,
      wiz: 900,
      running_style: runningStyle,
      proper_distance_short: 7,
      proper_distance_mile: 7,
      proper_distance_middle: 7,
      proper_distance_long: 7,
      proper_ground_turf: 7,
      proper_ground_dirt: 7,
      proper_running_style_nige: styleApts[0],
      proper_running_style_senko: styleApts[1],
      proper_running_style_sashi: styleApts[2],
      proper_running_style_oikomi: styleApts[3],
      skill_array: skillIds.map((skill_id) => ({ skill_id, level: 1 }))
    },
    'companion'
  )!;
}

function makeMetrics(index: number, meanScore: number): TtCandidateCategoryMetrics {
  return {
    candidate_index: index,
    mean_score: meanScore,
    p25_score: meanScore - 800,
    p75_score: meanScore + 800,
    stdev_score: 900,
    win_rate: 0.3,
    top3_rate: 0.7,
    full_spurt_rate: 0.9,
    stamina_collapse_rate: 0.01,
    expected_skill_procs: 7,
    score_breakdown: {
      placing: 8000,
      margin: 1000,
      white_skills: 2000,
      gold_skills: 3000,
      unique_skills: 1500,
      strong_start: 800,
      bonuses: 1200
    }
  };
}

describe('tt-optimizer-insights', () => {
  it('summarizes gold, unique, white, and recovery skills from catalog metadata', () => {
    const catalog = new Map<number, SkillData>([
      [
        100101,
        { skill_id: 100101, name: 'Unique', rarity: 3, icon: 'utx_ico_skill_20013', unique: true }
      ],
      [200101, { skill_id: 200101, name: 'Gold Speed', rarity: 2, icon: 'utx_ico_skill_20012' }],
      [
        200202,
        {
          skill_id: 200202,
          name: 'Swinging Maestro',
          rarity: 2,
          icon: 'utx_ico_skill_20022',
          effect: 'Recover endurance'
        }
      ],
      [200301, { skill_id: 200301, name: 'Corner Adept', rarity: 1, icon: 'utx_ico_skill_20011' }]
    ]);
    const c = makeCandidate(1, 100101, 'Special Week', 2);
    const summary = summarizeCandidateSkills(c, catalog);
    expect(summary).toEqual({
      total: 4,
      gold: 2,
      unique: 1,
      white: 1,
      recovery: 1,
      passive: 0
    });
    expect(formatSkillSummaryCompact(summary)).toBe('2G · 1U · 1W · 1 Rec');
  });

  it('detects style collisions, suggests an A-grade style fix, Ace promotion, and ranked bench', () => {
    const s1 = makeCandidate(1, 100101, 'Ace Pace', 2, [5, 7, 5, 4]);
    const s2 = makeCandidate(2, 100201, 'Slot2 Pace', 2, [7, 7, 6, 4]);
    const s3 = makeCandidate(3, 100301, 'Slot3 Pace', 2, [4, 7, 8, 4]);
    const benchLate = makeCandidate(4, 100401, 'Bench Late', 3, [5, 6, 7, 5]);
    const benchPace = makeCandidate(5, 100501, 'Bench Pace', 2, [5, 7, 5, 4]);

    let lineup = createEmptyLineup('replay');
    lineup = assignSlot(lineup, 'sprint', 0, s1);
    lineup = assignSlot(lineup, 'sprint', 1, s2);
    lineup = assignSlot(lineup, 'sprint', 2, s3);

    const metrics = createEmptyMetricsMatrix();
    metrics.sprint.set(s1.buildSignature, makeMetrics(0, 29000));
    metrics.sprint.set(s2.buildSignature, makeMetrics(1, 31500));
    metrics.sprint.set(s3.buildSignature, makeMetrics(2, 28500));
    metrics.sprint.set(benchLate.buildSignature, makeMetrics(3, 30500));
    metrics.sprint.set(benchPace.buildSignature, makeMetrics(4, 29800));

    const actualIndex = buildActualPerformanceIndex([]);
    const audit = auditCategoryLineup({
      category: 'sprint',
      lineup,
      metrics,
      actualIndex,
      eligibleCandidates: [s1, s2, s3, benchLate, benchPace]
    });

    expect(audit.hasStyleCollision).toBe(true);
    expect(audit.collisionStyles).toEqual([2]);
    expect(audit.uniqueStyleCount).toBe(1);
    expect(audit.styleFixSuggestion).toMatchObject({
      slotIndex: 2,
      fromStyle: 2,
      toStyle: 3,
      aptitudeGrade: 'S'
    });
    expect(audit.aceSuggestion).toMatchObject({
      slotIndex: 1,
      candidateName: 'Slot2 Pace',
      scoreDiff: 2500,
      bonusGain: 250,
      basis: 'sim'
    });
    expect(audit.benchCandidates).toHaveLength(2);
    expect(audit.benchCandidates[0]!.candidate.name).toBe('Bench Late');
    expect(audit.benchCandidates[0]!.resolvesCollision).toBe(true);
    expect(audit.benchCandidates[0]!.weakestSlotDelta).toBe(2000);
    expect(audit.benchCandidates[1]!.resolvesCollision).toBe(false);
  });
});
