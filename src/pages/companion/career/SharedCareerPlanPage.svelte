<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { factorMetadata, watchFactors } from '@/lib/game-data/factors/factors';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authUser } from '@/services/auth/auth-state';
  import { wantedSkillIds } from './career-draft-pricing';
  import {
    CAREER_PLAN_STYLE_OPTIONS,
    careerPlanRepository,
    type SharedCareerPlan
  } from './career-plan-repository';

  const shareId = $derived(router.route.params.shareId || '');

  let loading = $state(true);
  let error = $state('');
  let shared = $state<SharedCareerPlan | null>(null);
  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let supportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let skills = $state.raw<Map<number, SkillData> | null>(null);
  let copyBusy = $state(false);
  let copyNotice = $state('');
  let copyError = $state('');

  const styleLabel = $derived(
    CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === shared?.plan.style)?.label ??
      shared?.plan.style ??
      ''
  );

  const traineeName = $derived(
    shared ? (characters.get(shared.plan.card_id)?.name ?? `Trainee ${shared.plan.card_id}`) : ''
  );

  const wantedSp = $derived(
    shared && skills ? skillPointTotal(skills, wantedSkillIds(shared.plan.targets.skills)) : null
  );

  function cardTitle(cardId: number): string {
    const card = supportCards.get(cardId);
    return card?.cardFullName ?? card?.cardName ?? card?.name ?? `Support ${cardId}`;
  }

  function skillName(skillId: number): string {
    return skills?.get(skillId)?.name ?? `Skill ${skillId}`;
  }

  function factorNames(ids: number[]): string {
    return ids.map((id) => factorMetadata(id)?.text ?? `Factor ${id}`).join(', ');
  }

  $effect(() => {
    const id = shareId;
    if (!id) {
      shared = null;
      loading = false;
      error = 'Missing share link.';
      return;
    }

    let cancelled = false;
    loading = true;
    error = '';
    careerPlanRepository
      .shared(id)
      .then((result) => {
        if (!cancelled) shared = result;
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          shared = null;
          error = reason instanceof Error ? reason.message : 'Shared career plan not found.';
        }
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    const stopFactors = watchFactors();
    void loadCharacters()
      .then((loaded) => {
        if (active) characters = loaded;
      })
      .catch(() => undefined);
    void loadSupportCards()
      .then((loaded) => {
        if (active) supportCards = new Map(loaded.map((card) => [Number(card.id), card]));
      })
      .catch(() => undefined);
    void loadSkills()
      .then((loaded) => {
        if (active) skills = loaded;
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stopFactors();
    };
  });

  async function copyToMyAccount(): Promise<void> {
    if (!shared || copyBusy) return;
    copyBusy = true;
    copyNotice = '';
    copyError = '';
    try {
      const accounts = await authRepository.linkedAccounts();
      const verified = accounts.find((account) => account.verification_status === 'verified');
      if (!verified) {
        copyError = 'Link and verify a trainer account in Settings first.';
        return;
      }
      await careerPlanRepository.save(verified.account_id, {
        region: shared.plan.region,
        name: shared.plan.name,
        card_id: shared.plan.card_id,
        scenario_id: shared.plan.scenario_id,
        style: shared.plan.style,
        targets: shared.plan.targets,
        deck: shared.plan.deck,
        parents: shared.plan.parents,
        note: shared.plan.note
      });
      copyNotice = 'Saved to your career plans.';
    } catch (reason: unknown) {
      copyError = reason instanceof Error ? reason.message : 'Could not copy career plan.';
    } finally {
      copyBusy = false;
    }
  }
</script>

<svelte:head>
  <title>{shared ? `${shared.plan.name} - Career Plan` : 'Shared Career Plan'} - uma.moe</title>
</svelte:head>

<PageFrame
  routeId="companion"
  pageTitle="Shared Career Plan"
  adsEnabled={false}
>
  <div class="shared-plan-page">
    {#if loading}
      <Spinner
        centered
        minHeight="180px"
        label="Loading career plan"
      />
    {:else if error || !shared}
      <EmptyState
        icon="book"
        title="Career plan unavailable"
        description={error || 'This shared career plan could not be found.'}
      >
        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            href="/companion/setup"
          >
            Open Career Setup
          </Button>
        {/snippet}
      </EmptyState>
    {:else}
      <section class="shared-plan-card">
        <header class="shared-plan-card__head">
          <div class="shared-plan-card__identity">
            <img
              class="shared-plan-card__portrait"
              src={umaPortrait(shared.plan.card_id)}
              alt=""
              width="40"
              height="40"
            />
            <div>
              <h1>{traineeName}</h1>
              <p class="shared-plan-card__meta">
                {shared.plan.name}, {scenarioLabel(shared.plan.scenario_id) ??
                  `Scenario ${shared.plan.scenario_id}`}, {styleLabel}
                {#if shared.trainer_name}
                  (by {shared.trainer_name})
                {/if}
              </p>
            </div>
          </div>
          <div class="shared-plan-card__actions">
            {#if $authUser && !shared.mine}
              <Button
                variant="primary"
                size="sm"
                loading={copyBusy}
                onclick={() => void copyToMyAccount()}
              >
                Copy into my plans
              </Button>
            {/if}
            <Button
              variant="secondary"
              size="sm"
              href="/companion/setup"
            >
              Open Setup
            </Button>
          </div>
        </header>

        {#if copyNotice}
          <Banner
            title={copyNotice}
            tone="success"
            reportable={false}
          />
        {/if}
        {#if copyError}
          <Banner
            title={copyError}
            tone="danger"
            reportable={false}
          />
        {/if}
        {#if shared.plan.note}
          <p class="shared-plan-card__note">{shared.plan.note}</p>
        {/if}

        <dl class="shared-plan-card__stats">
          <div>
            <dt>Min Speed</dt>
            <dd>{shared.plan.targets.min_speed}</dd>
          </div>
          <div>
            <dt>Min Stamina</dt>
            <dd>{shared.plan.targets.min_stamina}</dd>
          </div>
          <div>
            <dt>Min Power</dt>
            <dd>{shared.plan.targets.min_power}</dd>
          </div>
          <div>
            <dt>Min Guts</dt>
            <dd>{shared.plan.targets.min_guts}</dd>
          </div>
          <div>
            <dt>Min Wit</dt>
            <dd>{shared.plan.targets.min_wiz}</dd>
          </div>
          <div>
            <dt>Wanted SP</dt>
            <dd>{wantedSp === null ? '-' : wantedSp}</dd>
          </div>
        </dl>

        <div class="shared-plan-card__section">
          <h2>Support deck</h2>
          {#if shared.plan.deck.length === 0}
            <p class="shared-plan-card__muted">No support cards listed.</p>
          {:else}
            <ul class="shared-plan-card__deck">
              {#each shared.plan.deck as slot, index (`${slot.role}:${index}`)}
                <li>
                  <span class="shared-plan-card__slot-index">
                    {slot.role === 'friend' ? 'F' : index + 1}
                  </span>
                  {#if slot.picks[0]}
                    <img
                      class="shared-plan-card__card-art"
                      src={supportCardHalf(slot.picks[0])}
                      alt=""
                      width="24"
                      height="24"
                    />
                    <span class="shared-plan-card__card-name">{cardTitle(slot.picks[0])}</span>
                  {:else}
                    <span class="shared-plan-card__muted">Empty</span>
                  {/if}
                  {#if slot.role === 'friend'}
                    <Badge tone="accent">Borrow</Badge>
                  {/if}
                  {#if slot.why}
                    <span class="shared-plan-card__why">{slot.why}</span>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </div>

        {#if shared.plan.targets.skills.needed.length > 0 || shared.plan.targets.skills.nice.length > 0 || shared.plan.targets.skills.avoid.length > 0}
          <div class="shared-plan-card__section">
            <h2>Skills</h2>
            <ul class="shared-plan-card__list">
              {#if shared.plan.targets.skills.needed.length > 0}
                <li>
                  <strong>{skillTier.needed}</strong>
                  {shared.plan.targets.skills.needed.map(skillName).join(', ')}
                </li>
              {/if}
              {#if shared.plan.targets.skills.nice.length > 0}
                <li>
                  <strong>{skillTier.nice}</strong>
                  {shared.plan.targets.skills.nice.map(skillName).join(', ')}
                </li>
              {/if}
              {#if shared.plan.targets.skills.avoid.length > 0}
                <li>
                  <strong>{skillTier.avoid}</strong>
                  {shared.plan.targets.skills.avoid.map(skillName).join(', ')}
                </li>
              {/if}
            </ul>
          </div>
        {/if}

        {#if shared.plan.parents.length > 0}
          <div class="shared-plan-card__section">
            <h2>Parent sparks</h2>
            {#each shared.plan.parents as parents, index (index)}
              <ul class="shared-plan-card__list">
                {#if parents.blue.length > 0}
                  <li>
                    <strong>Blue:</strong>
                    {factorNames(parents.blue)}
                  </li>
                {/if}
                {#if parents.pink.length > 0}
                  <li>
                    <strong>Pink:</strong>
                    {factorNames(parents.pink)}
                  </li>
                {/if}
                {#if parents.green?.length}
                  <li>
                    <strong>Green</strong>
                    {factorNames(parents.green)}
                  </li>
                {/if}
                {#if parents.white.length > 0}
                  <li>
                    <strong>White:</strong>
                    {factorNames(parents.white)}
                  </li>
                {/if}
                {#if parents.note}
                  <li>{parents.note}</li>
                {/if}
              </ul>
            {/each}
          </div>
        {/if}
      </section>
    {/if}
  </div>
</PageFrame>

<style>
  .shared-plan-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .shared-plan-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
  }

  .shared-plan-card__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .shared-plan-card__identity {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }

  .shared-plan-card__portrait {
    width: 40px;
    height: 40px;
    border-radius: var(--radius-sm);
    object-fit: cover;
    flex: none;
  }

  .shared-plan-card__identity h1 {
    margin: 0;
    font-size: var(--font-lg);
  }

  .shared-plan-card__meta,
  .shared-plan-card__note,
  .shared-plan-card__muted {
    margin: 0;
    font-size: var(--font-sm);
    color: var(--text-muted);
  }

  .shared-plan-card__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .shared-plan-card__stats {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  @media (max-width: 640px) {
    .shared-plan-card__stats {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .shared-plan-card__stats dt {
    font-size: var(--font-xs);
    color: var(--text-muted);
    white-space: nowrap;
  }

  .shared-plan-card__stats dd {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .shared-plan-card__section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-subtle);
  }

  .shared-plan-card__section h2 {
    margin: 0;
    font-size: var(--font-sm);
  }

  .shared-plan-card__deck,
  .shared-plan-card__list {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--font-sm);
  }

  .shared-plan-card__deck li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .shared-plan-card__slot-index {
    width: 1.25rem;
    text-align: center;
    font-size: var(--font-xs);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .shared-plan-card__card-art {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-sm);
    object-fit: cover;
  }

  .shared-plan-card__card-name {
    font-weight: 500;
  }

  .shared-plan-card__why {
    font-size: var(--font-xs);
    color: var(--text-muted);
  }
</style>
