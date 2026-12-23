<script lang="ts">
  import AppPage from '@/layouts/AppPage.svelte';
  import { loadCharacterNames } from '@/lib/game-data/characters';
  import AwardCatalog from '@/pages/profile/awards/AwardCatalog.svelte';
  import type { Kind } from '@/pages/profile/awards/catalog';
  import { awardBoard, awardsPath } from '@/routes/ranking-links';
  import { router } from '@/routes/router';
  import RankingsNavigation from '../RankingsNavigation.svelte';
  import BoardResults from './BoardResults.svelte';
  import { boardPage } from './record-boards';

  const browsing = $derived(router.route.search.view === 'catalog');
  const board = $derived(awardBoard(router.route.search.category));
  const page = $derived(boardPage(router.route.search.page));

  const catalogKind = $derived.by<Kind>(() => {
    const kind = router.route.search.kind;
    if (kind === 'mission' || kind === 'trophy') return kind;

    return 'title';
  });

  const names = $derived.by(() => {
    return !browsing && board === 'completionists' ? loadCharacterNames().catch(() => null) : null;
  });

  function paginate(next: number) {
    const search = new URLSearchParams();
    if (board !== 'awards') search.set('category', board);
    if (next > 1) search.set('page', String(next));

    void router.navigate(awardsPath, {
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
    {#if browsing}
      <RankingsNavigation
        current="catalog"
        kind={catalogKind}
      />
    {:else}
      <RankingsNavigation current={board} />
    {/if}
  {/snippet}
  {#if browsing}
    {#key catalogKind}
      <AwardCatalog kind={catalogKind} />
    {/key}
  {:else}
    <BoardResults
      {board}
      {names}
      {page}
      onpage={paginate}
    />
  {/if}
</AppPage>
