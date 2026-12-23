import { describe, expect, it } from 'vitest';
import { canShareTurns, confirmedShare, shareSettings, type ShareableRun } from './run-sharing';

const run: ShareableRun = {
  run_id: 'career-1',
  account_id: '111',
  status: 'completed',
  run_mode: 'manual',
  turn_count: 72,
  has_turn_log: true,
  visibility: 'private',
  share_id: null,
  share_scope: 'summary_only',
  redact_trainer: true
};

describe('run sharing', () => {
  it('clears the log and profile when taking a run private', () => {
    const settings = shareSettings(run, {
      visibility: 'private',
      showTrainer: true,
      includeLog: true
    });

    expect(settings).toEqual({
      visibility: 'private',
      share_scope: 'summary_only',
      redact_trainer: true
    });
  });

  it('defaults to a hidden trainer for a new unlisted link', () => {
    const settings = shareSettings(run, {
      visibility: 'unlisted',
      showTrainer: undefined,
      includeLog: true
    });

    expect(settings).toEqual({
      visibility: 'unlisted',
      share_scope: 'full_replay',
      redact_trainer: true
    });
  });

  it('keeps an explicit profile opt-out when choosing public', () => {
    const settings = shareSettings(run, {
      visibility: 'public',
      showTrainer: false,
      includeLog: false
    });

    expect(settings.redact_trainer).toBe(true);
  });

  it.each<Partial<ShareableRun>>([
    { run_mode: 'independent' },
    { has_turn_log: false },
    { turn_count: 0 }
  ])('only shares a summary when the run has %o', (changes) => {
    const summary = { ...run, ...changes };
    const settings = shareSettings(summary, {
      visibility: 'public',
      showTrainer: undefined,
      includeLog: true
    });

    expect(canShareTurns(summary)).toBe(false);
    expect(settings).toEqual({
      visibility: 'public',
      share_scope: 'summary_only',
      redact_trainer: false
    });
  });

  it('returns only the saved sharing fields for the requested run', () => {
    const settings = shareSettings(run, {
      visibility: 'public',
      showTrainer: true,
      includeLog: true
    });
    const result = {
      ...settings,
      run_id: run.run_id,
      share_id: 'shared-run',
      share_cdn_url: 'raw-data'
    };

    expect(confirmedShare(run.run_id, settings, result)).toEqual({
      ...settings,
      run_id: run.run_id,
      share_id: 'shared-run'
    });
  });

  it.each([
    { run_id: 'other' },
    { share_id: null },
    { share_id: '../other' },
    { visibility: 'public' },
    { share_scope: 'full_replay' },
    { redact_trainer: false }
  ])('rejects a mismatched save response with %o', (changes) => {
    const settings = shareSettings(run, {
      visibility: 'unlisted',
      showTrainer: false,
      includeLog: false
    });
    const result = {
      ...settings,
      run_id: run.run_id,
      share_id: 'shared-run',
      share_cdn_url: null,
      ...changes
    };

    expect(() => confirmedShare(run.run_id, settings, result)).toThrow(
      'Unexpected run sharing response'
    );
  });
});
