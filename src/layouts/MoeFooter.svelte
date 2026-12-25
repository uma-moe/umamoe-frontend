<script lang="ts">
  import { onMount } from 'svelte';
  import { afterPagePaint } from '@/routes/after-page-paint';
  import Icon from '@/components/Icon.svelte';
  import { DISCORD_SUPPORT_URL } from '@/services/site/site-links';
  import { buildVersion, serviceStatus } from '@/services/site/site-services';
  import { copyText } from '@/lib/clipboard';
  import { availableFindSources, findRequested, findSources } from '@/lib/find-loaded';

  let StatusPopover =
    $state<typeof import('@/components/overlays/InspectPopover.svelte').default>();
  let privacyUnavailable = $state(false);
  let settingsOpen = $state(false);
  let copied = $state(false);
  let GlobalSettingsDialog = $state<typeof import('./GlobalSettingsDialog.svelte').default>();

  const version = buildVersion();
  const year = new Date().getFullYear();

  // Loaded on click so the ad runtime stays out of the base shell budget.
  async function openPrivacyChoices(): Promise<void> {
    try {
      const { openFusePrivacyControls } = await import('@/services/ads/fuse-ads');
      privacyUnavailable = !openFusePrivacyControls();
    } catch {
      privacyUnavailable = true;
    }
  }

  // Loaded on first open to keep the dialog out of the base shell budget.
  async function openSettings(): Promise<void> {
    try {
      GlobalSettingsDialog ??= (await import('./GlobalSettingsDialog.svelte')).default;
      settingsOpen = true;
    } catch (error: unknown) {
      console.warn('Global settings could not be loaded. Opening them again will retry.', error);
    }
  }

  onMount(async () => {
    await afterPagePaint();

    try {
      StatusPopover = (await import('@/components/overlays/InspectPopover.svelte')).default;
    } catch (error) {
      console.warn('Service details unavailable. Using the status page link.', error);
    }
  });
</script>

