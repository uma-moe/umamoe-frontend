<script lang="ts">
  import { recordsAccess } from '@/services/auth/auth-state';
  import { onDestroy } from 'svelte';
  import FeatureLink from '@/components/cards/FeatureLink.svelte';
  import LandingPage from '@/layouts/LandingPage.svelte';
  import { HOLIDAY_CHEERS, triggerBurstFromElement } from '@/layouts/christmas/christmas-burst';
  import { christmasTheme } from '@/stores/christmas';
  import pages from '@/config/seo-pages.json';

  let cheerIndex = $state(-1);
  let logoWiggling = $state(false);
  let wiggleTimer: ReturnType<typeof setTimeout> | undefined;
  let cheerTimer: ReturnType<typeof setTimeout> | undefined;

  const holidayCheer = $derived(
    cheerIndex >= 0 ? HOLIDAY_CHEERS[cheerIndex % HOLIDAY_CHEERS.length] : ''
  );

  function celebrateLogo(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement;
    cheerIndex = (cheerIndex + 1) % HOLIDAY_CHEERS.length;
    logoWiggling = true;
    triggerBurstFromElement(target, 26);

    if (wiggleTimer) clearTimeout(wiggleTimer);
    if (cheerTimer) clearTimeout(cheerTimer);

    wiggleTimer = setTimeout(() => {
      logoWiggling = false;
    }, 520);

    cheerTimer = setTimeout(() => {
      cheerIndex = -1;
    }, 3600);
  }

  onDestroy(() => {
    if (wiggleTimer) clearTimeout(wiggleTimer);
    if (cheerTimer) clearTimeout(cheerTimer);
  });

  const links = [
    {
      href: '/database',
      icon: 'database' as const,
      accent: 'primary',
      title: 'Database',
      description: 'Browse the Database'
    },
    {
      href: '/competitive/cm-data',
      icon: 'trophy' as const,
      accent: 'warning',
      title: 'CM Data',
      description: 'Umas and Skills per CM'
    },
    {
      href: '/competitive/race-analysis',
      icon: 'analysis' as const,
      accent: 'success',
      title: 'Race Analysis',
      description: 'Replay and Compare Races'
    },
    {
      href: '/training',
      icon: 'chart' as const,
      accent: 'primary',
      title: 'Training Logs',
      description: 'Compare turns and final builds'
    },
    {
      href: '/simulator/race',
      badgeHref: '/simulator',
      icon: 'stopwatch' as const,
      accent: 'primary',
      title: 'Simulator',
      description: 'Simulate Races, HP and Builds'
    },
    {
      href: '/tools',
      icon: 'tools' as const,
      accent: 'purple',
      title: 'Tools & Analytics',
      description: 'Calculators and Statistics'
    },
    {
      href: '/timeline',
      icon: 'timeline' as const,
      accent: 'pink',
      title: 'Timeline',
      description: 'Estimated Release Dates'
    },
    {
      href: '/circles',
      icon: 'community' as const,
      accent: 'secondary',
      title: 'Clubs',
      description: 'Clubs and Fan Progression'
    },
    {
      href: '/rankings',
      icon: 'rankings' as const,
      accent: 'warning',
      title: 'Rankings',
      description: 'Fans, training runs and achievements'
    }
  ];
</script>

<svelte:head><title>{pages['/'].title}</title></svelte:head>
<LandingPage
  routeId="home"
  title="uma.moe"
  description="Umamusume resource hub for the global version"
