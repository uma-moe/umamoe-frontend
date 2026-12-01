<script lang="ts">
  import { onMount } from 'svelte';
  import {
    availableVersion,
    startSiteServices,
    CURRENT_UPDATE_VERSION
  } from '@/services/site/site-services';
  import { browserVerification } from '@/services/http/browser-proof';
  import type { RateLimitNotice } from '@/services/http/http-client';

  let rateLimited = $state(false);
  let retryAt = $state(0);
  let now = $state(Date.now());

  let lastShown = -Infinity;

  let dismissedVersion = $state('');
  let verified = $state(false);
  let UpdateNotification = $state<typeof import('./UpdateNotification.svelte').default>();
  let ServiceNoticeCards = $state<typeof import('./ServiceNoticeCards.svelte').default>();
  let updateRequest = $state(0);

  const remaining = $derived(Math.max(0, Math.ceil((retryAt - now) / 1000)));
  const updatePending = $derived(
    Boolean($availableVersion) && dismissedVersion !== $availableVersion
  );
  const noticeNeeded = $derived(
    updatePending || Boolean($browserVerification.error) || verified || rateLimited
  );

  function rateLimit(event: Event) {
    const notice = (event as CustomEvent<RateLimitNotice>).detail;
    if (rateLimited || Date.now() - lastShown < 10_000) return;
    lastShown = Date.now();
    now = lastShown;
    retryAt = now + Math.max(0, notice.retryAfterSeconds || 0) * 1000;
    rateLimited = true;
  }

  // The notices are rare, so their markup loads only when one has to show.
  $effect(() => {
    if (!noticeNeeded || ServiceNoticeCards) return;

    let active = true;
    import('./ServiceNoticeCards.svelte')
      .then((module) => {
        if (active) ServiceNoticeCards = module.default;
      })
      .catch((error: unknown) => {
        console.warn('A service notice could not be shown.', error);
      });

    return () => {
      active = false;
    };
  });

  onMount(() => {
    let active = true;
    const loadUpdates = () => {
      if (!UpdateNotification)
        void import('./UpdateNotification.svelte')
          .then((module) => {
            if (active) UpdateNotification = module.default;
          })
          .catch((error: unknown) => {
            if (active)
              console.warn(
                'Update notes could not be loaded. Opening them again will retry.',
                error
              );
          });
    };

    const showUpdates = () => {
      updateRequest++;
      loadUpdates();
    };

    try {
      if (Number(localStorage.getItem('lastSeenUpdateVersion') ?? 0) < CURRENT_UPDATE_VERSION)
        loadUpdates();
    } catch {
      /* Browsers without storage can still open update notes from the menu. */
    }

    window.addEventListener('uma:show-updates', showUpdates);
    const stop = startSiteServices();
    window.addEventListener('uma:rate-limit', rateLimit);
    const timer = setInterval(() => {
      if (rateLimited) now = Date.now();
    }, 1000);

    return () => {
      active = false;
      stop();
      clearInterval(timer);
      window.removeEventListener('uma:rate-limit', rateLimit);
      window.removeEventListener('uma:show-updates', showUpdates);
    };
  });
</script>

{#if UpdateNotification}
  <UpdateNotification request={updateRequest} />
{/if}
{#if ServiceNoticeCards}
  <ServiceNoticeCards
    bind:dismissedVersion
    bind:verified
    bind:rateLimited
    retryInSeconds={remaining}
  />
{/if}
