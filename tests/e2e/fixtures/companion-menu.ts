import type { Page } from '@playwright/test';

/** Opens the menu that takes the place of the page header during a career turn. */
export async function openCompanionMenu(page: Page) {
  await page.getByRole('button', { name: /^Companion menu/ }).click();

  return page.getByRole('menu', { name: 'Companion', exact: true });
}

export async function openFromCompanionMenu(page: Page, item: string) {
  const menu = await openCompanionMenu(page);
  await menu.getByText(item, { exact: true }).click();
}