>
  {#snippet heading()}
    <div class="hero-brand-wrap">
      <div class="hero-branding">
        <div class="hero-logo">
          {#if $christmasTheme}
            <button
              type="button"
              class="hero-christmas-logo"
              class:wiggling={logoWiggling}
              aria-label="uma.moe festive logo, click for snow sparkles"
              title="Click for holiday sparkles!"
              onclick={celebrateLogo}
            >
              <span
                class="christmas-logo-mark"
                aria-hidden="true"
              ></span>
            </button>
          {:else}
            <img
              src="/logo.webp"
              alt="uma.moe"
              width="150"
              height="150"
            />
          {/if}
        </div>
        <h1 class="brand-name">uma.moe</h1>
      </div>
      {#if $christmasTheme && holidayCheer}
        <p
          class="holiday-cheer"
          role="status"
          aria-live="polite"
        >
          {holidayCheer}
        </p>
      {/if}
    </div>
  {/snippet}
  {#each links as link}
    {#if link.href !== '/training' || $recordsAccess}
      <FeatureLink
        {...link}
        description={link.href === '/rankings' && !$recordsAccess
          ? 'Trainer fan rankings'
          : link.description}
      />
    {/if}
  {/each}
</LandingPage>

<style>
  .hero-brand-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .hero-branding {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2rem;
    margin-bottom: 1rem;
  }
  .hero-logo {
    position: relative;
    width: 150px;
    height: 150px;
    display: grid;
    place-items: center;
  }
  .hero-logo img,
  .hero-christmas-logo {
    width: 150px;
    height: 150px;
    object-fit: contain;
    border-radius: 50%;
    filter: drop-shadow(0 4px 10px rgb(0 0 0 / 0.3));
  }
  .hero-christmas-logo {
    position: relative;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: radial-gradient(circle, rgb(255 224 146 / 0.16) 0%, transparent 68%);
    cursor: pointer;
  }
  .hero-christmas-logo .christmas-logo-mark {
    width: 100%;
    height: 100%;
    background: var(--gradient-logo);
    -webkit-mask-image: url('/crimmas.webp');
    mask-image: url('/crimmas.webp');
    -webkit-mask-size: contain;
    mask-size: contain;
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    transition: transform 200ms ease;
  }
  .hero-christmas-logo:hover .christmas-logo-mark {
    transform: scale(1.07) rotate(-3deg);
  }
  .hero-christmas-logo.wiggling .christmas-logo-mark {
    animation: festive-wiggle 500ms cubic-bezier(0.22, 1.4, 0.36, 1) !important;
  }
  .holiday-cheer {
    position: absolute;
    top: calc(100% - 6px);
    z-index: 4;
    margin: 0;
    padding: 0.38rem 0.95rem;
    border: 1px solid rgb(255 216 128 / 0.48);
    border-radius: var(--radius-pill);
    background: var(--dialog-surface-bg);
    color: var(--text-primary);
    font-size: var(--font-sm);
    font-weight: 600;
    white-space: nowrap;
    box-shadow: 0 8px 22px rgb(4 12 28 / 0.38);
    animation: cheer-pop 220ms ease-out;
  }
  :global([data-theme='light']) .holiday-cheer {
    border-color: rgb(201 42 62 / 0.32);
    box-shadow: 0 8px 20px rgb(32 62 104 / 0.14);
  }
  .brand-name {
    margin: 0;
    background: var(--gradient-heading);
    background-clip: text;
    color: transparent;
    font-size: clamp(3rem, 8vw, 6rem);
    font-weight: 800;
    line-height: 1.1;
  }
  @media (prefers-reduced-motion: no-preference) {
    .hero-logo img,
    .hero-christmas-logo .christmas-logo-mark {
      animation: gentle-pulse 4s ease-in-out infinite;
    }
  }
  @keyframes festive-wiggle {
    0% {
      transform: scale(1) rotate(0deg);
    }
    25% {
      transform: scale(1.12) rotate(-10deg);
    }
    55% {
      transform: scale(1.04) rotate(8deg);
    }
    80% {
      transform: scale(1.06) rotate(-4deg);
    }
    100% {
      transform: scale(1) rotate(0deg);
    }
  }
  @keyframes cheer-pop {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.95);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @keyframes gentle-pulse {
    0%,
    100% {
      transform: scale(1);
    }
    50% {
      transform: translateY(-0.5rem) scale(1.05);
    }
  }
  @media (min-width: 769px) and (max-height: 1000px) {
    .hero-branding {
      margin-bottom: 0.75rem;
    }
    .hero-logo,
    .hero-logo img,
    .hero-christmas-logo {
      width: clamp(72px, 10dvh, 100px);
      height: clamp(72px, 10dvh, 100px);
    }
    .brand-name {
      font-size: clamp(3rem, 8vw, 4rem);
    }
  }
  @media (max-width: 768px) {
    .hero-branding {
      gap: 12px;
      margin-bottom: 8px;
    }
    .hero-logo,
    .hero-logo img,
    .hero-christmas-logo {
      width: 56px;
      height: 56px;
    }
    .brand-name {
      font-size: 2rem;
    }
  }
</style>
