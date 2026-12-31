import { describe, expect, it, vi } from 'vitest';
import {
  dismissUploads,
  getUploadStatus,
  listLocalCareers,
  retryUploads,
  uploadLocalCareer
} from './umapyon-uploads-client';
import {
  formatUploadKind,
  formatUploadReason,
  parseUploadHealth,
  summarizeUploadHealth,
  type UploadHealth,
  type UploadProblem
} from './upload-health';

function makeProblem(overrides: Partial<UploadProblem> = {}): UploadProblem {
  return {
    seq: 1,
    kind: 'career',
    trainer: '123456789',
    state: 'refused',
    reason: 'bad_request',
    saved_at: 1_700_000_000_000,
    done_at: 1_700_000_005_000,
    retryable: true,
    ...overrides
  };
}

function makeHealth(overrides: Partial<UploadHealth> = {}): UploadHealth {
  return {
    connection: 'connected',
    server_check: 'official',
    settings_broken: false,
    disk_full: false,
    label: 'Connected',
    waiting: 0,
    refused: 0,
    skipped: 0,
    expired: 0,
    held_unconfirmed: 0,
    dropped_unconfirmed: 0,
    last_sent_kind: 'career',
    last_sent_at: '2026-12-30T10:00:00Z',
    problems: [],
    ...overrides
  };
}

describe('parseUploadHealth', () => {
  it('parses valid upload_health payloads including problems', () => {
    const raw = {
      connection: 'connected',
      server_check: 'official',
      settings_broken: false,
      disk_full: false,
      label: '2 refused',
      waiting: 1,
      refused: 2,
      skipped: 0,
      expired: 0,
      held_unconfirmed: 0,
      dropped_unconfirmed: 0,
      last_sent_kind: 'veterans',
      last_sent_at: '2026-12-30T12:00:00Z',
      problems: [
        {
          seq: 42,
          kind: 'career',
          trainer: '987654321',
          state: 'refused',
          reason: 'not_linked',
          saved_at: 1_700_000_000,
          done_at: 1_700_000_010,
          retryable: true
        },
        {
          seq: -1,
          kind: 'broken',
          state: 'refused'
        }
      ]
    };

    const parsed = parseUploadHealth(raw);

    expect(parsed).toEqual({
      connection: 'connected',
      server_check: 'official',
      settings_broken: false,
      disk_full: false,
      label: '2 refused',
      waiting: 1,
      refused: 2,
      skipped: 0,
      expired: 0,
      held_unconfirmed: 0,
      dropped_unconfirmed: 0,
      last_sent_kind: 'veterans',
      last_sent_at: '2026-12-30T12:00:00Z',
      problems: [
        {
          seq: 42,
          kind: 'career',
          trainer: '987654321',
          state: 'refused',
          reason: 'not_linked',
          saved_at: 1_700_000_000,
          done_at: 1_700_000_010,
          retryable: true
        }
      ]
    });
  });

  it('parses optional hook_conflict payloads when valid', () => {
    const withModule = parseUploadHealth({
      ...makeHealth(),
      hook_conflict: { reason: 'response_tap_starved', module: 'other_net_mod.dll' }
    });
    expect(withModule?.hook_conflict).toEqual({
      reason: 'response_tap_starved',
      module: 'other_net_mod.dll'
    });

    const withoutModule = parseUploadHealth({
      ...makeHealth(),
      hook_conflict: { reason: 'response_tap_starved', module: null }
    });
    expect(withoutModule?.hook_conflict).toEqual({
      reason: 'response_tap_starved',
      module: null
    });

    const malformed = parseUploadHealth({
      ...makeHealth(),
      hook_conflict: { reason: '   ', module: 'ignored.dll' }
    });
    expect(malformed?.hook_conflict).toBeUndefined();
  });

  it('returns null for absent or invalid payloads', () => {
    expect(parseUploadHealth(undefined)).toBeNull();
    expect(parseUploadHealth(null)).toBeNull();
    expect(parseUploadHealth({})).toBeNull();
    expect(parseUploadHealth({ connection: 'unknown', server_check: 'official' })).toBeNull();
    expect(parseUploadHealth({ connection: 'connected', server_check: 'weird' })).toBeNull();
  });
});

