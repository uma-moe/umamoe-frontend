<script lang="ts">
  import './loop-planner.css';
  import Badge from '@/components/Badge.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import type { SelectOption } from '@/components/controls/SelectField.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { FactorMetadata } from '@/lib/game-data/factors/factors';
  import { evaluateVeteranLoopFit } from '@/lib/lineage/loop/loop-progress';
  import {
    LOOP_SKILLS_BY_ID,
    loopSkillsForStyle,
    normalizeLoopSkillName
  } from '@/lib/lineage/loop/loop-skills-data';
  import type {
    LoopStyleGoal,
    SyncedCompanionSnapshot,
    VeteranLoopFit
  } from '@/lib/lineage/loop/loop-types';
  import { parentCharacter } from '@/lib/veterans/parents/parent-picker';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';

  interface Props {
    snapshot: SyncedCompanionSnapshot;
    loading?: boolean;
    styleGoal: LoopStyleGoal;
    characters?: ReadonlyMap<number, CharacterData>;
    factorCatalog?: ReadonlyMap<number, FactorMetadata> | readonly FactorMetadata[];
    onrefresh?: () => void;
    onassign?: (veteran: ProfileVeteran, position: 'target' | 'p1' | 'p2') => void;
  }

  let {
    snapshot,
    loading = false,
    styleGoal,
    characters = new Map<number, CharacterData>(),
    factorCatalog,
    onrefresh,
    onassign
  }: Props = $props();

  let filterMode = $state<'all' | 'fit' | 'dirt' | 'tachyon'>('all');
  let sortMode = $state<'score' | 'copies' | 'tachyon'>('score');
  let search = $state('');
  let displayLimit = $state(24);

  const filterOptions: Segment[] = [
    { value: 'all', label: 'All', short: 'All' },
    { value: 'fit', label: 'Loop Fit', short: 'Fit' },
    { value: 'dirt', label: 'Dirt Pink', short: 'Dirt' },
    { value: 'tachyon', label: 'Tachyon', short: 'Tach' }
  ];

  const sortOptions: SelectOption[] = [
    { value: 'score', label: 'Best Loop Fit' },
    { value: 'copies', label: 'Most White Copies' },
    { value: 'tachyon', label: 'Tachyon Priority' }
  ];

  const targetSkills = $derived(loopSkillsForStyle(styleGoal));

  interface ScoredVeteranEntry {
    veteran: ProfileVeteran;
    cardId: number | undefined;
    name: string;
    image: string | undefined;
    fit: VeteranLoopFit;
    matchedSkillNames: string[];
  }

  const scoredVeterans = $derived.by(() => {
    return snapshot.veterans.map((veteran): ScoredVeteranEntry => {
      const charInfo = parentCharacter(veteran, characters);
      const fit = evaluateVeteranLoopFit(veteran, targetSkills, factorCatalog);
      const matchedSkillNames = fit.matchedSkillIds
        .map((id) => LOOP_SKILLS_BY_ID.get(id)?.name ?? id)
        .filter(Boolean);
      return {
        veteran,
        cardId: charInfo.cardId,
        name: charInfo.name,
        image: charInfo.cardId ? umaPortrait(charInfo.cardId) : undefined,
        fit,
        matchedSkillNames
      };
    });
  });

  const filteredVeterans = $derived.by(() => {
    const needle = normalizeLoopSkillName(search);
    const list = scoredVeterans.filter((entry) => {
      if (filterMode === 'fit' && entry.fit.matchedWhiteCount === 0) return false;
      if (filterMode === 'dirt' && !entry.fit.hasDirtPink) return false;
      if (filterMode === 'tachyon' && !entry.fit.tachyonCandidate) return false;
      if (!needle) return true;
      const haystack = normalizeLoopSkillName([entry.name, ...entry.matchedSkillNames].join(' '));
      return haystack.includes(needle);
    });

    return list.sort((left, right) => {
      if (sortMode === 'copies') {
        return (
          right.fit.totalWhiteLineageCopies - left.fit.totalWhiteLineageCopies ||
          right.fit.score - left.fit.score
        );
      }
      if (sortMode === 'tachyon') {
        const leftTach = left.fit.tachyonCandidate ? 1 : 0;
        const rightTach = right.fit.tachyonCandidate ? 1 : 0;
        return rightTach - leftTach || right.fit.score - left.fit.score;
      }
      return right.fit.score - left.fit.score;
    });
  });

  const visibleVeterans = $derived(filteredVeterans.slice(0, displayLimit));

  const sourceLabel = $derived.by(() => {
    if (snapshot.source === 'synced') return 'Synced Account';
    if (snapshot.source === 'device') return 'Local Device Parents';
    return 'Standalone Mode';
  });
</script>

