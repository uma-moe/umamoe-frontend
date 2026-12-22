<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { recordsRepository } from '../records/records-repository';
  import RecordError from '../records/RecordError.svelte';
  import { completionistWins, recordsByKind } from './catalog';
  import AwardCatalog from './AwardCatalog.svelte';

  interface Props {
    accountId: string;
    section: 'achievements' | 'titles' | 'missions';
    characters: ReadonlyMap<number, CharacterData>;
  }

  let { accountId, section, characters }: Props = $props();
  let retry = $state(0);
  const categories = { achievements: 'trophy', titles: 'title', missions: 'mission' } as const;
  const request = $derived.by(() => {
    retry;
    return recordsRepository.catalog(accountId).then((records) => {
      const achievements = recordsByKind(records, 'trophy');
      return {
        catalog: records.catalog,
        achievements,
        titles: recordsByKind(records, 'title'),
        missions: recordsByKind(records, 'mission'),
        wins: completionistWins(records.catalog, achievements)
      };
    });
  });
</script>

{#await request}
  <Spinner
    centered
    label="Loading trainer progress"
  />
{:then progress}
  {#key section}
    <AwardCatalog
      {accountId}
      kind={categories[section]}
      records={progress[section]}
      wins={progress.wins}
      catalog={progress.catalog}
      {characters}
    />
  {/key}
{:catch error}
  <RecordError
    {error}
    retry={() => retry++}
  />
{/await}
