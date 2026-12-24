import { describe, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { listTrainerRuns, summarizeLog } from './log-repository';

describe('support card limit breaks in log rows', () => {
  const owner = { kind: 'owner', account: '12345' } as const;
  const run = { reference: 'first', scenario_id: 5, turn_count: 72 };

  it('uses the run’s recorded cards and preserves zero, missing and partial limit breaks', () => {
    const record = {
      ...run,
      deck: [30028, 30107, 30037, 30080],
      summary_metrics: {
        career_static: {
          chara_info: {
            support_card_array: [
              { support_card_id: 30037, limit_break_count: 2 },
              { support_card_id: 30028, limit_break_count: 1 }
            ]
          }
        },
        deck_limit_breaks: [
          { support_card_id: 30107, limit_break_count: 0 },
          { support_card_id: 30028, limit_break_count: 4 },
          { support_card_id: 30005, limit_break_count: 3 }
        ]
      }
    };

    const row = summarizeLog(record, owner);

    expect(row.deck).toEqual([
      { id: 30028, lb: 4 },
      { id: 30107, lb: 0 },
      { id: 30037, lb: 2 },
      { id: 30080, lb: null }
    ]);
  });

  it('does not replace the deck with cards from an unrelated capture', () => {
    const record = {
      ...run,
      deck: [30028],
      summary_metrics: {
        chara_info: { support_card_array: [{ support_card_id: 30107, limit_break_count: 4 }] }
      }
    };

    expect(summarizeLog(record, owner).deck).toEqual([{ id: 30028, lb: null }]);
  });

  it('leaves invalid or unavailable levels unmarked instead of displaying estimated MLB', () => {
    const record = {
      ...run,
      deck: [
        30028,
        { support_card_id: 30107, limit_break_count: 5 },
        { id: 30037, lb: 3.5 },
        { card_id: 30001.5, limit_break: 4 }
      ]
    };

    const row = summarizeLog(record, { kind: 'public' });

    expect(row.deck).toEqual([
      { id: 30028, lb: null },
      { id: 30107, lb: null },
      { id: 30037, lb: null }
    ]);
  });
});

describe('run sharing in the directory', () => {
  const record = {
    account_id: '12345',
    reference: 'first',
    scenario_id: 5,
    turn_count: 72,
    name: 'Sora',
    visibility: 'unlisted',
    run_mode: 'manual',
    has_turn_log: true,
    share_id: 'public-token',
    share_scope: 'summary_only',
    redact_trainer: true
  };

  it('uses You for unnamed owner records and keeps IDs out of public names', () => {
    const row = { ...record, name: record.account_id, redact_trainer: false };
    const owner = summarizeLog(row, { kind: 'owner', account: row.account_id });
    const visitor = summarizeLog(row, { kind: 'public' });

    expect(owner.name).toBe('You');
    expect(visitor.name).toBeNull();
    expect(visitor.trainerAccount).toBe(row.account_id);
  });

  it('only creates sharing controls from complete owner settings and the verified source', () => {
    const source = { kind: 'owner', account: '456' } as const;

    const owner = summarizeLog(record, source);
    const incomplete = summarizeLog({ ...record, share_scope: undefined }, source);
    const visitor = summarizeLog(record, { kind: 'public' });

    expect(owner.sharing).toMatchObject({
      account_id: '456',
      run_id: 'first',
      share_id: 'public-token',
      visibility: 'unlisted'
    });
    expect(incomplete.sharing).toBeUndefined();
    expect(visitor.sharing).toBeUndefined();
    expect(visitor.trainerAccount).toBeUndefined();
    expect(visitor.name).toBeNull();
  });

  it('does not show unrelated or redacted records on a trainer profile', async () => {
    const request = vi.spyOn(appHttp, 'request');
    const signal = new AbortController().signal;

    try {
      request.mockResolvedValueOnce([{ ...record, redact_trainer: false }]);
      await expect(listTrainerRuns('456', 0, signal)).rejects.toThrow('Invalid public run');

      request.mockResolvedValueOnce([record]);
      await expect(listTrainerRuns('12345', 0, signal)).rejects.toThrow('Invalid public run');
    } finally {
      request.mockRestore();
    }
  });
});
