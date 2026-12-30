<script lang="ts">
  import Icon from '../Icon.svelte';
  import { hoverIntentPreload } from '@/routes/hover-preload';
  import Spinner from '../feedback/Spinner.svelte';
  import Artwork from '../game/Artwork.svelte';
  import RankBadge from '../game/RankBadge.svelte';

  interface Stat {
    label: string;
    mobileLabel?: string;
    value: string;
    mobileValue?: string;
    mobileHidden?: boolean;
    emphasized?: boolean;
    positive?: boolean;
    /** Rating whose rank icon stands beside the value. */
    rankScore?: number;
  }

  interface RankedUma {
    name: string;
    outfit?: string;
    image: string;
  }

  interface Props {
    rank: number;
    name: string;
    /** Marks a trainer who hides their profile. `name` then says so instead of naming them. */
    isPrivate?: boolean;
    group?: string;
    groupHref?: string;
    meta?: string;
    /** The uma this entry ranks, shown beside her trainer. */
    uma?: RankedUma;
    trend?: number;
    stats: Stat[];
    href?: string;
    onclick?: () => void;
    /** The details that `onclick` opens are still loading. */
    opening?: boolean;
  }

  let {
    rank,
    name,
    isPrivate = false,
    group,
    groupHref,
    meta,
    uma,
    trend = 0,
    stats,
    href,
    onclick,
    opening = false
  }: Props = $props();
</script>

