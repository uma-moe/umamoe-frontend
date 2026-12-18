import { router } from '@/routes/router';
import { completeLogin, takeAuthReturnTo } from '@/services/auth/auth-state';

// Shared by the /signin callback and the Umapyon webview login event.
export async function finishLogin(token: string): Promise<void> {
  await completeLogin(token);
  await router.navigate(takeAuthReturnTo() as '/', { replace: true });
}
