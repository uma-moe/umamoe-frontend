import type { Page } from '@playwright/test';

export function companionSidebar(page: Page) {
  return page.getByRole('navigation', { name: 'Companion', exact: true });
}

/** The handle that brings the sidebar back during a career. */
export function sidebarHandle(page: Page) {
  return page.getByRole('button', { name: /^Open Companion menu/ });
}

export async function openSidebarInCareer(page: Page) {
  await sidebarHandle(page).click({ timeout: 15_000 });

  return companionSidebar(page);
}
