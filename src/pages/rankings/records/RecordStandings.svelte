<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import PlacementBadge from '@/components/game/PlacementBadge.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { AwardBoard } from '@/routes/ranking-links';
  import type { CharacterNames } from '@/lib/game-data/characters';
  import { scoreDifference, type Standing } from './record-boards';
  import CompletionistLineup from './CompletionistLineup.svelte';

  interface Props {
    rows: Standing[];
    board: AwardBoard;
    names: Promise<CharacterNames | null> | null;
  }

  let { rows, board, names }: Props = $props();

  const reference = $derived(rows[0]);
</script>

{#snippet trainer(row: Standing)}
  {@const name = row.name ?? 'Anonymous'}
  {@const awards = board === 'titles' ? '/titles' : '/achievements'}
  {@const destination = board === 'completionists' ? '' : awards}
  {#if row.account}
    <a
      href={'/profile/' + row.account + destination}
      title={board === 'completionists' ? 'View profile for ' + name : name}
    >
      {name}
    </a>
  {:else}
    <span
      class="anonymous"
      title={name}
    >
      {name}
    </span>
  {/if}
{/snippet}

{#snippet rules()}
  <InspectPopover label="How rankings work">
    {#snippet trigger()}
      <InfoIcon />
    {/snippet}
    <div class="explanation">
      {#if board === 'completionists'}
        <b>Completionist titles</b>
        <p>
          Win every G1, G2 and G3 trophy with the same trainee to earn her Completionist title. Each
          trainee counts once across all outfits.
        </p>
      {:else}
        <b>Titles and trophies</b>
        <p>
          Each distinct award counts once. Bars compare the selected category with the highest count
          on this page.
        </p>
      {/if}
      <p>Ties share a rank. The gap is relative to the first result on this page.</p>
      <p>Only verified profiles show names.</p>
      <Button
        variant="secondary"
        size="sm"
        href="/settings"
      >
        Link your trainer
      </Button>
    </div>
  </InspectPopover>
{/snippet}

{#snippet countCell(row: Standing, kind: 'titles' | 'trophies')}
  {@const count = row[kind]}
  <div
    role="cell"
    class="count"
    class:primary={board === kind}
  >
    {#if count == null}
      -
    {:else if row.account && board !== kind}
      <a
        aria-label={count.toLocaleString('en-US') + ' ' + kind + ' / ' + (row.name ?? 'Trainer')}
        title={'Open ' + (row.name ?? 'trainer') + ' / ' + kind}
        href={'/profile/' + row.account + (kind === 'titles' ? '/titles' : '/achievements')}
      >
        {count.toLocaleString('en-US')}
      </a>
    {:else}
      {count.toLocaleString('en-US')}
    {/if}
  </div>
{/snippet}

{#snippet awards(row: Standing, max: number)}
  {@render countCell(row, 'titles')}
  {@render countCell(row, 'trophies')}
  <div
    class="award-progress"
    role="cell"
  >
    {#if board === 'awards' && (row.titles == null || row.trophies == null)}
      -
    {:else}
      <span
        class="track"
        aria-hidden="true"
      >
        {#if max > 0}
          {#if board !== 'trophies' && row.titles != null}
            <span
              class="titles"
              style:width={(row.titles * 100) / max + '%'}
            ></span>
          {/if}
          {#if board !== 'titles' && row.trophies != null}
            <span
              class="trophies"
              style:width={(row.trophies * 100) / max + '%'}
            ></span>
          {/if}
        {/if}
      </span>
      <span class="sr-only">
        {row.score.toLocaleString('en-US')} of {max.toLocaleString('en-US')} on this page
      </span>
    {/if}
  </div>
  <div
    role="cell"
    class:primary={board === 'awards'}
  >
    {row.titles == null || row.trophies == null
      ? '-'
      : (row.titles + row.trophies).toLocaleString('en-US')}
  </div>
{/snippet}

{#if reference}
  <section
    class="standings parse-colors"
    class:completionists={board === 'completionists'}
    aria-label="Achievement rankings results"
  >
    <div
      role="table"
      aria-label="Achievement rankings"
    >
      <div
        class="table-top"
        role="presentation"
      >
        <div
          class="row head table-heading"
          role="row"
        >
          <span
            class="rank"
            role="columnheader"
            aria-label="Rank"
          >
            <span class="full">Rank</span>
            <span class="short">#</span>
          </span>
          <div
            role="columnheader"
            class="trainer"
          >
            <span>Trainer</span>
            <span class="total">({reference.total.toLocaleString('en-US')})</span>
            {@render rules()}
          </div>
          {#if board === 'completionists'}
            <span
              class="primary"
              role="columnheader"
              aria-label="Completionist titles"
            >
              <span class="full">Completionist titles</span>
              <span class="short">Titles</span>
            </span>
            <span
              class="lineup"
              role="columnheader"
            >
              Trainees
            </span>
          {:else}
            <span
              role="columnheader"
              class:primary={board === 'titles'}
            >
              <i class="titles"></i>
              Titles
            </span>
            <span
              role="columnheader"
              class:primary={board === 'trophies'}
            >
              <i class="trophies"></i>
              Trophies
            </span>
            <span
              role="columnheader"
              class="award-progress"
            >
              <span>{board === 'awards' ? 'Award mix' : 'Relative count'}</span>
            </span>
            <span
              role="columnheader"
              class:primary={board === 'awards'}
            >
              Total
            </span>
          {/if}
          <span
            role="columnheader"
            class="gap"
          >
            vs #{reference.rank}
          </span>
          {#if board === 'completionists'}
            <span
              role="columnheader"
              class="title-link"
              aria-label="Profile"
            >
              <span class="label">Profile</span>
            </span>
          {/if}
        </div>
      </div>
      {#each rows as row}
        <div
          class="row"
          role="row"
        >
          <div
            class="rank"
            role="cell"
          >
            {#if row.rank >= 1 && row.rank <= 3}
              <PlacementBadge placement={row.rank} />
            {:else}
              <span>{row.rank}</span>
            {/if}
          </div>
          <div
            class="trainer"
            role="cell"
          >
            {@render trainer(row)}
          </div>
          {#if board === 'completionists'}
            <div
              class="primary"
              role="cell"
            >
              {row.score.toLocaleString('en-US')}
            </div>
            <div
              class="lineup"
              role="cell"
            >
              {#if row.account && row.completed.length}
                <CompletionistLineup
                  trainees={row.completed}
                  {names}
                />
              {:else}
                <span class="anonymous">-</span>
              {/if}
            </div>
          {:else}
            {@render awards(row, reference.score)}
          {/if}
          <span
            role="cell"
            class="gap"
            class:ahead={row.score > reference.score}
          >
            {scoreDifference(row.score, reference.score)}
          </span>
          {#if board === 'completionists'}
            <div
              role="cell"
              class="title-link"
            >
              {#if row.account}
                <Button
                  size="sm"
                  variant="secondary"
                  href={'/profile/' + row.account + '/titles?q=Completionist&status=complete'}
                  ariaLabel={'View titles earned by ' + (row.name ?? 'trainer at rank ' + row.rank)}
                  icon="enter"
                  title="View earned Completionist titles"
                >
                  <span class="label">View titles</span>
                </Button>
              {:else}
                <span class="anonymous">-</span>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  @import '../../training/report/parse-colors.css';
  @import './record-standings.css';
  @import '@/components/data/table-heading.css';
</style>
