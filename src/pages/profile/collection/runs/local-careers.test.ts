import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterData } from '@/lib/game-data/characters';
import type { ArchivedCareerEntry } from '@/pages/companion/connection/umapyon-uploads-client';
import { diffLocalCareers, localCareersHeading, type CloudRunComparable } from './local-careers';
import LocalCareersPanel from './LocalCareersPanel.svelte';

function makeLocal(overrides: Partial<ArchivedCareerEntry> = {}): ArchivedCareerEntry {
  return {
    dir_name: 'career-2026-12-30-01',
    run_id: 'run-100',
    card_id: 100601,
    scenario_id: 5,
    region: 'global',
    turn_count: 78,
    last_turn: 78,
    finished: true,
    rank_score: 21_400,
    started_at: '2026-12-30T10:00:00Z',
    completed_at: '2026-12-30T10:40:00Z',
    modified_at_ms: Date.parse('2026-12-30T10:40:00Z'),
    ...overrides
  };
}

function makeCloud(overrides: Partial<CloudRunComparable> = {}): CloudRunComparable {
  return {
    run_id: 'run-100',
    card_id: 100601,
    scenario_id: 5,
    status: 'completed',
    started_at: '2026-12-30T10:00:00Z',
    completed_at: '2026-12-30T10:40:00Z',
    created_at: '2026-12-30T10:00:00Z',
    ...overrides
  };
}

afterEach(cleanup);

describe('diffLocalCareers', () => {
  it('omits local careers that already match completed cloud runs by run_id', () => {
    const result = diffLocalCareers([makeLocal()], [makeCloud()]);
    expect(result).toEqual([]);
  });

  it('marks unmatched local careers as missing', () => {
    const local = makeLocal({ dir_name: 'career-missing', run_id: 'run-missing' });
    const result = diffLocalCareers([local], [makeCloud({ run_id: 'run-other' })]);

    expect(result).toEqual([
      {
        entry: local,
        reason: 'missing',
        cloudRunId: null,
        cloudStatus: null
      }
    ]);
  });

  it('marks locally finished careers stuck in_progress or abandoned on cloud', () => {
    const inProgress = makeLocal({ dir_name: 'career-stuck', run_id: 'run-stuck', finished: true });
    const abandoned = makeLocal({
      dir_name: 'career-abandoned',
      run_id: 'run-abandoned',
      finished: true
    });
    const activeLocal = makeLocal({
      dir_name: 'career-live',
      run_id: 'run-live',
      finished: false
    });

    const result = diffLocalCareers(
      [inProgress, abandoned, activeLocal],
      [
        makeCloud({ run_id: 'run-stuck', status: 'in_progress', completed_at: null }),
        makeCloud({ run_id: 'run-abandoned', status: 'abandoned', completed_at: null }),
        makeCloud({ run_id: 'run-live', status: 'in_progress', completed_at: null })
      ]
    );

    expect(result.map((item) => [item.entry.dir_name, item.reason, item.cloudStatus])).toEqual([
      ['career-stuck', 'finished_locally', 'in_progress'],
      ['career-abandoned', 'finished_locally', 'abandoned']
    ]);
  });

  it('matches null run_id entries by card, scenario, and timestamp within 5 minutes', () => {
    const matchedCompleted = makeLocal({
      dir_name: 'career-null-synced',
      run_id: null,
      completed_at: '2026-12-30T10:43:00Z'
    });
    const matchedStuck = makeLocal({
      dir_name: 'career-null-stuck',
      run_id: null,
      card_id: 100701,
      started_at: '2026-12-30T09:02:00Z',
      completed_at: '2026-12-30T09:42:00Z',
      finished: true
    });
    const outsideWindow = makeLocal({
      dir_name: 'career-null-missing',
      run_id: null,
      started_at: '2026-12-30T05:00:00Z',
      completed_at: '2026-12-30T05:40:00Z'
    });

    const result = diffLocalCareers(
      [matchedCompleted, matchedStuck, outsideWindow],
      [
        makeCloud({ run_id: 'cloud-1', card_id: 100601, completed_at: '2026-12-30T10:40:00Z' }),
        makeCloud({
          run_id: 'cloud-2',
          card_id: 100701,
          status: 'in_progress',
          started_at: '2026-12-30T09:00:00Z',
          completed_at: null
        })
      ]
    );

    expect(result.map((item) => [item.entry.dir_name, item.reason])).toEqual([
      ['career-null-stuck', 'finished_locally'],
      ['career-null-missing', 'missing']
    ]);
  });

  it('does not flag archives older than an exhausted cloud fetch window as missing', () => {
    const recentMissing = makeLocal({
      dir_name: 'career-new',
      run_id: 'run-new',
      completed_at: '2026-12-30T12:00:00Z'
    });
    const oldSyncedOffPage = makeLocal({
      dir_name: 'career-old',
      run_id: 'run-old',
      started_at: '2026-10-01T10:00:00Z',
      completed_at: '2026-10-01T10:40:00Z',
      modified_at_ms: Date.parse('2026-10-01T10:40:00Z')
    });

    const result = diffLocalCareers(
      [recentMissing, oldSyncedOffPage],
      [makeCloud({ run_id: 'run-page1', completed_at: '2026-12-29T10:00:00Z' })],
      { windowExhausted: true }
    );

    expect(result.map((item) => item.entry.dir_name)).toEqual(['career-new']);
  });

  it('builds plain-spoken headings for missing, finished locally, and mixed lists', () => {
    const missing = {
      entry: makeLocal(),
      reason: 'missing' as const,
      cloudRunId: null,
      cloudStatus: null
    };
    const stuck = {
      entry: makeLocal({ dir_name: 'stuck' }),
      reason: 'finished_locally' as const,
      cloudRunId: 'run-1',
      cloudStatus: 'in_progress'
    };

    expect(localCareersHeading([missing])).toBe('1 local career is not on uma.moe');
    expect(localCareersHeading([missing, missing])).toBe('2 local careers are not on uma.moe');
    expect(localCareersHeading([stuck])).toBe('1 local career finished locally');
    expect(localCareersHeading([missing, stuck])).toBe('2 local careers are not synced to uma.moe');
  });
});

