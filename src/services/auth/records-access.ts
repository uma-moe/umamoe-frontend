import { authUser } from './auth-session';
import { authRepository } from './auth-repository';
import { getAuthToken } from './auth-token';

let accessRevision = 0;

export function hideRecords(): void {
  accessRevision += 1;
  authUser.update((user) => (user?.records_access ? { ...user, records_access: false } : user));
}

export async function recheckRecordsAccess(): Promise<void> {
  const token = getAuthToken();
  hideRecords();
  const revision = accessRevision;
  if (!token) return;

  try {
    const current = await authRepository.me();
    if (revision !== accessRevision || getAuthToken() !== token) return;

    authUser.update((user) => (user?.id === current.id ? current : user));
  } catch {
    // Stay locked until the next successful sign-in or refresh.
    if (revision === accessRevision) hideRecords();
  }
}
