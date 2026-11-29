import { describe, expect, it } from 'vitest';
import { normalizeVeteranRecord } from './veteran-normalizer';
import { veteranProfile } from './veteran-profile';

const trainedChara = { trained_chara_id: 88, card_id: 100101, speed: 1200 };

describe('Veteran profile race results', () => {
  it('packs the run list of a game export in career order', () => {
    const record = normalizeVeteranRecord({
      ...trainedChara,
      race_result_list: [
        { turn: 35, program_id: 73, result_rank: 1 },
        { turn: 59, program_id: 73, result_rank: 2 },
        { turn: 72, program_id: 81, result_rank: 11 }
      ]
    });

    expect(veteranProfile(record).race_results).toEqual([7301, 7302, 8111]);
  });

  it('skips runs without a program or a placement', () => {
    const record = normalizeVeteranRecord({
      ...trainedChara,
      race_result_list: [
        { turn: 12, program_id: 1103 },
        { turn: 23, program_id: 0, result_rank: 1 },
        { turn: 24, program_id: 625, result_rank: 0 },
        'not a run',
        { turn: 35, program_id: 73, result_rank: 3 }
      ]
    });

    expect(veteranProfile(record).race_results).toEqual([7303]);
  });

  it('keeps results that are already packed', () => {
    const record = normalizeVeteranRecord({
      ...trainedChara,
      race_results: [102],
      race_result_list: [{ turn: 35, program_id: 73, result_rank: 1 }]
    });

    expect(veteranProfile(record).race_results).toEqual([102]);
  });
});
