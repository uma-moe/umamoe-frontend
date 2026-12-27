<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import SkillInspection from '../SkillInspection.svelte';
  import type { SetupTargetCoverageItem, SetupTargetCoverageSummary } from '../setup-coverage';

  interface Props {
    coverage: SetupTargetCoverageSummary;
    catalog: ReadonlyMap<number, SkillData> | null;
    supportCardName: (id: number) => string;
    onNavigate?: (step: 'legacies' | 'deck') => void;
  }

  let { coverage, catalog, supportCardName, onNavigate }: Props = $props();

  const uid = $props.id();
  const tiers = { core: skillTier.core, bonus: skillTier.bonus, spark: 'Spark' };

  let width = $state(640);
  let open = $state(false);
  let filter = $state('all');

  const columns = $derived.by(() => {
    const fields = [{ key: 'name', label: 'Target', sortable: false }];
    if (width >= 340) fields.push({ key: 'tier', label: 'Tier', sortable: false });

    if (width < 530) {
      fields.push({ key: 'source', label: 'Source', sortable: false });
    } else {
      fields.push(
        { key: 'parents', label: 'Parent sparks', sortable: false },
        { key: 'deck', label: 'Deck', sortable: false },
        { key: 'status', label: 'Status', sortable: false }
      );
    }

    return fields;
  });

  function deckHintCardIds(item: SetupTargetCoverageItem) {
    return item.deckCardIds.filter((id) => !item.eventCardIds.includes(id));
  }

  function deckCardLabel(item: SetupTargetCoverageItem, id: number) {
    const name = supportCardName(id);
    return item.eventCardIds.includes(id) ? name + ' (event)' : name;
  }

  const unmatched = $derived(coverage.totalCount - coverage.coveredCount);
  const incomplete = $derived(
    coverage.parentDataMissing || coverage.deckDataMissing || coverage.eventDataMissing
  );
  const gapLabel = $derived(incomplete ? 'Unknown' : 'Missing');
  const canFilter = $derived(unmatched > 0 && coverage.coveredCount > 0);
  const rows = $derived.by(() => {
    const targets = coverage.items.map((item, index) => {
      const sources: string[] = [...item.parentSlots];
      if (deckHintCardIds(item).length) sources.push('Deck');
      else if (item.eventCardIds.length) sources.push('Event');

      return {
        id: item.key,
        index,
        name: item.label,
        tier: tiers[item.tier],
        source: sources.join('/') || gapLabel,
        parents: item.parentSlots.join(' / ') || (coverage.parentDataMissing ? 'Unknown' : '-'),
        deck:
          item.deckCardIds.map((id) => deckCardLabel(item, id)).join(', ') ||
          (coverage.deckDataMissing || coverage.eventDataMissing ? 'Unknown' : '-'),
        status: sources.length ? 'Found' : gapLabel
      };
    });

    if (canFilter && filter === 'missing') return targets.filter((row) => row.status !== 'Found');
    if (canFilter && filter === 'found') return targets.filter((row) => row.status === 'Found');

    return targets.sort((a, b) => Number(a.status === 'Found') - Number(b.status === 'Found'));
  });

  function navigate(step: 'legacies' | 'deck') {
    open = false;
    onNavigate?.(step);
  }
</script>

<div
  class="sources"
  bind:clientWidth={width}
