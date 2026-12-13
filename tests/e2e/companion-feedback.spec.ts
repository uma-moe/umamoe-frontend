import { expect, test } from '@playwright/test';
import { mockAdvertising, mockGameArt, mockResources } from './fixtures/api';

test.beforeEach(async ({ page }) => {
  await mockAdvertising(page);
  await mockGameArt(page);
  await mockResources(page);
  await page.route('http://127.0.0.1:42420/**', (route) => route.abort());
  await page.route('**/api/suggestions', (route) => route.fulfill({ json: { ok: true } }));
});

test('signed-out testers can report the active tab without sharing pairing details', async ({
  page
}) => {
  await page.goto('/companion/sync?endpoint=&token=test-pairing-secret');
  const tabs = page.getByRole('tablist', { name: 'Companion sections' });
  await tabs.getByRole('tab', { name: 'Runs' }).click();
  await expect(page).toHaveURL(/\/companion\/runs\?.*test-pairing-secret/);

  const feedback = page.getByRole('button', { name: 'Send feedback' });
  await expect(feedback).toBeInViewport();
  await feedback.click();
  const dialog = page.getByRole('dialog', { name: 'Send feedback' });
  const message = 'Opening Runs showed a blank screen instead of the sign-in prompt.';
  await dialog.getByLabel('Your feedback').fill(message);

  const submission = page.waitForRequest('**/api/suggestions');
  await dialog.getByRole('button', { name: 'Send', exact: true }).click();
  const request = await submission;

  expect(request.method()).toBe('POST');
  expect(request.headers().referer).toBe(new URL('/', page.url()).href);
  expect(request.postDataJSON()).toEqual({
    category: 'bug',
    message,
    contact: '',
    route: '/companion/runs',
    version: expect.any(String)
  });
  await expect(dialog).toContainText('Your feedback is with the team now.');
});

test('the left Companion rail keeps feedback accessible on other pages', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('uma:companion-rail', 'left'));
  await page.goto('/tools');
  await expect(page.locator('[data-companion-shell-header]')).toBeVisible();

  const feedback = page.getByRole('button', { name: 'Send feedback' });
  await expect(feedback).toBeInViewport();
  await feedback.click();

  const dialog = page.getByRole('dialog', { name: 'Send feedback' });
  await expect(dialog.getByLabel('Your feedback')).toHaveAttribute('placeholder', /Companion/);
  await expect(dialog).toContainText('Leave out trainer IDs, pairing codes and upload keys.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
