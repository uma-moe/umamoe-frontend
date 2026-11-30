<script lang="ts">
  import { onMount } from 'svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { IconName } from '@/components/icon-types';
  import { UPDATE_LOG, type ChangeCategory } from '@/services/site/update-log';
  import { CURRENT_UPDATE_VERSION } from '@/services/site/site-services';
  import { afterPageReady } from '@/routes/after-page-paint';
  import { christmasTheme, toggleChristmasTheme } from '@/stores/christmas';
  import { triggerBlizzard, triggerBurstFromElement } from './christmas/christmas-burst';
  import ReleaseTour from './updates/ReleaseTour.svelte';

  let { request = 0 }: { request?: number } = $props();

  let open = $state(false);
  let history = $state(false);
  let cheerCount = $state(0);
  let flurryActive = $state(false);
  let flurryTimer: ReturnType<typeof setTimeout> | undefined;

  const WINTER_BULBS = [
    '#ffd97d',
    '#ff7888',
    '#fff2cc',
    '#7dd3fc',
    '#6ee7b7',
    '#ffd97d',
    '#ff7888',
    '#fff2cc',
    '#7dd3fc',
    '#6ee7b7',
    '#ffd97d',
    '#ff7888'
  ];

  const WINTER_FLAKES = [
    { left: 7, size: 5, dur: 5.2, delay: 0 },
    { left: 17, size: 3.5, dur: 6.4, delay: 1.1 },
    { left: 28, size: 5.5, dur: 4.8, delay: 0.4 },
    { left: 40, size: 4, dur: 5.9, delay: 2.0 },
    { left: 53, size: 5, dur: 5.1, delay: 0.8 },
    { left: 66, size: 3.5, dur: 6.6, delay: 1.6 },
    { left: 79, size: 5.5, dur: 4.9, delay: 0.2 },
    { left: 91, size: 4, dur: 6.0, delay: 2.4 }
  ];

  /** Development can suppress the automatic release dialog; the footer's What's new still opens it. */
  const autoOpen = !['false', '0'].includes(
    String(import.meta.env.VITE_UPDATE_NOTIFICATION ?? '').toLowerCase()
  );

  const updates = UPDATE_LOG.map((update) => ({
    ...update,
    categories: update.categories.filter(
      (category) => !category.betaOnly || __APP_ENVIRONMENT__ !== 'production'
    )
  }));

  const latest = updates[0]!;
  const isWinterRelease = latest.season === 'winter';
  const featuredCategories = latest.categories.filter((category) => category.preview);

  function celebrateWinter(event: MouseEvent): void {
    cheerCount += 1;
    flurryActive = true;
    if (flurryTimer) clearTimeout(flurryTimer);
    flurryTimer = setTimeout(() => {
      flurryActive = false;
    }, 2800);
    triggerBurstFromElement(event.currentTarget as HTMLElement, 24);
    if ($christmasTheme) triggerBlizzard();
  }
  const categoryIcons: Record<string, IconName> = {
    major: 'gauge',
    improvement: 'trending-up',
    minor: 'star',
    bugfix: 'check'
  };

  function releaseDate(date: string): string {
    return new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date(`${date}T12:00:00`));
  }

  function close() {
    open = false;
    try {
      localStorage.setItem('lastSeenUpdateVersion', String(CURRENT_UPDATE_VERSION));
    } catch {
      /* Reading remains available without storage. */
    }
  }

  $effect(() => {
    if (request) {
      history = false;
      open = true;
    }
  });

  onMount(() => {
    if (!autoOpen) return;

    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    void afterPageReady().then(() => {
      if (stopped) return;
      timer = setInterval(() => {
        try {
          if (
            Number(localStorage.getItem('lastSeenUpdateVersion') ?? 0) >= CURRENT_UPDATE_VERSION
          ) {
            clearInterval(timer);
            return;
          }
        } catch {
          clearInterval(timer);
          return;
        }

        if (document.hidden || document.querySelector('dialog[open], [data-tour-overlay]')) return;
        open = true;
        clearInterval(timer);
      }, 1500);
    });

    return () => {
      stopped = true;
      clearInterval(timer);
      if (flurryTimer) clearTimeout(flurryTimer);
    };
  });
