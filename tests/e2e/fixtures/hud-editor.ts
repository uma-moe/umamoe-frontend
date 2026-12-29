import type { Page } from '@playwright/test';

export function hudEditor(page: Page) {
  return page.getByRole('region', { name: 'HUD editor' });
}

export async function editLayout(page: Page) {
  await page.getByRole('button', { name: 'Edit layout', exact: true }).click();

  return hudEditor(page);
}

export async function openEditorTab(page: Page, name: 'Widgets' | 'Layouts' | 'Look') {
  const back = hudEditor(page).getByRole('button', { name: 'Back to widgets' });
  if (await back.isVisible()) await back.click();
  await hudEditor(page).getByRole('tab', { name, exact: true }).click();
}

/** Selects a block on the HUD, which opens its settings in the sidebar. */
export async function selectBlock(page: Page, name: string) {
  await page.getByRole('button', { name: `Move ${name}`, exact: true }).press('Enter');
  await hudEditor(page).getByRole('heading', { name, exact: true }).waitFor();

  return hudEditor(page);
}

export async function hideBlock(page: Page, name: string) {
  await selectBlock(page, name);
  await page.getByRole('button', { name: `Hide ${name}`, exact: true }).click();
}

export async function addBlock(page: Page, name: string) {
  await openEditorTab(page, 'Widgets');
  await hudEditor(page)
    .getByRole('button', { name: `Add ${name}`, exact: true })
    .press('Enter');
}

export async function finishEditing(page: Page) {
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}
