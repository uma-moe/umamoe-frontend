import { expect, test } from './fixtures/test';
import { accountId, mockRecordsAccess } from './fixtures/api';

test('anonymous deep links stop before records load and preserve the sign-in destination', async ({
  page
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v4/companion/')) requests.push(request.url());
  });

  for (const path of [
    '/logs',
    '/logs/cm',
    '/logs/loh',
    '/logs/cm/current',
    '/logs/loh/current',
    '/training',
    '/training/runs/sample',
    '/rankings/runs',
    '/rankings/achievements',
    '/profile/' + accountId + '/missions',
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
