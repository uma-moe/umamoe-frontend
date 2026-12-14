<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Icon from '@/components/Icon.svelte';
  import { recordsRepository } from '../records/records-repository';
  import RecordError from '../records/RecordError.svelte';
  import { sectionLinks } from '../records/profile-navigation';
  import { recordsByKind } from './catalog';
  import AwardCatalog from './AwardCatalog.svelte';

  interface Props {
    accountId: string;
    section: 'achievements' | 'titles' | 'missions';
    characters: ReadonlyMap<number, CharacterData>;
    visibility: Snippet;
  }

  let { accountId, section, characters, visibility }: Props = $props();
  let retry = $state(0);
  const categories = {
    achievements: { kind: 'trophy', icon: 'trophy' },
    titles: { kind: 'title', icon: 'star' },
    missions: { kind: 'mission', icon: 'flag' }
  } as const;
  const links = $derived(sectionLinks(accountId, 'awards'));
  const request = $derived.by(() => {
    retry;
    return recordsRepository.catalog(accountId).then((records) => ({
      catalog: records.catalog,
      achievements: recordsByKind(records, 'trophy'),
      titles: recordsByKind(records, 'title'),
      missions: recordsByKind(records, 'mission')
    }));
  });
</script>

<header>
  <h2>Collection catalog</h2>
  <Button
    size="sm"
    variant="ghost"
    icon="trophy"
    href="/rankings/achievements"
  >
    Rankings
  </Button>
  {@render visibility()}
</header>
{#await request}
  <Spinner
    centered
    label="Loading trainer progress"
  />
{:then progress}
  <nav aria-label="Record categories">
    {#each links as link (link.id)}
      {#if link.id === 'titles' || link.id === 'missions' || link.id === 'achievements'}
        {@const records = progress[link.id]}
        {@const completed = [...records.values()].filter((item) => item.complete).length}
        <a
          aria-label={link.label}
          href={link.href}
          aria-current={section === link.id ? 'page' : undefined}
        >
          <span class="symbol">
            <Icon
              name={categories[link.id].icon}
              size={16}
            />
          </span>
          {link.label}
          {#if records.size}<span
              class="count"
              title={link.id === 'missions' ? 'All-time mission completions' : undefined}
            >
              {completed.toLocaleString('en-US')}
            </span>{/if}
        </a>
      {/if}
    {/each}
  </nav>
  {#key section}<AwardCatalog
      {accountId}
      kind={categories[section].kind}
      records={progress[section]}
      catalog={progress.catalog}
      {characters}
    />{/key}
{:catch error}
  <RecordError
    {error}
    retry={() => retry++}
  />
{/await}

<style>
  @import './profile-awards.css';
</style>
