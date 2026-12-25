import { expect, type Locator } from './test';

export async function expandBannerActions(row: Locator): Promise<void> {
  await expect(row).toBeVisible();
  const toggle = row.getByRole('button', { name: /^Banner actions for / });
  if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') {
    await toggle.click();
  }

  await expect(row.getByRole('button', { name: 'Target options', exact: true })).toBeVisible();
}

export async function setPickupDetails(row: Locator, open: boolean): Promise<void> {
  const toggle = row.getByRole('button', { name: /^(Banner actions|Pickup goals) for / }).first();
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== String(open)) {
    await toggle.click();
  }

  await expect(row.locator('.goal-workspace')).toBeVisible({ visible: open });
}