<div class="leader-container">
  <article
    class="leader-row"
    class:top-first={rank === 1}
    class:top-third={rank === 3}
    class:with-uma={uma}
    class:clickable={onclick}
  >
    <div class="rank">
      <strong>#{rank}</strong>
      {#if trend !== 0}
        <span
          class:positive={trend > 0}
          class:negative={trend < 0}
        >
          <Icon
            name="chevron"
            size={12}
          />{Math.abs(trend)}
        </span>
      {/if}
    </div>
    <div class="identity">
      {#if href}
        <a {href}>{name}</a>
      {:else if isPrivate}
        <strong
          class="private"
          title="This trainer keeps their profile private."
        >
          <Icon
            name="eye-off"
            size={14}
          />{name}
        </strong>
      {:else}
        <strong>{name}</strong>
      {/if}
      {#if group}
        <span>
          {#if groupHref}
            <a
              class="group-link"
              href={groupHref}
              use:hoverIntentPreload
            >
              <Icon
                name="community"
                size={12}
              />{group}
            </a>
          {:else}
            <Icon
              name="community"
              size={12}
            />{group}
          {/if}
        </span>
      {/if}
      {#if meta}
        <small>{meta}</small>
      {/if}
    </div>
    {#if uma}
      <div
        class="uma"
        title={uma.outfit ? `${uma.name}, ${uma.outfit}` : uma.name}
      >
        <Artwork
          src={uma.image}
          alt=""
          size="sm"
          shape="circle"
        />
        <span class="uma-copy">
          <strong>{uma.name}</strong>
          {#if uma.outfit}
            <small>{uma.outfit}</small>
          {/if}
        </span>
      </div>
    {/if}
    <dl>
      {#each stats as stat}
        <div
          class:mobile-hidden={stat.mobileHidden}
          class:emphasized={stat.emphasized}
          class:positive={stat.positive}
          class:rated={stat.rankScore !== undefined}
        >
          <dt>
            {#if stat.mobileLabel}
              <span class="full-value">{stat.label}</span>
              <span class="mobile-value">{stat.mobileLabel}</span>
            {:else}
              {stat.label}
            {/if}
          </dt>
          <dd class:muted={stat.value === '-'}>
            {#if stat.rankScore !== undefined}
              <RankBadge
                score={stat.rankScore}
                size="md"
              />
            {/if}
            <span class="full-value">{stat.value}</span>
            {#if stat.mobileValue !== undefined}
              <span class="mobile-value">
                {stat.mobileValue}
              </span>
            {/if}
          </dd>
        </div>
      {/each}
    </dl>
    {#if onclick}
      <button
        type="button"
        aria-label={uma ? `Open ${uma.name} of ${name}` : `Open ${name}`}
        aria-busy={opening}
        disabled={opening}
        {onclick}
      >
        {#if opening}
          <Spinner size={17} />
        {:else}
          <Icon
            name="chevron"
            size={17}
          />
        {/if}
      </button>
    {/if}
  </article>
</div>

<style>
  .leader-container {
    min-width: 0;
    container: leader-row / inline-size;
  }
  .group-link {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: inherit;
    text-decoration: none;
  }
  .group-link:hover {
    text-decoration: underline;
  }
  .mobile-value {
    display: none;
  }
  @media (max-width: 768px) {
    :is(dt, dd):has(.mobile-value) .full-value {
      display: none;
    }
    .mobile-value {
      display: inline;
    }
  }
  .leader-row {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border-subtle);
    border-radius: 10px;
    background: var(--surface-1);
    transition:
      background 0.2s,
      border-color 0.2s,
      transform 0.2s;
  }
  .leader-row:hover {
    border-color: var(--border-primary);
    background: var(--surface-2);
    transform: translateY(-1px);
  }
  .leader-row.top-first {
    background: linear-gradient(135deg, rgb(255 215 0/0.08), rgb(255 215 0/0.02));
    border-color: rgb(255 215 0/0.3);
  }
  .leader-row.top-first:hover {
    border-color: rgb(255 215 0/0.5);
  }
  .leader-row.top-third {
    background: linear-gradient(135deg, rgb(205 127 50/0.07), rgb(205 127 50/0.02));
    border-color: rgb(205 127 50/0.25);
  }
  .leader-row.top-third:hover {
    border-color: rgb(205 127 50/0.45);
  }
  .rank {
    width: 72px;
    flex-shrink: 0;
    text-align: center;
  }
  .rank > strong {
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--text-secondary);
    white-space: nowrap;
  }
  .top-first .rank > strong {
    color: #ffd700;
    font-size: 1.5rem;
  }
  .top-third .rank > strong {
    color: #cd7f32;
    font-size: 1.25rem;
  }
  .rank span {
    display: inline-flex;
    align-items: center;
    color: var(--color-text-subtle);
    font-size: 9px;
  }
  .rank span.positive {
    color: var(--accent-secondary);
  }
  .rank span.positive :global(svg) {
    transform: rotate(-90deg);
  }
  .rank span.negative {
    color: var(--accent-error);
  }
  .rank span.negative :global(svg) {
    transform: rotate(90deg);
  }
  /* The button covers the whole row, and the club link stays above it. */
  .clickable {
    position: relative;
  }
  .clickable > button::after {
    position: absolute;
    inset: 0;
    content: '';
  }
  .clickable .group-link {
    position: relative;
    z-index: 1;
  }
  .clickable > button > :global(svg) {
    transform: rotate(-90deg);
  }
  /* Keeps the columns in line with rows that have the button. */
  .with-uma:not(.clickable) dl {
    margin-right: calc(36px + 1rem);
  }
  .uma {
    width: 190px;
    min-width: 0;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .uma-copy {
    min-width: 0;
    display: grid;
    gap: 1px;
  }
  .uma-copy strong,
  .uma-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .uma-copy strong {
    font-size: 0.875rem;
    font-weight: 600;
  }
  .uma-copy small {
    color: var(--color-text-subtle);
    font-size: 0.6875rem;
  }
  .rated {
    flex: 1.4 0 102px;
  }
  .rated dd {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: visible;
  }
  /* As tall as the uma's portrait: centered on label and value without making the row taller. */
  .rated :global(.rank--md) {
    position: relative;
    top: -8px;
    width: 40px;
    height: 40px;
    margin-block: -10px;
  }
  .identity {
    min-width: 0;
    width: 200px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .identity > strong,
  .identity > a {
    overflow: hidden;
    color: var(--text-primary);
    font-size: 0.9375rem;
    font-weight: 600;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .identity > .private {
    max-width: 100%;
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px 3px 7px;
    border: 1px dashed var(--color-text-subtle);
    border-radius: 999px;
    color: var(--color-text-subtle);
    font-size: 0.8125rem;
    font-weight: 500;
  }
  .identity span {
    display: flex;
    align-items: center;
    gap: 3px;
    color: rgb(100 181 246/0.7);
    font-size: 0.6875rem;
  }
  .identity small {
    overflow: hidden;
    color: var(--color-text-subtle);
    font-size: 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  dl {
    min-width: 0;
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: 0;
  }
  dl div {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }
  dt {
    color: var(--text-disabled);
    font-size: 0.625rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    white-space: nowrap;
  }
  dd {
    max-width: 100%;
    margin: 0;
    overflow: hidden;
    font-size: 0.9375rem;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  dd.muted {
    color: var(--text-disabled);
  }
  .emphasized dt {
    color: rgb(255 183 77/0.6);
  }
  .emphasized dd {
    color: var(--accent-warning);
  }
  .positive dd {
    color: #66bb6a;
  }
  /* Beside an uma, narrower rows take the short labels first and then a second line. */
  @container leader-row (max-width: 1240px) {
    .with-uma dt:has(.mobile-value) .full-value {
      display: none;
    }
    .with-uma dt .mobile-value {
      display: inline;
    }
  }
  @container leader-row (max-width: 1080px) {
    .with-uma {
      flex-wrap: wrap;
      row-gap: 0.5rem;
    }
    .with-uma .identity {
      flex: 1;
    }
    .with-uma dl,
    .with-uma:not(.clickable) dl {
      order: 1;
      flex-basis: 100%;
      margin-right: 0;
    }
  }
  article > button {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text-subtle);
    cursor: pointer;
  }
  @media (max-width: 768px) {
    .leader-row {
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.75rem;
    }
    .rank {
      width: auto;
      min-width: 32px;
    }
    .rank > strong {
      font-size: 0.875rem;
    }
    .identity {
      width: auto;
      flex: 1;
    }
    .identity > strong,
    .identity > a {
      font-size: 0.875rem;
    }
    .identity span:has(.group-link),
    .identity small {
      display: none;
    }
    dl {
      width: 100%;
      justify-content: space-between;
      gap: 0.25rem;
    }
    .with-uma .identity {
      min-width: 0;
    }
    .uma {
      width: auto;
      max-width: 48%;
      gap: 6px;
    }
    .uma-copy strong {
      font-size: 0.75rem;
    }
    .uma-copy small {
      display: none;
    }
    .uma :global(.art) {
      width: 28px;
      height: 28px;
    }
    .with-uma dl,
    .with-uma:not(.clickable) dl {
      flex-basis: 100%;
      margin-right: 0;
    }
    .rated {
      flex-basis: 66px;
    }
    .rated dd {
      gap: 3px;
    }
    .rated :global(.rank--md) {
      top: -5px;
      width: 26px;
      height: 26px;
      margin-block: -6px;
    }
    /* The row itself is the touch target. */
    .clickable > button {
      position: absolute;
      inset: 0;
      width: auto;
      height: auto;
    }
    .clickable > button > :global(*) {
      display: none;
    }
    dl .mobile-hidden {
      display: none;
    }
    dt {
      font-size: 0.5rem;
      letter-spacing: 0;
    }
    dd {
      font-size: 0.6875rem;
    }
    article > button {
      min-width: var(--touch-target);
      min-height: var(--touch-target);
    }
  }
</style>
