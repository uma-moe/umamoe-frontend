import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import UploadHealthNotice from './UploadHealthNotice.svelte';
import type { UploadHealth, UploadProblem } from './upload-health';

function makeProblem(overrides: Partial<UploadProblem> = {}): UploadProblem {
  return {
    seq: 1,
    kind: 'career',
    trainer: '123456789',
    state: 'refused',
    reason: 'network_error',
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
    last_sent_kind: null,
    last_sent_at: null,
    problems: [],
    ...overrides
  };
}

afterEach(cleanup);

describe('UploadHealthNotice', () => {
  it('renders nothing when health is null, healthy, or uploading normally', () => {
    const first = render(UploadHealthNotice, { props: { health: null } });
    expect(first.container.querySelector('aside')).toBeNull();
    cleanup();

    const second = render(UploadHealthNotice, { props: { health: makeHealth() } });
    expect(second.container.querySelector('aside')).toBeNull();
    cleanup();

    const third = render(UploadHealthNotice, {
      props: {
        health: makeHealth({
          waiting: 2,
          problems: [makeProblem({ state: 'waiting', reason: null })]
        })
      }
    });
    expect(third.container.querySelector('aside')).toBeNull();
  });

  it('shows warning details, caps items at 5, and calls retry and dismiss endpoints', async () => {
    const afterRetry = makeHealth({ waiting: 1, refused: 0 });
    const afterDismiss = makeHealth();
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/uploads/retry')) {
        return new Response(JSON.stringify({ retried: 6, health: afterRetry }), { status: 200 });
      }
      if (url.endsWith('/api/uploads/dismiss')) {
        return new Response(JSON.stringify({ dismissed: 6, health: afterDismiss }), {
          status: 200
        });
      }
      return new Response('Not Found', { status: 404 });
    });
    const onUpdated = vi.fn();

    render(UploadHealthNotice, {
      props: {
        health: makeHealth({
          refused: 6,
          problems: Array.from({ length: 6 }, (_, index) =>
            makeProblem({
              seq: index + 1,
              kind: 'career',
              reason: 'network_error',
              retryable: true
            })
          )
        }),
        origin: 'http://127.0.0.1:42420',
        fetcher,
        onUpdated
      }
    });

    expect(screen.getByText('6 uploads were refused')).toBeTruthy();
    expect(screen.getByText('and 1 more')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(afterRetry));

    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(afterDismiss));
  });

  it('shows an error alert if Umapyon cannot be reached on retry', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    render(UploadHealthNotice, {
      props: {
        health: makeHealth({
          refused: 1,
          problems: [makeProblem({ seq: 9, retryable: true })]
        }),
        origin: 'http://127.0.0.1:42420',
        fetcher
      }
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not reach Umapyon');
  });

  it('shows the blocking plugin name when a hook conflict is reported', () => {
    render(UploadHealthNotice, {
      props: {
        health: makeHealth({
          hook_conflict: { reason: 'response_tap_starved', module: 'other_net_mod.dll' }
        })
      }
    });

    expect(
      screen.getByText('Another plugin (other_net_mod.dll) is blocking game data')
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Game requests are active, but other_net_mod.dll intercepted responses before Umapyon could read them.'
      )
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });
});
