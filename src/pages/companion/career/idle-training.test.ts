import { describe, expect, it } from 'vitest';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import { parseLiveIdleTraining, type LiveIdleTrainingPayload } from '../companion-live-state';
import { formatTimeLeft, idleTrainingStatus } from './idle-training';

const NOW = 1_700_000_000;

const running: LiveIdleTrainingPayload = {
  state: 'running',
  endTime: NOW + 2988,
  cardId: 100101,
  charaId: 1001,
  traineeName: 'Special Week'
};

function idleEnvelope(payload: Record<string, unknown>): ClientEnvelope {
  return {
    protocolVersion: 1,
    messageId: 'app-1',
    sequence: 1,
    timestamp: '2026-12-24T10:00:00.000Z',
    type: 'career.idle_training',
    mode: 'snapshot',
    payload
  };
}

describe('parseLiveIdleTraining', () => {
  it('reads the frame the desktop app sends', () => {
    const parsed = parseLiveIdleTraining(
      idleEnvelope({
        capture_id: 'idle-training-0',
        state: 'running',
        start_time: NOW,
        end_time: NOW + 2988,
        card_id: 100101,
        chara_id: 1001,
        trainee_name: 'Special Week'
      })
    );

    expect(parsed).toEqual(running);
  });

  it('keeps missing trainee details empty and an unlisted state unknown', () => {
    const parsed = parseLiveIdleTraining(
      idleEnvelope({ state: 'paused', card_id: null, chara_id: null, trainee_name: null })
    );

    expect(parsed).toEqual({
      state: 'unknown',
      endTime: 0,
      cardId: null,
      charaId: null,
      traineeName: ''
    });
  });
});

describe('idleTrainingStatus', () => {
  it('counts down while the trainee is away', () => {
    expect(idleTrainingStatus(running, NOW)).toEqual({ kind: 'running', secondsLeft: 2988 });
  });

  it('is ready once the end time passes, even if the game still says running', () => {
    expect(idleTrainingStatus(running, running.endTime)).toEqual({ kind: 'ready' });
    expect(idleTrainingStatus({ ...running, state: 'finished' }, NOW)).toEqual({ kind: 'ready' });
  });

  it.each(['idle', 'collected', 'unknown'] as const)('shows nothing when %s', (state) => {
    expect(idleTrainingStatus({ ...running, state }, NOW)).toBeNull();
  });
});

it('formats the time left the way the game does', () => {
  expect(formatTimeLeft(2988)).toBe('0:49:48');
  expect(formatTimeLeft(3605)).toBe('1:00:05');
});
