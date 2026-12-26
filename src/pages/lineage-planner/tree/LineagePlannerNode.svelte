<script lang="ts">
  import type { Snippet } from 'svelte';
  import { decodeFactor, factorOptions, factorLoadingState } from '@/lib/game-data/factors/factors';
  import {
    plannerSparkChance,
    type plannerAffinityBreakdown,
    type plannerAffinityFlows,
    type PlannerNode,
    type PlannerSpark
  } from '@/lib/lineage/planner';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SparkAddControl from '@/components/sparks/SparkAddControl.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import AptitudeGrade from '@/components/game/AptitudeGrade.svelte';
  import AptitudeGrid from '@/components/game/AptitudeGrid.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { umaIcon } from '@/lib/game-assets/art-links';
  import type { NodeAptitudeSummary } from '@/lib/lineage/aptitudes';
  import { aptitudeGrade } from '@/lib/profile/profile-display';
  import { aptitudeFields } from '@/pages/profile/veterans/roster/roster-options';

  interface Props {
    node: PlannerNode;
    breakdown?: ReturnType<typeof plannerAffinityBreakdown>;
    flows?: ReturnType<typeof plannerAffinityFlows>;
    active?: boolean;
    perRun?: boolean;
    children?: Snippet;
    onmodechange?: () => void;
    onsparkschange?: (sparks: PlannerSpark[]) => void;
    onclick?: () => void;
    onclear?: () => void;
    onclearbranch?: () => void;
    hasDescendants?: boolean;
    onveteran?: () => void;
    onraces?: () => void;
    aptitudes?: NodeAptitudeSummary;
    compact?: boolean;
  }

  let {
    node,
    breakdown = null,
    flows = null,
    active = false,
    perRun = false,
    children,
    onmodechange,
    onsparkschange,
    onclick,
    onclear,
    onclearbranch,
    hasDescendants = false,
    onveteran,
    onraces,
    aptitudes,
    compact = false
  }: Props = $props();

  const affinity = $derived(breakdown?.total ?? 0);
  const factors = $derived(
    factorOptions().map((factor) => ({ value: factor.id, label: factor.text, type: factor.type }))
  );

  const filled = $derived(Boolean(node.characterId));

  const aptitudeFieldMeta = new Map(aptitudeFields.map((field) => [field.id, field]));
  const shortAptitudeLabel: Partial<Record<string, string>> = {
    proper_distance_middle: 'Med'
  };

  const aptitudeItems = $derived(
    (aptitudes?.entries ?? []).flatMap((entry) => {
      const meta = aptitudeFieldMeta.get(entry.field);
      if (!meta) return [];
      const baseGrade = aptitudeGrade(entry.base);
      const effectiveGrade = aptitudeGrade(entry.grade);
      const title =
        entry.boost === 'upgraded'
          ? `${meta.label}: ${baseGrade} -> ${effectiveGrade} (${entry.stars}★ pink)`
          : entry.boost === 'boosted'
            ? `${meta.label}: ${effectiveGrade} (${entry.stars}★ pink)`
            : `${meta.label}: ${effectiveGrade}`;

      return [
        {
          id: meta.id,
          label: meta.label,
          shortLabel: shortAptitudeLabel[meta.id] ?? meta.label,
          group: meta.group,
          grade: effectiveGrade,
          boost: entry.boost,
          upgraded: entry.boost === 'upgraded',
          boosted: entry.boost === 'boosted',
          title
        }
      ];
    })
  );

  const showAptitudeMatrix = $derived(compact && node.layer < 3 && aptitudeItems.length > 0);
  const surfaceAptitudes = $derived(aptitudeItems.filter((item) => item.group === 'Track'));
  const raceAptitudes = $derived(aptitudeItems.filter((item) => item.group !== 'Track'));
  const compactIcon = $derived(node.characterId ? umaIcon(node.characterId) : node.image);
  let compactIconFallback = $state('');
  const sortedSparks = $derived(
    node.sparks
      .map((spark, index) => ({ spark, index }))
      .sort((a, b) => {
        const order = (type: number) => (type === 0 ? 0 : type === 1 ? 1 : type === 5 ? 2 : 3);
        return order(a.spark.type) - order(b.spark.type) || b.spark.level - a.spark.level;
      })
  );

  function isWhiteSpark(type: number): boolean {
    return type !== 0 && type !== 1 && type !== 5;
  }

  let showWhites = $state(false);
  const primarySparks = $derived(sortedSparks.filter(({ spark }) => !isWhiteSpark(spark.type)));
  const whiteSparks = $derived(sortedSparks.filter(({ spark }) => isWhiteSpark(spark.type)));

  function tone(type: number): 'blue' | 'pink' | 'green' | 'white' {
    return type === 0 ? 'blue' : type === 1 ? 'pink' : type === 5 ? 'green' : 'white';
  }

  const pinkOptions = $derived(
    factors
      .filter((factor) => factor.type === 1)
      .map((factor) => ({ value: factor.value, label: factor.label }))
  );

  /**
   * A great-grandparent fills three of its grandchild's six lineage slots: its own plus
   * its two parents'. Each is a real 1-3★ spark, so nothing here is a made-up level.
   */
  const MAX_GREAT_PINKS = 3;
  /** `factorId: 0` is a half-filled row from an earlier build; drop it on the next write. */
  const pinks = $derived(node.sparks.filter((spark) => spark.type === 1 && spark.factorId > 0));
  const otherSparks = $derived(node.sparks.filter((spark) => spark.type !== 1));

  /** A row being filled in. Kept local so a half-filled row never reaches the tree. */
  let adding = $state(false);
  let draftLevel = $state(3);

  /** Star levels are the spark's own; keep the last choice when swapping aptitude. */
  const pinkLevelOptions = [1, 2, 3].map((level) => ({
    value: String(level),
    label: `${level}★`,
    title: `${level} star${level === 1 ? '' : 's'}`
  }));

  function commitPinks(next: PlannerSpark[]): void {
    // `factorId: 0` is a half-filled row from an earlier build; it is not a spark.
    onsparkschange?.([...otherSparks, ...next].filter((spark) => spark.factorId > 0));
  }

  function setPinkAt(index: number, value: string): void {
    const next = [...pinks];
    if (!value) {
      next.splice(index, 1);
      return commitPinks(next);
    }

    const factor = factors.find((entry) => entry.value === value);
    if (!factor) return;
    next[index] = {
      factorId: Number(value),
      name: factor.label,
      type: factor.type,
      level: next[index]?.level ?? 3
    };
    commitPinks(next);
  }

  function setPinkLevelAt(index: number, value: string): void {
    const current = pinks[index];
    if (!current) return;
    const next = [...pinks];
    next[index] = { ...current, level: Number(value) };
    commitPinks(next);
  }

  function addPink(): void {
    if (adding || pinks.length >= MAX_GREAT_PINKS) return;
    draftLevel = 3;
    adding = true;
  }

  function chooseDraft(value: string): void {
    if (!value) {
      adding = false;
      return;
    }

    const factor = factors.find((entry) => entry.value === value);
    if (!factor) return;
    commitPinks([
      ...pinks,
      { factorId: Number(value), name: factor.label, type: factor.type, level: draftLevel }
    ]);
    adding = false;
  }

  function removePinkAt(index: number): void {
    const next = [...pinks];
    next.splice(index, 1);
    commitPinks(next);
  }

  function addSpark(value: string, level: number): void {
    const factor = factors.find((factor) => factor.value === value);
    if (!factor) return;
    if (isWhiteSpark(factor.type)) showWhites = true;
    onsparkschange?.([
      ...node.sparks,
      { factorId: Number(value), name: factor.label, type: factor.type, level }
    ]);
  }
