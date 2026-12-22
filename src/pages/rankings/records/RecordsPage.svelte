<script lang="ts">
  import AppPage from '@/layouts/AppPage.svelte';
  import { loadCharacterNames } from '@/lib/game-data/characters';
  import AwardCatalog from '@/pages/profile/awards/AwardCatalog.svelte';
  import { awardBoard } from '@/routes/ranking-links';
  import { router } from '@/routes/router';
  import RankingsNavigation from '../RankingsNavigation.svelte';
  import BoardResults from './BoardResults.svelte';
  import { boardPage } from './record-boards';

  const browsing = $derived(router.route.search.view === 'catalog');
  const board = $derived(awardBoard(router.route.search.category));
  const page = $derived(boardPage(router.route.search.page));

  const names = $derived.by(() => {
    return !browsing && board === 'completionists' ? loadCharacterNames().catch(() => null) : null;
  });

  function paginate(next: number) {
    const search = new URLSearchParams();
    if (board !== 'awards') search.set('category', board);
    if (next > 1) search.set('page', String(next));

    void router.navigate('/rankings/achievements', {
      search: search.size ? '?' + search.toString() : '',
      replace: true
    });
  }
</script>

<svelte:head>
  <title>{browsing ? 'Collection catalog' : 'Trainer Rankings'} / uma.moe</title>
</svelte:head>

<AppPage
  routeId="rankings"
  title={browsing ? 'Collection catalog' : 'Trainer Rankings'}
  width="wide"
  compactHeading
>
  {#snippet actions()}
    <RankingsNavigation current={browsing ? 'catalog' : board} />
  {/snippet}
  {#if browsing}
    <AwardCatalog />
  {:else}
    {#if board === 'completionists'}
      <p>Win every G1, G2 and G3 trophy with the same trainee to earn her Completionist title.</p>
    {/if}
    <BoardResults
      {board}
      {names}
      {page}
      onpage={paginate}
    />
  {/if}
</AppPage>

<style>
  p {
    margin: 0;
    color: var(--text-secondary);
    font-size: var(--font-sm);
  }
</style>