</script>

{#snippet releaseSections(categories: ChangeCategory[])}
  <div class="release-highlights">
    {#each categories as category}
      <section class="highlight">
        <header class="highlight-heading">
          <h3>
            <Icon
              name={category.icon ?? categoryIcons[category.category] ?? 'star'}
              size={15}
            />{category.label}
          </h3>
          {#if category.isNew}
            <small class="new-tag">New</small>
          {/if}
          {#if category.link}
            <span class="highlight-action">
              <Button
                href={category.link}
                size="sm"
                variant="ghost"
                icon="arrow-right"
                ariaLabel={'Open ' + category.label}
                title={'Open ' + category.label}
                onclick={close}
              />
            </span>
          {/if}
        </header>
        <ul>
          {#each category.items as item}
            <li>
              <span class="item-icon">
                <Icon
                  name={categoryIcons[category.category] ?? 'star'}
                  size={14}
                />
              </span>
              {#if item.link}
                <a
                  class="change-link"
                  href={item.link}
                  onclick={close}
                >
                  <span>{item.text}</span>
                  <Icon
                    name="arrow-right"
                    size={15}
                  />
                </a>
              {:else}
                <span class="change-text">{item.text}</span>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
{/snippet}
{#if open}
  <Dialog
    {open}
    title="What’s new"
    maxWidth={history ? '580px' : featuredCategories.length ? '1000px' : '1280px'}
    maxHeight="90dvh"
    mobileInset="16px"
    contentPadding="0"
    mobileContentPadding="0"
    onclose={close}
  >
    {#snippet headerIdentity(titleId)}
      <div
        class="release-header"
        data-nosnippet
        class:latest-header={!history}
        class:winter-header={!history && isWinterRelease}
      >
        <span
          id={titleId}
          class="sr-only"
        >
          What’s new
        </span>
        {#if history}
          <span class="header-icon">
            <Icon
              name="timeline"
              size={18}
            />
          </span>
          <h2>Previous updates</h2>
          <span class="header-meta">{updates.length - 1} releases</span>
        {:else}
          {#if latest.version}
            <span
              class="version-badge"
              title="uma.moe {latest.version}"
            >
              {latest.version}
            </span>
          {:else if isWinterRelease}
            <span
              class="winter-emblem"
              aria-hidden="true"
            >
              <span class="winter-emblem-mark"></span>
            </span>
          {/if}
          <div class="release-title">
            <h2>{latest.title}</h2>
            {#if latest.date}
              <time
                class="header-meta"
                datetime={latest.date}
              >
                {releaseDate(latest.date)}
              </time>
            {/if}
          </div>
        {/if}
      </div>
    {/snippet}
    <div
      class="release-content"
      data-nosnippet
    >
      {#if history}
        <div class="release-history">
          {#each updates.slice(1) as update, index}
            {#if update.date && (index === 0 || update.date.slice(0, 4) !== updates[index]?.date?.slice(0, 4))}
              <h3 class="history-year">
                {update.date.slice(0, 4)}
              </h3>
            {/if}
            <details name="release-history">
              <summary>
                {#if update.date}
                  <time
                    class="history-date"
                    datetime={update.date}
                    aria-label={releaseDate(update.date)}
                  >
                    <span>
                      {new Date(`${update.date}T12:00:00`).toLocaleDateString('en', {
                        month: 'short'
                      })}
                    </span>
                    <b>{Number(update.date.slice(8))}</b>
                  </time>
                {/if}
                <div class="history-title">
                  <strong>{update.title}</strong>
                  <span>
                    {update.categories.reduce(
                      (count, category) => count + category.items.length,
                      0
                    )} changes
                  </span>
                </div>
                <span class="disclosure">
                  <Icon
                    name="chevron"
                    size={16}
                  />
                </span>
              </summary>
              {@render releaseSections(update.categories)}
            </details>
          {/each}
        </div>
      {:else}
        <div
          class="latest-release"
          class:winter-release={isWinterRelease}
        >
          {#if isWinterRelease}
            <div
              class="winter-banner"
              class:flurry={flurryActive}
            >
              <div
                class="winter-lights"
                aria-hidden="true"
              >
                <svg
                  class="winter-wire"
                  viewBox="0 0 600 18"
                  preserveAspectRatio="none"
                >
                  <path d="M0 1 Q75 14 150 2 Q225 14 300 2 Q375 14 450 2 Q525 14 600 1" />
                </svg>
                {#each WINTER_BULBS as color, index}
                  <span
                    class="winter-bulb"
                    style:--bulb={color}
                    style:--delay="{(index * 0.27) % 1.8}s"
                  ></span>
                {/each}
              </div>
              <div
                class="winter-snowflakes"
                aria-hidden="true"
              >
                {#each WINTER_FLAKES as flake}
                  <span
                    style:left="{flake.left}%"
                    style:width="{flake.size}px"
                    style:height="{flake.size}px"
                    style:animation-duration="{flake.dur}s"
                    style:animation-delay="{flake.delay}s"
                  ></span>
                {/each}
              </div>
              <div class="winter-banner-body">
                <div class="winter-banner-copy">
                  <span class="winter-kicker">
                    <Icon
                      name="snowflake"
                      size={13}
                    />
                    Happy Holidays, Trainer
                  </span>
                  {#if latest.summary}
                    <p class="release-summary">{latest.summary}</p>
                  {/if}
                  <div class="winter-banner-controls">
                    <Button
                      size="sm"
                      variant={$christmasTheme ? 'primary' : 'secondary'}
                      icon="snowflake"
                      ariaPressed={$christmasTheme}
                      onclick={toggleChristmasTheme}
                    >
                      Christmas theme: {$christmasTheme ? 'On' : 'Off'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="star"
                      onclick={celebrateWinter}
                    >
                      {cheerCount > 0 ? 'More snow!' : 'Let it snow'}
                    </Button>
                  </div>
                </div>
                <button
                  type="button"
                  class="winter-banner-art"
                  aria-label="Tap Snow-Uma and holiday gift for a winter flurry"
                  title="Tap for a winter flurry!"
                  onclick={celebrateWinter}
                >
                  <img
                    src="/snow-uma.webp"
                    alt=""
                    width="64"
                    height="86"
                    class="banner-uma"
                    draggable="false"
                    decoding="async"
                  />
                  <img
                    src="/christmas-gift-1.webp"
                    alt=""
                    width="48"
                    height="52"
                    class="banner-gift"
                    draggable="false"
                    decoding="async"
                  />
                </button>
              </div>
              <svg
                class="winter-snowbank"
                viewBox="0 0 600 26"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  class="snowbank-rim"
                  d="M0 15 Q90 3 195 14 T415 11 T600 15 L600 26 L0 26 Z"
                />
                <path
                  class="snowbank-fill"
                  d="M0 19 Q95 8 200 18 T420 15 T600 19 L600 26 L0 26 Z"
                />
              </svg>
            </div>
          {:else if latest.summary}
            <p class="release-summary">{latest.summary}</p>
          {/if}
          {#if featuredCategories.length}
            <ReleaseTour
              categories={featuredCategories}
              onexplore={close}
            />
          {:else}
            {@render releaseSections(latest.categories)}
          {/if}
        </div>
      {/if}
    </div>
    {#snippet actions()}
      <div class="release-actions">
        <Button
          size="sm"
          variant="ghost"
          icon={history ? 'arrow-left' : undefined}
          onclick={() => (history = !history)}
        >
          {history ? 'Latest release' : 'Previous updates'}
        </Button>
        <Button
          href="https://discord.uma.moe/"
          target="_blank"
          size="sm"
          variant="ghost"
          icon="discord"
          title="Report a bug or share feedback on Discord"
        >
          Feedback
        </Button>
        <span class="footer-spacer"></span>
        <Button
          size="sm"
          onclick={close}
        >
          Got it
        </Button>
      </div>
    {/snippet}
  </Dialog>
{/if}

<style>
  @import './update-notification.css';
</style>
