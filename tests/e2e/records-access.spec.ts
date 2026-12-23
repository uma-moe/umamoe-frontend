import { expect, test } from './fixtures/test';
import { accountId, mockRecordsAccess } from './fixtures/api';

test('anonymous deep links stop before records load and preserve the sign-in destination', async ({
  page
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v4/companion/') || request.url().includes('/api/races'))
      requests.push(request.url());
  });

  for (const path of [
    '/companion/races',
    '/replays/example',
    '/logs',
    '/logs/cm',
    '/logs/loh',
    '/logs/cm/' + accountId + '/1',
    '/logs/loh/' + accountId + '/1',
    '/logs/cm/current',
    '/logs/loh/current',
    '/training',
    '/run/sample',
    '/training/runs/sample',
    '/rankings/runs',
    '/rankings/achievements',
    ...[
      'cm',
      'loh',
      'events',
      'achievements',
      'missions',
      'titles',
      'collection',
      'supports',
      'scouts',
      'runs',
      'replays'
    ].map((tab) => '/profile/' + accountId + '/' + tab),
    '/profile/' + accountId + '/run/demo'
  ]) {
    await page.goto(path);
    const gate = page.getByRole('region', { name: 'Companion access' });
    await expect(gate.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?returnTo=' + encodeURIComponent(path)
    );
    await expect(page.locator('a[href="/training"],a[href^="/logs"]')).toHaveCount(0);
  }

  expect(requests).toEqual([]);
});

test('an account without Companion access has no Races tab and cannot load recordings', async ({
  page
}) => {
  await mockRecordsAccess(page, false);
  const recordings: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/(v4\/companion\/replays|races)/.test(request.url())) recordings.push(request.url());
  });

  await page.goto('/companion/races');
  await expect(page.getByRole('link', { name: 'Open Companion sync' })).toBeVisible();
  await page.goto('/companion/settings');
  const sections = page.getByLabel('Companion sections');
  await expect(sections).toBeVisible();
  await expect(sections.getByText('Races', { exact: true })).toHaveCount(0);
  expect(recordings).toEqual([]);
});

test('a session alone cannot see reports, refresh after the first sync unlocks them', async ({
  page
}) => {
  await mockRecordsAccess(page, false);
  await page.goto('/training');
  await expect(page.getByRole('link', { name: 'Open Companion sync' })).toHaveAttribute(
    'href',
    '/companion/sync'
  );

  await mockRecordsAccess(page, true);
  await page.getByRole('button', { name: 'Check access' }).click();
  await expect(page.getByRole('region', { name: 'Companion access' })).toHaveCount(0);
  await expect(page.locator('a[href="/logs"]').first()).toBeAttached();
});