describe('summarizeUploadHealth', () => {
  it('returns null when everything is healthy or uploading normally', () => {
    expect(summarizeUploadHealth(null)).toBeNull();
    expect(summarizeUploadHealth(makeHealth())).toBeNull();
    expect(
      summarizeUploadHealth(
        makeHealth({
          waiting: 2,
          problems: [makeProblem({ state: 'waiting', reason: null })]
        })
      )
    ).toBeNull();
    expect(summarizeUploadHealth(makeHealth({ connection: 'not_connected' }))).toBeNull();
  });

  it('summarizes refused uploads with retry and dismiss actions', () => {
    const notice = summarizeUploadHealth(
      makeHealth({
        refused: 2,
        problems: [
          makeProblem({
            seq: 10,
            kind: 'career',
            state: 'refused',
            reason: 'network_error',
            retryable: true
          }),
          makeProblem({
            seq: 11,
            kind: 'veterans',
            state: 'refused',
            reason: 'too_large',
            retryable: false
          })
        ]
      })
    );

    expect(notice).toEqual({
      title: '2 uploads were refused',
      details: [],
      items: [
        {
          seq: 10,
          kindLabel: 'Career run',
          detail: 'Could not reach uma.moe',
          state: 'refused',
          retryable: true
        },
        {
          seq: 11,
          kindLabel: 'Veterans',
          detail: 'Upload was too large',
          state: 'refused',
          retryable: false
        }
      ],
      overflowCount: 0,
      canRetry: true,
      canDismiss: true
    });
  });

  it('summarizes skipped uploads without retry when none are retryable', () => {
    const notice = summarizeUploadHealth(
      makeHealth({
        skipped: 3,
        problems: [
          makeProblem({
            seq: 1,
            kind: 'career',
            state: 'skipped',
            reason: 'sync_off',
            retryable: false
          })
        ]
      })
    );

    expect(notice?.title).toBe('3 uploads were skipped while sync was off');
    expect(notice?.canRetry).toBe(false);
    expect(notice?.canDismiss).toBe(true);
  });

  it('summarizes broken server check, custom server, disk full, broken settings, and dropped data', () => {
    const broken = summarizeUploadHealth(makeHealth({ server_check: 'broken' }));
    expect(broken?.title).toBe('Uploads stopped working');
    expect(broken?.details[0]).toContain('game server could not be checked');
    expect(broken?.canRetry).toBe(false);
    expect(broken?.canDismiss).toBe(false);

    const custom = summarizeUploadHealth(makeHealth({ server_check: 'custom_server' }));
    expect(custom?.title).toBe('Uploads paused for a custom server');

    const diskFull = summarizeUploadHealth(makeHealth({ disk_full: true }));
    expect(diskFull?.title).toBe('Disk full, uploads paused');

    const settingsBroken = summarizeUploadHealth(makeHealth({ settings_broken: true }));
    expect(settingsBroken?.title).toBe('Sync settings could not be read');

    const dropped = summarizeUploadHealth(makeHealth({ dropped_unconfirmed: 2 }));
    expect(dropped?.title).toBe('Some game data was dropped');
    expect(dropped?.details[0]).toBe('2 items were dropped before the server check finished.');
    expect(dropped?.canDismiss).toBe(true);

    const conflictWithModule = summarizeUploadHealth(
      makeHealth({
        hook_conflict: { reason: 'response_tap_starved', module: 'other_net_mod.dll' }
      })
    );
    expect(conflictWithModule).toEqual({
      title: 'Another plugin (other_net_mod.dll) is blocking game data',
      details: [
        'Game requests are active, but other_net_mod.dll intercepted responses before Umapyon could read them.'
      ],
      items: [],
      overflowCount: 0,
      canRetry: false,
      canDismiss: false
    });

    const conflictUnknown = summarizeUploadHealth(
      makeHealth({
        hook_conflict: { reason: 'response_tap_starved', module: null }
      })
    );
    expect(conflictUnknown?.title).toBe('Another plugin is blocking game data');
    expect(conflictUnknown?.details[0]).toContain('another plugin intercepted responses');
  });

  it('summarizes waiting problems including not_linked and caps displayed rows at 5', () => {
    const unlinked = summarizeUploadHealth(
      makeHealth({
        waiting: 1,
        problems: [makeProblem({ seq: 7, state: 'waiting', reason: 'not_linked', retryable: true })]
      })
    );
    expect(unlinked?.title).toBe('Uploads waiting for a linked trainer');
    expect(unlinked?.canRetry).toBe(true);
    expect(unlinked?.canDismiss).toBe(false);

    const many = summarizeUploadHealth(
      makeHealth({
        refused: 7,
        problems: Array.from({ length: 7 }, (_, index) =>
          makeProblem({ seq: index + 1, kind: 'career', reason: 'timeout' })
        )
      })
    );
    expect(many?.items).toHaveLength(5);
    expect(many?.overflowCount).toBe(2);
  });

  it('formats kinds and reasons cleanly without em-dashes, semicolons, or middots', () => {
    expect(formatUploadKind('training_run')).toBe('Career run');
    expect(formatUploadKind('custom_thing')).toBe('Custom thing');
    expect(formatUploadReason('not_linked')).toBe('Trainer ID is not linked');
    expect(formatUploadReason('Server failed \u2014 try again; later \u00b7 ok')).toBe(
      'Server failed , try again, later , ok'
    );
  });
});

