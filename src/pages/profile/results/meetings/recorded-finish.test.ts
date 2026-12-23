import { describe, expect, it } from 'vitest';
import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { recordedFinish } from './recorded-finish';

const account = '9102';

function field(): ParsedRaceCapture {
  const ranks = [7, 5, 1, 3, 8, 4, 9, 2, 6];
  const runners = ranks.map((finishOrder, index): RaceRunner => ({
    index,
    name: 'Runner',
    cardId: 100101 + 100 * index,
    isPlayer: false,
    stats: {},
    aptitudes: {},
    skillIds: [],
    raw: { team_id: index % 3, frame_order: index + 1 },
    result: { finishOrder, finishTime: 90, finishDiffTime: 0, runningStyle: 1 }
  }));

  return { source: 'api', fileName: 'CM.json', runners, track: {}, frames: [], events: [] };
}

describe('recordedFinish', () => {
  it('uses the best recorded place on the account team, even when opponents use the same outfit', () => {
    const capture = field();
    for (const runner of capture.runners) {
      runner.raw.viewer_id = 9101 + (runner.index % 3);
      if (runner.index === 7) runner.cardId = 100301;
    }

    expect(recordedFinish(capture, account)).toEqual({ rank: 2, card: 100301, winner: 100301 });
  });

  it('accepts a zero team ID and confirms a win from an explicit player marker', () => {
    const capture = field();
    for (const runner of capture.runners) {
      runner.raw.teamId = String(runner.raw.team_id);
      delete runner.raw.team_id;
      runner.isPlayer = runner.index === 0;
      if (runner.index === 0 && runner.result) runner.result.finishOrder = 1;
      if (runner.index === 2 && runner.result) runner.result.finishOrder = 7;
    }

    expect(recordedFinish(capture, account)).toEqual({ rank: 1, card: 100101, winner: 100101 });
  });

  it.each(['trainer_id', 'viewerId', 'owner_viewer_id'])(
    'recognizes %s on a recording without team IDs',
    (key) => {
      const capture = field();
      for (const runner of capture.runners) {
        runner.raw = { [key]: String(9101 + (runner.index % 3)) };
      }

      expect(recordedFinish(capture, account)).toEqual({ rank: 2, card: 100801, winner: 100301 });
    }
  );

  it('uses the racing trainer for a borrowed runner', () => {
    const capture = field();
    for (const runner of capture.runners) {
      runner.raw.viewer_id = 9101 + (runner.index % 3);
      runner.raw.owner_viewer_id = account;
    }

    expect(recordedFinish(capture, account)?.rank).toBe(2);
  });

  it('reads explicitly saved gates in the original capture', () => {
    const capture = field();
    capture.original = { data: { own_gates: [1, 4, 7] } };

    expect(recordedFinish(capture, account)).toEqual({ rank: 3, card: 100401, winner: 100301 });
  });

  it('does not infer ownership from team positions or names', () => {
    const capture = field();

    expect(recordedFinish(capture, account)).toBeUndefined();
  });

  it('rejects a player marker on a rival team', () => {
    const capture = field();
    for (const runner of capture.runners) {
      runner.raw.trainer_id = 9101 + (runner.index % 3);
      runner.isPlayer = runner.index === 0;
    }

    expect(recordedFinish(capture, account)).toBeUndefined();
  });

  it('rejects two competing self markers even when there are no trainer IDs', () => {
    const capture = field();
    for (const runner of capture.runners) runner.raw.is_self = runner.index < 2;

    expect(recordedFinish(capture, account)).toBeUndefined();
  });

  it.each([
    [1, 1, 7],
    [1, 2, 3],
    [1, 4, 10]
  ])('rejects conflicting gate evidence (%i, %i, %i)', (...gates) => {
    const capture = field();
    capture.original = { own_gates: gates };

    expect(recordedFinish(capture, account)).toBeUndefined();
  });

  it('rejects an incomplete field', () => {
    const capture = field();
    capture.original = { own_gates: [1, 4, 7] };
    capture.runners.pop();

    expect(recordedFinish(capture, account)).toBeUndefined();
  });

  it.each([0, 1, 2.5, 10, undefined])(
    'rejects a duplicate, invalid or missing rank (%s)',
    (rank) => {
      const capture = field();
      capture.original = { own_gates: [1, 4, 7] };
      for (const runner of capture.runners) {
        if (runner.index !== 1 || !runner.result) continue;

        if (rank == null) delete runner.result;
        else runner.result.finishOrder = rank;
      }

      expect(recordedFinish(capture, account)).toBeUndefined();
    }
  );

  it('does not attribute a simulated result to a recorded race', () => {
    const capture = field();
    capture.original = { own_gates: [1, 4, 7] };
    capture.detailed = {
      engineBuild: 'test',
      seed: 42,
      replay: { data: '' },
      annotations: { schemaVersion: 1, flags: {}, horses: [] }
    };

    expect(recordedFinish(capture, account)).toBeUndefined();
  });
});
