import { describe, expect, it } from 'vitest';
import type { PaceScenario } from '../turn-pace';
import { summarizeLog } from './log-repository';
import { resolveLogScore } from './log-score-state';
import { orderedRuns } from './run-order';

const scenario: PaceScenario = {
  id: 5,
  runs: 1420,
  rating: {
    anchors: [10000, 12500, 15000, 17500, 19000, 19500, 19900]
  },
  turns: new Map()
};

describe('daily locked log scores', () => {
  it('prefers the locked current log score and preserves the immutable historical score', () => {
    const resolved = resolveLogScore({
      score: 18000,
      scenario,
      stored: {
        currentLogScore: 84,
        historicalLogScore: 91,
        historicalLogScoreRuns: 640,
        logScoreLockedAt: '2026-12-22T08:00:00Z'
      }
    });

    expect(resolved).toMatchObject({
      rank: 84,
      locked: true,
      preliminary: false,
      historicalRank: 91,
      historicalRuns: 640,
      lockedAt: '2026-12-22T08:00:00Z',
      runs: 1420,
      difference: 3000
    });
  });

  it('marks unlocked completed runs as preliminary using the latest daily cutoffs', () => {
    const resolved = resolveLogScore({
      score: 19000,
      scenario,
      stored: {
        currentLogScore: null,
        historicalLogScore: null,
        historicalLogScoreRuns: null,
        logScoreLockedAt: null
      }
    });

    expect(resolved).toMatchObject({
      rank: 90,
      locked: false,
      preliminary: true,
      historicalRank: null,
      lockedAt: null,
      runs: 1420
    });
  });

  it('keeps example runs non-preliminary even without stored lock columns', () => {
    const resolved = resolveLogScore({ score: 15000, scenario, example: true });

    expect(resolved).toMatchObject({
      rank: 50,
      locked: false,
      preliminary: false
    });
  });

  it('sorts by locked current_log_score when present', () => {
    const lockedHigh = summarizeLog(
      {
        reference: 'locked-high',
        scenario_id: 5,
        turn_count: 72,
        rank_score: 15000,
        current_log_score: 96,
        historical_log_score: 98,
        log_score_locked_at: '2026-12-22T08:00:00Z'
      },
      { kind: 'public' }
    );
    const prelimMid = summarizeLog(
      {
        reference: 'prelim-mid',
        scenario_id: 5,
        turn_count: 72,
        rank_score: 19000
      },
      { kind: 'public' }
    );
    const ordered = orderedRuns(
      [prelimMid, lockedHigh],
      { column: 'Log score', direction: 'descending' },
      {
        catalog: { characters: new Map(), skills: new Map(), supports: new Map() },
        scores: { scenario: () => ({ status: 'ready', scenario }) }
      }
    );

    expect(ordered).toEqual([lockedHigh, prelimMid]);
  });
});