describe('umapyon-uploads-client', () => {
  it('returns null gracefully on 404 or network failure for status and local careers', async () => {
    const notFound = vi.fn(async () => new Response('Not Found', { status: 404 }));
    const networkError = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    expect(
      await getUploadStatus({ origin: 'http://127.0.0.1:42420', fetcher: notFound })
    ).toBeNull();
    expect(
      await getUploadStatus({ origin: 'http://127.0.0.1:42420', fetcher: networkError })
    ).toBeNull();
    expect(
      await listLocalCareers({ origin: 'http://127.0.0.1:42420', fetcher: notFound })
    ).toBeNull();
    expect(
      await listLocalCareers({ origin: 'http://127.0.0.1:42420', fetcher: networkError })
    ).toBeNull();
    expect(
      await retryUploads(undefined, { origin: 'http://127.0.0.1:42420', fetcher: notFound })
    ).toBeNull();
    expect(
      await dismissUploads(undefined, { origin: 'http://127.0.0.1:42420', fetcher: notFound })
    ).toBeNull();
  });

  it('calls retry, dismiss, listLocalCareers, and uploadLocalCareer with expected payloads', async () => {
    const updatedHealth = makeHealth({ refused: 0, waiting: 1 });
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/uploads/status')) {
        return new Response(JSON.stringify(makeHealth({ refused: 1 })), { status: 200 });
      }
      if (url.endsWith('/api/uploads/retry')) {
        expect(init?.method).toBe('POST');
        expect(init?.body).toBe(JSON.stringify({ seqs: [3, 4] }));
        return new Response(JSON.stringify({ retried: 2, health: updatedHealth }), { status: 200 });
      }
      if (url.endsWith('/api/uploads/dismiss')) {
        expect(init?.method).toBe('POST');
        expect(init?.body).toBe(JSON.stringify({}));
        return new Response(JSON.stringify({ dismissed: 1, health: makeHealth() }), {
          status: 200
        });
      }
      if (url.endsWith('/api/careers')) {
        return new Response(
          JSON.stringify({
            archive_dir: 'C:\\Users\\player\\Documents\\uma-moe\\careers',
            careers: [
              {
                dir_name: 'career-2026-01',
                run_id: 'run-1',
                card_id: 100601,
                scenario_id: 5,
                region: 'global',
                turn_count: 78,
                last_turn: 78,
                finished: true,
                rank_score: 21500,
                started_at: '2026-12-30T08:00:00Z',
                completed_at: '2026-12-30T08:40:00Z',
                modified_at_ms: 1_798_620_000_000
              },
              {
                dir_name: '../escape',
                run_id: null,
                card_id: 100601,
                scenario_id: 5,
                region: 'global',
                turn_count: 10,
                last_turn: 10,
                finished: false,
                rank_score: null,
                started_at: null,
                completed_at: null,
                modified_at_ms: 1000
              }
            ]
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/careers/career-2026-01/upload')) {
        expect(init?.method).toBe('POST');
        expect(init?.body).toBe(JSON.stringify({ account_id: '123456789' }));
        return new Response(
          JSON.stringify({
            ok: true,
            run_id: 'run-1',
            status: 'completed',
            turn_count: 78,
            queued: true
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const opts = { origin: 'http://127.0.0.1:42420', fetcher };

    const status = await getUploadStatus(opts);
    expect(status?.health.refused).toBe(1);

    const retried = await retryUploads([3, 4], opts);
    expect(retried).toEqual({ retried: 2, health: updatedHealth });

    const dismissed = await dismissUploads(undefined, opts);
    expect(dismissed?.dismissed).toBe(1);

    const careers = await listLocalCareers(opts);
    expect(careers?.data.careers).toHaveLength(1);
    expect(careers?.data.careers[0]?.dir_name).toBe('career-2026-01');

    const uploaded = await uploadLocalCareer('career-2026-01', '123456789', opts);
    expect(uploaded).toEqual({
      ok: true,
      run_id: 'run-1',
      status: 'completed',
      turn_count: 78,
      queued: true
    });

    await expect(uploadLocalCareer('../bad', '123456789', opts)).rejects.toThrow(
      'Invalid local career folder name.'
    );
  });
});