>
  <Disclosure
    id={uid}
    title="Skill sources"
    compact
    bind:open
  >
    {#snippet heading()}
      <span
        class="summary"
        aria-live="polite"
      >
        <strong>Skill sources</strong>
        <span class="total">{coverage.coveredCount}/{coverage.totalCount} found</span>
        <span class="count">
          Parents {coverage.parentDataMissing ? '-' : coverage.legacyCoveredCount}
        </span>
        <span class="count">Deck {coverage.deckDataMissing ? '-' : coverage.deckCoveredCount}</span>
        {#if unmatched}
          <strong class:missing={!incomplete}>{unmatched} {gapLabel.toLowerCase()}</strong>
        {/if}
        {#if width >= 390}
          <span class="source-action">{open ? 'Hide sources' : 'Show sources'}</span>
        {/if}
      </span>
    {/snippet}
    {#if open}
      <div class="controls">
        {#if canFilter}
          <SegmentedControl
            compact
            label="Show targets"
            options={[
              { value: 'all', label: 'All' },
              { value: 'missing', label: gapLabel },
              { value: 'found', label: 'Found' }
            ]}
            bind:value={filter}
          />
        {/if}
        <InspectPopover label="About skill sources">
          {#snippet trigger()}
            <span class="help">
              <InfoIcon />
              {#if !canFilter || width >= 510}
                How it works
              {/if}
            </span>
          {/snippet}
          <p>
            Each target counts once. P1 and P2 include their grandparents. A white spark, a support
            card hint, or a support card event gives you a chance to learn a skill. Event skills can
            depend on your choices or on finishing the event chain. Trainee and scenario events are
            outside this check.
          </p>
        </InspectPopover>
        {#if onNavigate}
          <div class="actions">
            <Button
              size="sm"
              variant="secondary"
              icon="lineage"
              ariaLabel="Edit parents"
              title="Edit parents"
              onclick={() => navigate('legacies')}
            >
              {width < 420 ? '' : 'Parents'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon="cards"
              ariaLabel="Edit deck"
              title="Edit deck"
              onclick={() => navigate('deck')}
            >
              {width < 420 ? '' : 'Deck'}
            </Button>
          </div>
        {/if}
      </div>
      {#if coverage.deckDataMissing}
        <p class="unavailable">
          Deck hints are unknown. Connect Companion to load support card data.
        </p>
      {/if}
      {#if coverage.eventDataMissing && !coverage.deckDataMissing}
        <p class="unavailable">Event skills are unknown for some cards in this deck.</p>
      {/if}
      {#if coverage.parentDataMissing}
        <p class="unavailable">
          Some parent spark data is unavailable. Check your selected parents.
        </p>
      {/if}
      <DataTable
        compact
        plain
        caption="Skill sources by target"
        {columns}
        {rows}
      >
        {#snippet cell(row, column)}
          {@const item = coverage.items[Number(row.index)]}
          {#if item && column.key === 'name'}
            {@const skill = item.skillId !== null ? catalog?.get(item.skillId) : undefined}
            {#key item.key}
              <InspectPopover label={'Inspect sources for ' + item.label}>
                {#snippet trigger()}
                  <SkillChip
                    variant="row"
                    fill
                    name={item.label}
                    icon={skill ? skillIcon(skill.icon) : undefined}
                  />
                {/snippet}
                {#if skill}
                  <SkillInspection
                    {skill}
                    {catalog}
                  />
                {:else}
                  <strong class="target-name">{item.label}</strong>
                {/if}
                <dl>
                  <dt>Tier</dt>
                  <dd>{row.tier}</dd>
                  <dt>Parent sparks</dt>
                  <dd>{row.parents}</dd>
                  <dt>Deck hints</dt>
                  <dd>
                    {deckHintCardIds(item).map(supportCardName).join(', ') ||
                      (coverage.deckDataMissing ? 'Unknown' : '-')}
                  </dd>
                  <dt>Card events</dt>
                  <dd>
                    {item.eventCardIds.map(supportCardName).join(', ') ||
                      (coverage.eventDataMissing ? 'Unknown' : '-')}
                  </dd>
                </dl>
              </InspectPopover>
            {/key}
          {:else if item && column.key === 'deck' && item.deckCardIds.length}
            <span
              class="cards"
              title={String(row.deck)}
            >
              {#each item.deckCardIds as id (id)}
                <img
                  src={supportCardHalf(id)}
                  alt={deckCardLabel(item, id)}
                  width="22"
                  height="22"
                  loading="lazy"
                />
              {/each}
              <span
                class="card-name"
                aria-hidden="true"
              >
                {row.deck}
              </span>
              {#if item.deckCardIds.length > 1}
                <span
                  class="extra"
                  aria-hidden="true"
                >
                  +{item.deckCardIds.length - 1}
                </span>
              {/if}
              {#if !deckHintCardIds(item).length}
                <span
                  class="extra"
                  aria-hidden="true"
                >
                  Event
                </span>
              {/if}
            </span>
          {:else if column.key === 'status' || column.key === 'source'}
            <span
              class:found={row.status === 'Found'}
              class:missing={row.status === 'Missing'}
            >
              {row[column.key]}
            </span>
          {:else}
            {row[column.key]}
          {/if}
        {/snippet}
      </DataTable>
    {/if}
  </Disclosure>
</div>

<style>
  @import './skill-sources.css';
</style>