<div class="loop-section">
  {#each snapshot.warnings as warning}
    <Banner
      title="Companion sync notice"
      tone="warning"
      reportable={false}
    >
      <p>{warning}</p>
    </Banner>
  {/each}

  {#if !loading && snapshot.veterans.length === 0}
    <Banner
      title="Standalone planning mode"
      tone="info"
    >
      <p>
        No synced account or local device veterans are loaded. All guide steps, target skills,
        Grandmaster cards, and manual lineage tree slots work offline without signing in.
      </p>
    </Banner>
  {/if}

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Companion Veterans and Loop Fit</h2>
        <InspectPopover
          label="About Companion Sync"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            Scores your synced and device veterans against active target skills, Dirt Pinks,
            plus-variant warnings, and Agnes Tachyon Research Report upgrade eligibility. Assign any
            veteran directly into Target, P1, or P2.
          </p>
        </InspectPopover>
      </div>

      <div class="loop-header-actions">
        <Badge tone={snapshot.source === 'synced' ? 'success' : 'neutral'}>{sourceLabel}</Badge>
        <Badge tone="neutral">{snapshot.veterans.length} Veterans</Badge>
        <Badge tone="neutral">{snapshot.supportRoster.size} Support Cards</Badge>
        {#if onrefresh}
          <Button
            variant="secondary"
            size="sm"
            icon="refresh"
            {loading}
            onclick={onrefresh}
          >
            Refresh
          </Button>
        {/if}
      </div>
    </div>

    {#if loading && snapshot.veterans.length === 0}
      <div class="loop-divider loop-loading-row">
        <Spinner
          size={20}
          showLabel
          label="Loading companion data"
        />
      </div>
    {:else if snapshot.veterans.length > 0}
      <div class="loop-filter-bar">
        <SegmentedControl
          label="Veteran loop filter"
          options={filterOptions}
          value={filterMode}
          compact
          onchange={(next) => (filterMode = next as 'all' | 'fit' | 'dirt' | 'tachyon')}
        />
      </div>

      <div class="loop-filter-bar">
        <div class="loop-filter-search">
          <TextField
            id="loop-veteran-search"
            label="Search synced veterans"
            hideLabel
            type="search"
            prefixIcon="search"
            placeholder="Search character or matched white skill"
            bind:value={search}
          />
        </div>
        <div class="loop-filter-select">
          <SelectFieldSlim
            id="loop-veteran-sort"
            label="Sort veterans"
            hideLabel
            options={sortOptions}
            bind:value={sortMode}
          />
        </div>
      </div>

      <div class="loop-veteran-list">
        {#each visibleVeterans as entry (entry.veteran.id)}
          <div class="loop-veteran-row">
            {#if entry.image}
              <img
                class="loop-veteran-portrait"
                src={entry.image}
                alt={entry.name}
                loading="lazy"
              />
            {:else}
              <div
                class="loop-veteran-portrait"
                aria-hidden="true"
              ></div>
            {/if}

            <div class="loop-veteran-main">
              <div class="loop-inline-meta">
                <strong class="loop-step-title">{entry.name}</strong>
                <Badge tone="neutral">
                  {entry.fit.blueStars}★ Blue / {entry.fit.pinkStars}★ Pink
                </Badge>
                <Badge tone={entry.fit.matchedWhiteCount > 0 ? 'accent' : 'neutral'}>
                  {entry.fit.matchedWhiteCount} Target Skills ({entry.fit.totalWhiteLineageCopies}
                  copies)
                </Badge>
                {#if entry.fit.hasDirtPink}
                  <Badge tone="success">Dirt Pink {entry.fit.dirtPinkStars}★</Badge>
                {/if}
                {#if entry.fit.plusVariantSkillIds.length > 0}
                  <Badge tone="warning">
                    {entry.fit.plusVariantSkillIds.length} + Variant
                  </Badge>
                {/if}
                {#if entry.fit.tachyonCandidate}
                  <Badge tone="accent">Tachyon Candidate</Badge>
                {/if}
              </div>

              {#if entry.matchedSkillNames.length > 0}
                <p class="loop-muted-copy">
                  Matched Whites: {entry.matchedSkillNames.join(', ')}
                </p>
              {:else}
                <p class="loop-muted-copy">No active target skill sparks matched.</p>
              {/if}

              {#if entry.fit.tachyonReason}
                <p class="loop-muted-copy">{entry.fit.tachyonReason}</p>
              {/if}
            </div>

            <div class="loop-veteran-actions">
              <Button
                variant="secondary"
                size="sm"
                disabled={!onassign || entry.cardId == null}
                onclick={() => onassign?.(entry.veteran, 'target')}
              >
                Target
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!onassign || entry.cardId == null}
                onclick={() => onassign?.(entry.veteran, 'p1')}
              >
                P1
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!onassign || entry.cardId == null}
                onclick={() => onassign?.(entry.veteran, 'p2')}
              >
                P2
              </Button>
            </div>
          </div>
        {:else}
          <p class="loop-muted-copy loop-divider loop-empty-row">
            No veterans match the active filter.
          </p>
        {/each}
      </div>

      {#if filteredVeterans.length > displayLimit}
        <div class="loop-divider loop-center-row">
          <Button
            variant="secondary"
            size="sm"
            onclick={() => (displayLimit += 24)}
          >
            Show More ({filteredVeterans.length - displayLimit} remaining)
          </Button>
        </div>
      {/if}
    {/if}
  </Card>
</div>
