import { authRepository } from '@/services/auth/auth-repository';
import { clearAuthToken } from '@/services/auth/auth-token';
import { HttpError } from '@/services/http/http-client';

/** Deletes the account on the server and ends the session in this browser. */
export async function deleteAccount(): Promise<void> {
  try {
    await authRepository.deleteAccount();
  } catch (error) {
    // The backend answers 404 once the account is gone, such as after deleting it in another tab.
    const alreadyDeleted = error instanceof HttpError && error.status === 404;
    if (!alreadyDeleted) throw error;
  }

  clearAuthToken();
}
