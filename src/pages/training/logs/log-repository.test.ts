import { describe, expect, it } from 'vitest';
import { summarizeLog } from './log-repository';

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
