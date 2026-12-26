import { expect, it } from 'vitest';
import { verificationBadge } from './run-verification';

const run = { bot_verification: 'mismatch', region: 'global', status: 'completed' } as const;

it('shows the bot result for finished Global runs', () => {
  expect(verificationBadge(run)).toMatchObject({ label: 'Does not match', tone: 'warning' });
});

it('shows nothing when the bots cannot check the run', () => {
  expect(verificationBadge({ ...run, region: 'jp' })).toBeNull();
  expect(verificationBadge({ ...run, status: 'in_progress' })).toBeNull();
  expect(verificationBadge({ ...run, bot_verification: undefined })).toBeNull();
});
