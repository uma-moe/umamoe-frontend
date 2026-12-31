import { get, writable } from 'svelte/store';

const SIDEBAR_KEY = 'uma:companion-sidebar-hidden-v1';

function loadHidden(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether the player hides the site sidebar during a career turn. Saved for the next visit. */
export const sidebarHidden = writable(loadHidden());

export function toggleSidebar(): void {
  const hidden = !get(sidebarHidden);
  sidebarHidden.set(hidden);
  try {
    localStorage.setItem(SIDEBAR_KEY, hidden ? '1' : '0');
  } catch {
    /* The choice still applies to this tab when saving is unavailable. */
  }
}
