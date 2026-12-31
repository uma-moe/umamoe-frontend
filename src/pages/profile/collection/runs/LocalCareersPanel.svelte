<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { scenarioLogo, umaPortrait } from '@/lib/game-assets/art-links';
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { uploadLocalCareer } from '@/pages/companion/connection/umapyon-uploads-client';
  import {
    localCareersHeading,
    localCareerStatusLabel,
    type LocalCareerDiffItem
  } from './local-careers';

  type UploadRowState =
    { kind: 'uploading' } | { kind: 'queued'; label: string } | { kind: 'error'; message: string };

  interface Props {
    items: readonly LocalCareerDiffItem[];
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    origin?: string;
    fetcher?: typeof fetch;
    onUploaded?: () => void;
  }

  let { items, accountId, characters, origin, fetcher, onUploaded }: Props = $props();

  let expanded = $state(false);
  let uploadingAll = $state(false);
  const rowStates = new SvelteMap<string, UploadRowState>();

  $effect(() => {
    accountId;
    rowStates.clear();
  });

  const heading = $derived(localCareersHeading(items));
  const pendingItems = $derived(
    items.filter((item) => {
      const state = rowStates.get(item.entry.dir_name);
      return state?.kind !== 'queued' && state?.kind !== 'uploading';
    })
  );

  function traineeName(cardId: number): string {
    if (cardId <= 0) return 'Unknown trainee';
    return characters.get(cardId)?.name ?? `Trainee #${cardId}`;
  }

  function formatScenario(scenarioId: number): string {
    if (scenarioId <= 0) return '-';
    return scenarioLabel(scenarioId) ?? `Scenario #${scenarioId}`;
  }

  function formatTurns(item: LocalCareerDiffItem): string {
    const turns = item.entry.turn_count;
    if (turns > 0) return `${turns} turns`;
    if (item.entry.last_turn > 0) return `Turn ${item.entry.last_turn}`;
    return '-';
  }

  async function uploadItem(item: LocalCareerDiffItem, notifyAfter = true): Promise<boolean> {
    const dirName = item.entry.dir_name;
    const existing = rowStates.get(dirName);
    if (existing?.kind === 'uploading' || existing?.kind === 'queued') return false;

    rowStates.set(dirName, { kind: 'uploading' });
    try {
      const result = await uploadLocalCareer(dirName, accountId, { origin, fetcher });
      rowStates.set(dirName, {
        kind: 'queued',
        label: result.queued ? 'Queued' : 'Uploaded'
      });
      if (notifyAfter) onUploaded?.();
      return true;
    } catch (reason: unknown) {
      rowStates.set(dirName, {
        kind: 'error',
        message: reason instanceof Error ? reason.message : 'Upload failed.'
      });
      return false;
    }
  }

  async function uploadAll(): Promise<void> {
    if (uploadingAll || pendingItems.length === 0) return;

    uploadingAll = true;
    let uploadedAny = false;
    let failedAny = false;
    try {
      for (const item of [...pendingItems]) {
        const succeeded = await uploadItem(item, false);
        if (succeeded) uploadedAny = true;
        else failedAny = true;
      }
      if (failedAny) expanded = true;
      if (uploadedAny) onUploaded?.();
    } finally {
      uploadingAll = false;
    }
  }
</script>

{#if items.length > 0}
  <Card padding="sm">
    <section
      class="local-careers"
      aria-label="Local archived careers"
    >
      <header class="local-careers-head">
        <strong class="local-careers-title">{heading}</strong>
        <div class="local-careers-actions">
          <Button
            variant="secondary"
            size="sm"
            ariaExpanded={expanded}
            ariaControls="local-careers-list"
            onclick={() => (expanded = !expanded)}
          >
            {expanded ? 'Hide' : 'Review'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon="upload"
            loading={uploadingAll}
            disabled={uploadingAll || pendingItems.length === 0}
            onclick={() => void uploadAll()}
          >
            Re-upload all
          </Button>
        </div>
      </header>

      {#if expanded}
        <ul
          id="local-careers-list"
          class="local-careers-list"
        >
          {#each items as item (item.entry.dir_name)}
            {@const rowState = rowStates.get(item.entry.dir_name)}
            {@const name = traineeName(item.entry.card_id)}
            {@const scenario = formatScenario(item.entry.scenario_id)}
            <li class="local-career-row">
              <div class="local-career-trainee">
                <Artwork
                  src={item.entry.card_id > 0 ? umaPortrait(item.entry.card_id) : undefined}
                  alt={name}
                  kind="character"
                  size="xs"
                />
                <span class="local-career-name">{name}</span>
              </div>

              <div class="local-career-scenario">
                {#if item.entry.scenario_id > 0}
                  <img
                    onload={fitScenarioLogo}
                    src={scenarioLogo(item.entry.scenario_id)}
                    alt=""
                    width="24"
                    height="20"
                  />
                {/if}
                <span>{scenario}</span>
              </div>

              <span class="local-career-turns">{formatTurns(item)}</span>

              <div class="local-career-rating">
                {#if item.entry.rank_score !== null && item.entry.rank_score > 0}
                  <RankBadge
                    score={item.entry.rank_score}
                    size="xs"
                  />
                  <span>{item.entry.rank_score.toLocaleString('en-US')}</span>
                {:else}
                  <span>-</span>
                {/if}
              </div>

              <span
                class="local-career-status"
                class:is-finished={item.reason === 'finished_locally'}
              >
                {localCareerStatusLabel(item.reason)}
              </span>

              <div class="local-career-action">
                {#if rowState?.kind === 'queued'}
                  <span class="local-career-queued">{rowState.label}</span>
                {:else}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="upload"
                    loading={rowState?.kind === 'uploading'}
                    disabled={uploadingAll || rowState?.kind === 'uploading'}
                    onclick={() => void uploadItem(item)}
                  >
                    Re-upload
                  </Button>
                {/if}
              </div>

              {#if rowState?.kind === 'error'}
                <p
                  class="local-career-error"
                  role="alert"
                >
                  {rowState.message}
                </p>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </Card>
{/if}

<style>
  @import './local-careers-panel.css';
</style>