describe('LocalCareersPanel', () => {
  const characters = new Map<number, CharacterData>([
    [100601, { id: '100601', name: 'Oguri Cap', image: '/oguri.png', subtitle: 'Starlight Beat' }]
  ]);

  it('renders nothing when there are no missing or out-of-sync local careers', () => {
    const view = render(LocalCareersPanel, {
      props: { items: [], accountId: '123456789', characters }
    });
    expect(view.container.textContent?.trim()).toBe('');
  });

  it('expands on Review and uploads individual and all local careers', async () => {
    const uploadedDirs: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const match = /\/api\/careers\/([^/]+)\/upload$/.exec(url);
      if (match?.[1]) {
        uploadedDirs.push(decodeURIComponent(match[1]));
        expect(init?.body).toBe(JSON.stringify({ account_id: '123456789' }));
        return new Response(
          JSON.stringify({
            ok: true,
            run_id: 'run-up',
            status: 'completed',
            turn_count: 78,
            queued: true
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    });
    const onUploaded = vi.fn();

    const items = [
      {
        entry: makeLocal({ dir_name: 'dir-1', card_id: 100601, turn_count: 78, rank_score: 21400 }),
        reason: 'missing' as const,
        cloudRunId: null,
        cloudStatus: null
      },
      {
        entry: makeLocal({ dir_name: 'dir-2', card_id: 100601, turn_count: 75, rank_score: 19800 }),
        reason: 'finished_locally' as const,
        cloudRunId: 'run-2',
        cloudStatus: 'in_progress'
      }
    ];

    render(LocalCareersPanel, {
      props: {
        items,
        accountId: '123456789',
        characters,
        origin: 'http://127.0.0.1:42420',
        fetcher,
        onUploaded
      }
    });

    expect(screen.getByText('2 local careers are not synced to uma.moe')).toBeTruthy();
    expect(screen.queryByText('Oguri Cap')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getAllByText('Oguri Cap')).toHaveLength(2);
    expect(screen.getByText('Not uploaded')).toBeTruthy();
    expect(screen.getByText('Finished locally')).toBeTruthy();

    const rowButtons = screen.getAllByRole('button', { name: 'Re-upload' });
    await fireEvent.click(rowButtons[0]!);
    expect(await screen.findByText('Queued')).toBeTruthy();
    expect(uploadedDirs).toEqual(['dir-1']);
    expect(onUploaded).toHaveBeenCalledTimes(1);

    await fireEvent.click(screen.getByRole('button', { name: 'Re-upload all' }));
    await waitFor(() => expect(screen.getAllByText('Queued')).toHaveLength(2));
    expect(uploadedDirs).toEqual(['dir-1', 'dir-2']);
    expect(onUploaded).toHaveBeenCalledTimes(2);
  });

  it('expands and displays inline error when an upload fails', async () => {
    const fetcher = vi.fn(
      async () => new Response(JSON.stringify({ error: 'Archive missing turns' }), { status: 400 })
    );

    render(LocalCareersPanel, {
      props: {
        items: [
          {
            entry: makeLocal({ dir_name: 'dir-bad' }),
            reason: 'missing',
            cloudRunId: null,
            cloudStatus: null
          }
        ],
        accountId: '123456789',
        characters,
        origin: 'http://127.0.0.1:42420',
        fetcher
      }
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Re-upload all' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Archive missing turns');
  });
});