<footer class="site-footer">
  <div class="footer-inner">
    <a
      class="footer-brand"
      href="/"
      aria-label="uma.moe home"
    >
      <img
        class="logo-mark-static"
        src="/logo.webp"
        alt=""
        width="22"
        height="22"
      />
      <strong>uma.moe</strong>
    </a>
    <nav aria-label="Community and site links">
      <a
        class="discord-link"
        href={DISCORD_SUPPORT_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon
          name="discord"
          size={16}
        />
        <span>Discord</span>
      </a>
      <a
        class="kofi-link"
        href="https://ko-fi.com/umamoe"
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon
          name="ko-fi"
          size={16}
        />
        <span>Support us</span>
      </a>
      {#snippet statusLabel()}
        <span class="status-trigger">
          <span
            class="status-dot"
            data-status={$serviceStatus.state}
          ></span>
          Status
        </span>
      {/snippet}
      {#if StatusPopover}
        <StatusPopover
          label="Service status"
          openOnHover
        >
          {#snippet trigger()}
            {@render statusLabel()}
          {/snippet}
          <strong>
            {$serviceStatus.state === 'operational'
              ? 'All systems operational'
              : $serviceStatus.state === 'degraded'
                ? 'Some services are degraded'
                : $serviceStatus.state === 'down'
                  ? 'Services unavailable'
                  : 'Status unavailable'}
          </strong>
          {#each $serviceStatus.endpoints as endpoint}
            <div class="endpoint">
              <span>{endpoint.name}</span>
              <span>{endpoint.healthy ? 'Operational' : 'Unavailable'}</span>
            </div>
          {/each}
          <a
            href="https://status.uma.moe/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open status page ↗
          </a>
        </StatusPopover>
      {:else}
        <a
          href="https://status.uma.moe/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {@render statusLabel()}
        </a>
      {/if}
      <a href="/privacy-policy">Privacy</a>
      {#if availableFindSources($findSources).length}
        <button
          type="button"
          onclick={() => findRequested.update((value) => value + 1)}
        >
          <Icon
            name="search"
            size={16}
          />Find loaded results
        </button>
      {/if}
      <button
        type="button"
        aria-haspopup="dialog"
        onclick={openSettings}
      >
        <Icon
          name="tune"
          size={16}
        />Global settings
      </button>
      <button
        type="button"
        onclick={() => window.dispatchEvent(new Event('uma:show-updates'))}
      >
        What’s new
      </button>
      <button
        type="button"
        onclick={openPrivacyChoices}
      >
        Privacy Choices
      </button>
    </nav>
    <span class="footer-meta">
      © {year} uma.moe{#if version !== 'local'}
        <button
          class="build-version"
          title="Copy build version"
          onclick={async () => {
            copied = await copyText(`build=${version}`);
          }}
        >
          {copied ? 'Copied' : version}
        </button>
      {/if}
    </span>
    <p class="footer-credit">
      Umamusume: Pretty Derby and its game assets are © Cygames, Inc. uma.moe is an unofficial fan
      site and is not affiliated with or endorsed by Cygames.
    </p>
  </div>
  {#if privacyUnavailable}
    <p
      class="privacy-notice"
      role="status"
    >
      Regional privacy controls are not currently available in this browser or region.
    </p>
  {/if}
</footer>

{#if GlobalSettingsDialog}
  <GlobalSettingsDialog bind:open={settingsOpen} />
{/if}

<style>
  .site-footer {
    flex: none;
    padding-bottom: var(--footer-ad-height, 0px);
    border-top: 1px solid var(--border-primary);
    background: var(--navbar-bg);
  }
  .status-trigger {
    min-height: 32px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-muted);
    font-size: 12px;
  }
  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--text-muted);
  }
  .status-dot[data-status='operational'] {
    background: var(--color-success);
  }
  .status-dot[data-status='degraded'] {
    background: var(--color-warning);
  }
  .status-dot[data-status='down'] {
    background: var(--color-danger);
  }
  .endpoint {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: 8px;
    font-size: 11px;
  }
  .build-version {
    display: block;
    margin-top: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .footer-inner {
    width: 100%;
    max-width: 1200px;
    min-height: 64px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'brand links meta'
      'credit credit credit';
    align-items: center;
    gap: 12px 32px;
    margin: auto;
    padding: 12px 24px;
  }
  .footer-brand {
    grid-area: brand;
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-secondary);
    text-decoration: none;
  }
  .footer-brand img {
    flex: none;
    object-fit: contain;
  }
  .footer-brand strong {
    font-size: 13px;
    font-weight: 650;
  }
  nav {
    grid-area: links;
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 0 20px;
  }
  nav a,
  nav button {
    min-height: 32px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 12px;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }
  nav a:hover,
  nav button:hover,
  .footer-brand:hover {
    color: var(--text-primary);
  }
  nav a:hover,
  nav button:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  nav .discord-link:hover {
    color: var(--accent-primary);
  }
  nav .kofi-link:hover {
    color: var(--color-pink);
  }
  .footer-meta {
    grid-area: meta;
    color: var(--text-muted);
    font-size: 11px;
    white-space: nowrap;
  }
  .footer-credit {
    grid-area: credit;
    margin: 0;
    color: var(--text-muted);
    font-size: 11px;
    line-height: 1.5;
    text-align: center;
    text-wrap: balance;
  }
  .privacy-notice {
    margin: 0;
    padding: 0 16px 12px;
    color: var(--text-muted);
    font-size: 12px;
    text-align: center;
  }
  @media (max-width: 900px) {
    .footer-inner {
      grid-template-columns: 1fr auto;
      grid-template-areas:
        'brand meta'
        'links links'
        'credit credit';
      gap: 4px 16px;
      padding: 14px 20px;
    }
    nav {
      gap: 0 18px;
    }
  }
  @media (max-width: 767px) {
    .site-footer {
      margin-bottom: calc(var(--bottom-nav-height) + env(safe-area-inset-bottom));
    }
  }
</style>
