<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Pagination from '@/components/navigation/Pagination.svelte';
  import type { AwardBoard } from '@/routes/ranking-links';
  import type { CharacterNames } from '@/lib/game-data/characters';
  import { fetchStandings, pageSize } from './record-boards';
  import RecordStandings from './RecordStandings.svelte';

  interface Props {
    board: AwardBoard;
    names: Promise<CharacterNames | null> | null;
    page: number;
    onpage: (page: number) => void;
  }

  let { board, names, page, onpage }: Props = $props();

  let start: HTMLDivElement;
  let attempt = $state(0);
  const result = $derived.by(() => {
    attempt;
    return fetchStandings({ board }, page, getAbortSignal());
  });

  function paginate(next: number) {
    onpage(next);
    start.scrollIntoView({ block: 'start' });
  }
</script>

<div
  class="board"
  bind:this={start}
>
  <Card padding="sm">
    {#await result}
      <Spinner
        centered
        label="Loading rankings"
      />
    {:then rows}
      {@const total = rows[0]?.total ?? 0}
      {#if !rows.length}
        <EmptyState
          icon="trophy"
          title="No ranked trainers"
          description="No public records in this category yet."
        >
          {#snippet actions()}
            {#if page > 1}
              <Button
                size="sm"
                onclick={() => paginate(1)}
              >
                First page
              </Button>
            {/if}
          {/snippet}
        </EmptyState>
      {:else}
        <RecordStandings
          {rows}
          {board}
          {names}
        />
        {#if total > pageSize}
          <Pagination
            {page}
            pages={Math.ceil(total / pageSize)}
            {total}
            {pageSize}
            jump
            onchange={paginate}
          />
        {/if}
      {/if}
    {:catch}
      <EmptyState
        icon="warning"
        title="Rankings unavailable"
      >
        {#snippet actions()}
          <Button
            size="sm"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        {/snippet}
      </EmptyState>
    {/await}
  </Card>
</div>

<style>
  @import './record-boards.css';
</style>
