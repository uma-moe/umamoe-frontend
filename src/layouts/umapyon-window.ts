import { finishLogin } from '@/pages/auth/finish-login';
import { router } from '@/routes/router';
import { listenForUmapyonLogin } from '@/services/auth/umapyon-login';
import { openSiteLinksOutside, umapyonBridge } from '@/services/umapyon/umapyon-bridge';

export function startUmapyonWindow(): void {
  const bridge = umapyonBridge();
  if (!bridge) return;

  openSiteLinksOutside(bridge, () => void router.navigate('/companion'));
  listenForUmapyonLogin(finishLogin, () => {
    if (location.pathname !== '/login') void router.navigate('/login');
  });
}
