import { authRepository } from '@/services/auth/auth-repository';
import { clearAuthToken } from '@/services/auth/auth-token';
import { backendErrorMessage, HttpError } from '@/services/http/http-client';

export interface AccountDeletionFailure {
  message: string;
  /** The backend no longer accepts the session, so only signing in again can help. */
  sessionEnded: boolean;
}

const UNREACHABLE_MESSAGE =
  'Your account could not be deleted. Check your connection and try again.';

const REFUSED_MESSAGE = 'Your account could not be deleted. Please try again.';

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

export function describeDeletionFailure(reason: unknown): AccountDeletionFailure {
  if (!(reason instanceof HttpError)) return { message: UNREACHABLE_MESSAGE, sessionEnded: false };

  if (reason.status === 401) {
    return {
      message: 'Your session has expired. Sign in again to delete your account.',
      sessionEnded: true
    };
  }

  return { message: backendErrorMessage(reason.body) ?? REFUSED_MESSAGE, sessionEnded: false };
}
