import { derived, writable } from 'svelte/store';
import type { AuthUser } from './auth-types';

export const authUser = writable<AuthUser | null>(null);
export const authReady = writable(false);
export const recordsAccess = derived(
  [authReady, authUser],
  ([ready, user]) => ready && user?.records_access === true
);
