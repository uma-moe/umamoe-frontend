<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import type { TrainingCatalog } from '@/lib/game-data/training-catalog';
  import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
  import { HttpError } from '@/services/http/http-client';
  import RecordError from '@/pages/profile/records/RecordError.svelte';
  import CareerRaceSetPanel, {
    type TurnRaceInfo
  } from '@/pages/profile/collection/replays/career-races/CareerRaceSetPanel.svelte';
  import {
    fetchCareerRaceSet,
    type CareerRaceSetDetailResponse
  } from '@/pages/profile/collection/replays/career-races/career-races';
  import RunAnalysisView from './RunAnalysisView.svelte';

  interface Props {
    run: TrainingRunDetail;
    ownerAccount: string;
    isOwner: boolean;
    training?: TrainingCatalog;
    characters: ReadonlyMap<number, CharacterData>;
    skills: ReadonlyMap<number, SkillData>;
    supportCards: ReadonlyMap<number, SupportCardData>;
  }

  let { run, ownerAccount, isOwner, training, characters, skills, supportCards }: Props = $props();

  type CareerRaceState =
    | { kind: 'none' }
    | { kind: 'ready'; set: CareerRaceSetDetailResponse }
    | { kind: 'error'; error: unknown };

  let careerRaceAttempt = $state(0);
  let careerRaceState = $state.raw<CareerRaceState>({ kind: 'none' });

  const canLoadCareerRaces = $derived(isOwner && /^\d{1,20}$/.test(ownerAccount));

  $effect(() => {
    if (!canLoadCareerRaces) {
      careerRaceState = { kind: 'none' };
      return;
    }

    careerRaceAttempt;
    const accountId = ownerAccount;
    const runId = run.run_id;
    const signal = getAbortSignal();

    void fetchCareerRaceSet(accountId, runId, signal)
      .then((set) => {
        if (!signal.aborted) {
          careerRaceState = { kind: 'ready', set };
        }
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        if (error instanceof HttpError && error.status === 404) {
          careerRaceState = { kind: 'none' };
        } else {
          careerRaceState = { kind: 'error', error };
        }
      });
  });
</script>

{#snippet careerRacesTab(turnRaces: readonly TurnRaceInfo[])}
  {#if careerRaceState.kind === 'ready'}
    <CareerRaceSetPanel
      accountId={ownerAccount}
      set={careerRaceState.set}
      {characters}
      {turnRaces}
      hideRunLink
      onRefresh={() => careerRaceAttempt++}
      onDeleted={() => (careerRaceState = { kind: 'none' })}
    />
  {:else if careerRaceState.kind === 'error'}
    <RecordError
      error={careerRaceState.error}
      retry={() => careerRaceAttempt++}
    />
  {/if}
{/snippet}

<RunAnalysisView
  fullReport
  {training}
  {run}
  {characters}
  {skills}
  {supportCards}
  sharedView={!isOwner}
  careerRaces={careerRaceState.kind !== 'none' ? careerRacesTab : undefined}
  careerRaceCount={careerRaceState.kind === 'ready' ? careerRaceState.set.races.length : undefined}
/>