</script>

{#snippet aptitudeTile(item: (typeof aptitudeItems)[number])}
  <div
    class="apt-tile"
    class:upgraded={item.boost === 'upgraded'}
    class:boosted={item.boost === 'boosted'}
    title={item.title}
    role="listitem"
  >
    <span class="apt-label">{item.shortLabel}</span>
    <span class="apt-grade">
      <AptitudeGrade
        grade={item.grade}
        label={item.label}
        size="xs"
      />
    </span>
  </div>
{/snippet}

{#snippet greatPink()}
  <div class="great-pink">
    <span class="great-pink-label">Pinks to parent</span>
    {#each pinks as pink, index (index)}
      <div class="great-pink-row">
        <SelectField
          id={`${node.position}-pink-${index}`}
          label={index === 0 ? 'Own' : `Parent ${index}`}
          hideLabel={index > 0}
          options={[{ value: '', label: 'None' }, ...pinkOptions]}
          value={pink.factorId ? String(pink.factorId) : ''}
          onchange={(value) => setPinkAt(index, value)}
        />
        <SegmentedControl
          label="Stars"
          options={pinkLevelOptions}
          value={String(pink.level)}
          compact
          onchange={(value) => setPinkLevelAt(index, value)}
        />
        <IconButton
          icon="close"
          size="sm"
          label={`Remove pink ${index + 1}`}
          onclick={() => removePinkAt(index)}
        />
      </div>
    {/each}
    {#if adding}
      <div class="great-pink-row">
        <SelectField
          id={`${node.position}-pink-draft`}
          label="Add a pink"
          hideLabel
          options={[{ value: '', label: 'Choose an aptitude' }, ...pinkOptions]}
          value=""
          onchange={chooseDraft}
        />
        <SegmentedControl
          label="Stars"
          options={pinkLevelOptions}
          value={String(draftLevel)}
          compact
          onchange={(value) => (draftLevel = Number(value))}
        />
        <IconButton
          icon="close"
          size="sm"
          label="Cancel"
          onclick={() => (adding = false)}
        />
      </div>
    {:else if pinks.length < MAX_GREAT_PINKS}
      <Button
        size="sm"
        variant="secondary"
        icon="add"
        ariaLabel={`Add a pink to ${node.label}`}
        onclick={addPink}
      >
        Add pink
      </Button>
    {/if}
  </div>
{/snippet}

<article
  class="node layer-{node.layer}"
  class:filled
  class:active
  class:compact
  aria-label={node.label}
  data-position={node.position}
>
  {#if filled}
    <div class="node-heading">
      <div class="node-main">
        {#if !showAptitudeMatrix}
          {#if node.image}
            <img
              src={node.image}
              alt=""
              loading="lazy"
            />
          {:else}
            <span class="avatar">
              <Icon
                name="user"
                size={node.layer === 3 ? 16 : 22}
              />
            </span>
          {/if}
        {/if}
        <div class="copy">
          <small>{node.label}</small>
          <div class="name-row">
            <strong title={node.name}>{node.name ?? `Character ${node.characterId}`}</strong>
            {#if !compact && node.layer === 0 && breakdown}
              <span
                class="total"
                title={`Total affinity ${affinity}: ${breakdown.base} base + ${breakdown.race} race`}
              >
                <Icon
                  name="heart"
                  size={14}
                />{affinity}
              </span>
            {/if}
          </div>
          {#if !compact}
            <small class="source">
              {node.veteran
                ? 'Recorded veteran'
                : node.succession
                  ? 'From selected lineage'
                  : 'Planned Uma'}
            </small>
          {/if}
        </div>
      </div>
      <div class="node-actions">
        <Button
          variant="secondary"
          size="sm"
          icon="edit"
          ariaLabel={`Change ${node.label}: ${node.name}`}
          {onclick}
        >
          <span class="action-label">Change</span>
        </Button>
        {#if node.layer < 3}
          <Button
            variant="secondary"
            size="sm"
            icon="veterans"
            ariaLabel={`Pick Veteran for ${node.label}`}
            onclick={onveteran}
          >
            <span class="action-label">Pick veteran</span>
          </Button>
        {/if}
        {#if hasDescendants && onclearbranch}
          <Button
            variant="danger"
            size="sm"
            icon="lineage-remove"
            ariaLabel={`Remove ${node.label} tree`}
            title={`Remove ${node.label} and all of its ancestors`}
            onclick={onclearbranch}
          >
            <span class="action-label">Remove tree</span>
          </Button>
        {/if}
        <IconButton
          icon="trash"
          size="sm"
          label={`Clear ${node.label}`}
          onclick={onclear}
        />
      </div>
    </div>
    {#if !compact && node.layer === 0 && flows && breakdown}
      <div
        class="composition"
        aria-label="Total affinity composition"
      >
        <span class="composition-label">Total composition</span>
        <span class="term">P1 {flows.p1}</span>
        <span>+</span>
        <span class="term shared">Shared {flows.shared}</span>
        <span>+</span>
        <span class="term">P2 {flows.p2}</span>
        <span>=</span>
        <strong>{affinity}</strong>
      </div>
    {/if}
    {#if node.layer === 3}
      {@render greatPink()}
    {:else if showAptitudeMatrix}
      <div
        class="node-aptitudes"
        role="list"
        aria-label={`Aptitudes for ${node.label}`}
      >
        <div class="apt-portrait">
          {#if compactIcon}
            <img
              src={compactIconFallback === compactIcon ? (node.image ?? compactIcon) : compactIcon}
              alt=""
              loading="lazy"
              onerror={() => (compactIconFallback = compactIcon)}
            />
          {:else}
            <span class="avatar">
              <Icon
                name="user"
                size={22}
              />
            </span>
          {/if}
        </div>
        {#each surfaceAptitudes as item (item.id)}
          {@render aptitudeTile(item)}
        {/each}
        {#each raceAptitudes as item (item.id)}
          {@render aptitudeTile(item)}
        {/each}
      </div>
    {:else if !compact && aptitudeItems.length}
      <AptitudeGrid
        label={`Aptitudes for ${node.label}`}
        items={aptitudeItems}
        compact
        stretch
        gradeSize="xxs"
      />
    {/if}
    {#if compact && node.layer === 0 && flows && breakdown}
      <div
        class="compact-affinity"
        title={`Total affinity ${affinity}: ${breakdown.base} base + ${breakdown.race} race`}
      >
        <Icon
          name="heart"
          size={14}
        />
        <strong>{affinity}</strong>
      </div>
    {/if}
    {#if !compact && children}
      {@render children()}
    {/if}
    {#if node.layer > 0 && node.layer < 3}
      {#if compact}
        <div
          class="compact-pink"
          aria-label={`Pink spark for ${node.label}`}
        >
          <SelectField
            id={`${node.position}-compact-pink`}
            label="Pink spark"
            hideLabel
            options={[{ value: '', label: 'Pink spark' }, ...pinkOptions]}
            value={pinks[0]?.factorId ? String(pinks[0].factorId) : ''}
            onchange={(value) => setPinkAt(0, value)}
          />
          {#if pinks[0]}
            <SegmentedControl
              label="Stars"
              options={pinkLevelOptions}
              value={String(pinks[0].level)}
              compact
              onchange={(value) => setPinkLevelAt(0, value)}
            />
          {/if}
        </div>
      {:else}
        <section
          class="sparks"
          aria-label={`Sparks for ${node.label}`}
        >
          <header class="node-toolbar">
            {#if breakdown}
              <div
                class="affinity-breakdown"
                role="group"
                aria-label="Spark affinity breakdown"
                title={`Spark affinity ${affinity}: ${breakdown.base} base + ${breakdown.race} race`}
              >
                <span class="spark-affinity">
                  <strong>{affinity}</strong>
                  <Icon
                    name="star"
                    size={12}
                  />
                </span>
                <span>=</span>
                <span class="base">
                  <b>{breakdown.base}</b>
                  Base
                </span>
                <span>+</span>
                <span class="race">
                  <b>{breakdown.race}</b>
                  Race
                </span>
              </div>
            {/if}
            <span class="race-action">
              <Button
                variant="secondary"
                size="sm"
                icon="trophy"
                ariaLabel={`Edit race wins for ${node.label}`}
                onclick={onraces}
              >
                <span class="race-label">Race wins</span>
                {node.winSaddleIds.length}
              </Button><Button
                variant="secondary"
                size="sm"
                onclick={onmodechange}
              >
                {perRun ? 'Per Run' : 'Per Inh.'}
              </Button>
            </span>
          </header>
          {#if sortedSparks.length === 0}
            <small>No sparks on this character</small>
          {:else}
            {#each primarySparks as { spark, index }}
              <SparkItem
                name={spark.name || decodeFactor(spark.factorId * 10 + spark.level).name}
                level={spark.level}
                tone={tone(spark.type)}
                chance={`${plannerSparkChance(spark, affinity, perRun).toFixed(2)}%`}
                compact
                removeLabel={`Remove ${spark.name} from ${node.label}`}
                onremove={() =>
                  onsparkschange?.(node.sparks.filter((_, current) => current !== index))}
              />
            {/each}
            {#if whiteSparks.length > 0 && showWhites}
              {#each whiteSparks as { spark, index }}
                <SparkItem
                  name={spark.name || decodeFactor(spark.factorId * 10 + spark.level).name}
                  level={spark.level}
                  tone={tone(spark.type)}
                  chance={`${plannerSparkChance(spark, affinity, perRun).toFixed(2)}%`}
                  compact
                  removeLabel={`Remove ${spark.name} from ${node.label}`}
                  onremove={() =>
                    onsparkschange?.(node.sparks.filter((_, current) => current !== index))}
                />
              {/each}
            {/if}
          {/if}
          <div class="sparks-controls">
            <SparkAddControl
              id={`spark-add-${node.position}`}
              label={node.label}
              options={factors}
              {...$factorLoadingState}
              onadd={addSpark}
            />
            {#if whiteSparks.length > 0}
              <Button
                variant="ghost"
                size="sm"
                icon={showWhites ? 'eye-off' : 'eye'}
                ariaExpanded={showWhites}
                onclick={() => (showWhites = !showWhites)}
              >
                {showWhites
                  ? `Hide whites (${whiteSparks.length})`
                  : `Show whites (${whiteSparks.length})`}
              </Button>
            {/if}
          </div>
        </section>
      {/if}
    {/if}
  {:else}
    <div class="node-heading">
      <div class="empty-identity">
        <Icon
          name={node.layer === 0 ? 'user' : 'lineage'}
          size={22}
        />
        <div>
          <strong>{node.label}</strong>
          <small>
            {node.layer === 0
              ? 'Who are you training?'
              : node.layer === 1
                ? 'Import a lineage or plan your own'
                : 'Choose an ancestor'}
          </small>
        </div>
      </div>
      <div class="empty-actions">
        {#if node.layer > 0 && node.layer < 3}
          <Button
            size="sm"
            variant="secondary"
            icon="veterans"
            ariaLabel={`Pick Veteran for ${node.label}`}
            onclick={onveteran}
          >
            Pick veteran
          </Button>
        {/if}
        <Button
          size="sm"
          variant={node.layer === 0 ? 'primary' : 'secondary'}
          icon="add"
          ariaLabel={`Choose ${node.label}`}
          {onclick}
        >
          Choose Uma
        </Button>
        {#if node.layer === 0}
          <Button
            size="sm"
            variant="ghost"
            icon="veterans"
            ariaLabel={`Pick Veteran for ${node.label}`}
            onclick={onveteran}
          >
            Use veteran
          </Button>
        {/if}
        {#if hasDescendants && onclearbranch}
          <Button
            size="sm"
            variant="danger"
            icon="lineage-remove"
            ariaLabel={`Remove ${node.label} tree`}
            title={`Remove all ancestors under ${node.label}`}
            onclick={onclearbranch}
          >
            Remove tree
          </Button>
        {/if}
      </div>
    </div>
    {#if node.layer === 3}
      {@render greatPink()}
    {/if}
  {/if}
</article>

<style>
  @import './lineage-planner-node.css';
</style>
