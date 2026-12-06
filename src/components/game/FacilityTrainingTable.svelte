<script
  lang="ts"
  module
>
  export type GainDisplayMode = 'raw' | 'compensated' | 'both';

  export interface FacilityTableRowPrefs {
    currentStats: boolean;
    totalGain: boolean;
    statBreakdown: boolean;
    skillPoints: boolean;
    energy: boolean;
    failRate: boolean;
    rainbows: boolean;
    usefulBond: boolean;
    evScore: boolean;
    partners: boolean;
  }

  export const DEFAULT_FACILITY_ROW_PREFS: FacilityTableRowPrefs = {
    currentStats: true,
    totalGain: true,
    statBreakdown: true,
    skillPoints: true,
    energy: true,
    failRate: true,
    rainbows: true,
    usefulBond: true,
    evScore: true,
    partners: true
  };
</script>

<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
  import SkillPoints from './SkillPoints.svelte';
  import {
    CAREER_STAT_KEYS,
    type CareerFacilityColumn,
    type CareerScheduledRace
  } from './career-types';

  interface Props {
    columns: CareerFacilityColumn[];
    gainMode?: GainDisplayMode;
    rows?: FacilityTableRowPrefs;
    selectedFacility?: number | null;
    hoveredFacility?: number | null;
    energy?: number | null;
    maxEnergy?: number | null;
    mood?: number | null;
    consecutiveRaces?: number;
    hasNegativeCondition?: boolean;
    deckBonuses?: CareerDeckBonuses | null;
    bestRaceToday?: CareerOptionalRaceToday | null;
    goalRaceToday?: CareerScheduledRace | null;
    onselectfacility?: (facilityIndex: number | null) => void;
    onhoverfacility?: (facilityIndex: number | null) => void;
    ongainmodechange?: (mode: GainDisplayMode) => void;
    onrowschange?: (next: FacilityTableRowPrefs) => void;
    onopenraces?: () => void;
  }

  let {
    columns,
    gainMode = $bindable<GainDisplayMode>('compensated'),
    rows = $bindable<FacilityTableRowPrefs>({ ...DEFAULT_FACILITY_ROW_PREFS }),
    selectedFacility = null,
    hoveredFacility = null,
    energy = null,
    maxEnergy = null,
    mood = null,
    consecutiveRaces = 0,
    hasNegativeCondition = false,
    deckBonuses = null,
    bestRaceToday = null,
    goalRaceToday = null,
    onselectfacility,
    onhoverfacility,
    ongainmodechange,
    onrowschange,
    onopenraces
  }: Props = $props();

  const gainModeOptions = [
    { value: 'compensated', label: 'Overcap' },
    { value: 'raw', label: 'Raw' },
    { value: 'both', label: 'Both' }
  ];

  const rowToggles: Array<{ key: keyof FacilityTableRowPrefs; label: string }> = [
    { key: 'currentStats', label: 'Current stats' },
    { key: 'totalGain', label: 'Total gain' },
    { key: 'statBreakdown', label: 'Stat split' },
    { key: 'skillPoints', label: 'Skill points' },
    { key: 'energy', label: 'Energy delta' },
    { key: 'failRate', label: 'Fail %' },
    { key: 'rainbows', label: 'Rainbow / Hint' },
    { key: 'usefulBond', label: 'Useful bond' },
    { key: 'evScore', label: 'EV score' },
    { key: 'partners', label: 'Partners' }
  ];

  function toggleRow(key: keyof FacilityTableRowPrefs, checked: boolean): void {
    rows = { ...rows, [key]: checked };
    onrowschange?.(rows);
  }

  function handleSelectColumn(facilityIndex: number): void {
    const next = selectedFacility === facilityIndex ? null : facilityIndex;
    onselectfacility?.(next);
  }

  function failTone(rate: number | null): string {
    if (rate === null || rate <= 0) return 'cell-muted';
    if (rate >= 15) return 'tone-danger';
    return 'tone-warn';
  }

  function energyTone(delta: number | null): string {
    if (delta === null || delta === 0) return 'cell-muted';
    if (delta > 0) return 'tone-good';
    if (delta <= -22) return 'tone-warn';
    return '';
  }

  let failedPartnerImages = $state.raw<Set<string>>(new Set());

  const hasScenarioNotes = $derived(columns.some((col) => Boolean(col.scenarioNote)));
  const hasRainbowOrHint = $derived(
    columns.some((col) => col.rainbowCount > 0 || col.hintCount > 0)
  );
  const activePreviewFac = $derived(hoveredFacility ?? selectedFacility);
  const bestTrainFail = $derived(
    columns.find((col) => col.isRecommended)?.failRate ?? columns[0]?.failRate ?? 0
  );
  const restWarning = $derived(
    energy !== null &&
      ((energy <= 35 && (bestTrainFail ?? 0) >= 10) || (energy <= 45 && (bestTrainFail ?? 0) >= 15))
  );
  const restAfterAvg = $derived(
    energy !== null && maxEnergy !== null ? Math.min(maxEnergy, energy + 50) : null
  );
  const restWasteAvg = $derived(
    energy !== null && maxEnergy !== null ? Math.max(0, energy + 50 - maxEnergy) : 0
  );
  const showAltBar = $derived(
    energy !== null ||
      Boolean(goalRaceToday) ||
      Boolean(bestRaceToday) ||
      Boolean(deckBonuses?.hasMasterData)
  );

  function formatCompactFans(fans: number | null): string {
    if (fans === null || fans <= 0) return '';
    if (fans >= 1000) {
      const k = fans / 1000;
      return `+${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k fans`;
    }
    return `+${fans} fans`;
  }

  function raceGradeTone(grade: string | undefined): string {
    const clean = (grade ?? '').toLowerCase();
    if (clean === 'g1') return 'grade--g1';
    if (clean === 'g2') return 'grade--g2';
    if (clean === 'g3') return 'grade--g3';
    return 'grade--op';
  }

  function markPartnerImageFailed(src: string): void {
    if (failedPartnerImages.has(src)) return;
    const next = new Set(failedPartnerImages);
    next.add(src);
    failedPartnerImages = next;
  }

  function partnerMonogram(name: string, explicit?: string): string {
    if (explicit) return explicit;
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  function formatSigned(value: number | null): string {
    if (value === null) return '-';
    return value > 0 ? `+${value}` : String(value);
  }
</script>

<section
  class="training-card"
  aria-label="Facility training analysis"
>
  <header class="training-head">
    <div class="training-title">
      <h3>Training Matrix</h3>
      <InspectPopover
        label="Training matrix metrics"
        openOnHover
      >
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <div class="training-info-copy">
          <strong>Overcap compensation</strong>
          <span>
            Stats above 1200 cost twice as much raw gain, so gains crossing 1200 are doubled to
            reflect true stat value.
          </span>
          <strong>Useful bond</strong>
          <span>
            Counts bond gain below each partner cutoff (80 for standard supports, 60 for Director
            Akikawa and scenario friends), including Charming (+2) and hint (+5) bonuses.
          </span>
          <strong>EV score</strong>
          <span>
            Risk-adjusted expected value weighting stat gains, skill points, useful bond, rainbows,
            energy, and failure risk. Click any column header to preview its energy delta.
          </span>
        </div>
      </InspectPopover>
      <span class="training-subtitle">Click column to preview</span>
    </div>

    <div class="training-controls">
      <span class="control-kicker">Gains</span>
      <SegmentedControl
        label="Stat gain display"
        compact
        options={gainModeOptions}
        value={gainMode}
        onchange={(next) => {
          gainMode = next as GainDisplayMode;
          ongainmodechange?.(gainMode);
        }}
      />
      <InspectPopover
        label="Configure visible rows"
        align="end"
      >
        {#snippet trigger()}
          <span
            class="rows-trigger"
            title="Choose visible table rows"
          >
            <Icon
              name="tune"
              size={14}
            />
          </span>
        {/snippet}
        <p class="training-popover-title">Visible rows</p>
        <div class="training-rows-grid">
          {#each rowToggles as item (item.key)}
            <Checkbox
              id={`training-row-${item.key}`}
              label={item.label}
              variant="field"
              checked={rows[item.key]}
              onchange={(checked) => toggleRow(item.key, checked)}
            />
          {/each}
        </div>
      </InspectPopover>
    </div>
  </header>

  <div class="training-table-wrap">
    <table
      class="training-table"
      class:is-six-col={columns.length >= 6}
    >
      <thead>
        <tr>
          <th
            scope="col"
            class="col-label"
          >
            Facility
          </th>
          {#each columns as col (col.id)}
            <th
              scope="col"
              class="fac-head-cell"
              class:is-recommended={col.isRecommended}
              class:is-selected={activePreviewFac === col.facilityIndex}
              onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
              onmouseleave={() => onhoverfacility?.(null)}
            >
              <Button
                variant="ghost"
                size="sm"
                ariaPressed={selectedFacility === col.facilityIndex}
                title={`Preview ${col.label} training energy & bond gains`}
                onclick={() => handleSelectColumn(col.facilityIndex)}
              >
                <span class="fac-head-content">
                  <span class="fac-head-top">
                    {#if col.icon}
                      <img
                        src={statIcon(col.icon)}
                        alt=""
                        decoding="async"
                      />
                    {/if}
                    <span class="fac-label-full">{col.label}</span>
                    {#if col.isRecommended}
                      <span
                        class="best-pill"
                        title="Highest EV training this turn"
                      >
                        BEST
                      </span>
                    {/if}
                  </span>
                  <span class="fac-head-meta">
                    {#if col.level !== null}
                      <span>Lv.{col.level}</span>
                      {#if col.trainingsToNextLevel === 0}
                        <span
                          class="lvl-prog-pill lvl-prog-pill--max"
                          title="Facility at maximum level (Lv.5)"
                        >
                          MAX
                        </span>
                      {:else if col.trainingsToNextLevel !== null && col.trainingsToNextLevel !== undefined}
                        <span
                          class="lvl-prog-pill"
                          class:lvl-prog-pill--soon={col.trainingsToNextLevel === 1}
                          title={col.trainingsToNextLevelExact
                            ? `${col.trainingsToNextLevel} more ${col.trainingsToNextLevel === 1 ? 'training' : 'trainings'} to reach Lv.${col.level + 1} (upgrades every 4 trainings)`
                            : `At most ${col.trainingsToNextLevel} more ${col.trainingsToNextLevel === 1 ? 'training' : 'trainings'} to reach Lv.${col.level + 1} (tracked since companion attached)`}
                        >
                          {col.trainingsToNextLevelExact
                            ? `${col.trainingsToNextLevel}→Lv.${col.level + 1}`
                            : `≤${col.trainingsToNextLevel}→Lv.${col.level + 1}`}
                        </span>
                      {/if}
                    {:else}
                      <span>Special</span>
                    {/if}
                  </span>
                </span>
              </Button>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#if rows.currentStats}
          <tr>
            <th scope="row">Current</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.currentStat !== null}
                  <span
                    class="cell-main"
                    class:tone-warn={col.statCap !== null && col.currentStat >= col.statCap - 60}
                  >
                    {col.currentStat}
                  </span>
                  {#if col.statCap !== null}
                    <span class="cell-sub">/{col.statCap}</span>
                  {/if}
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.totalGain}
          <tr>
            <th scope="row">Total Gain</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if gainMode === 'raw'}
                  <span class="cell-main">+{col.totalRawGain}</span>
                {:else if gainMode === 'compensated'}
                  <span class="cell-main">+{col.totalCompensatedGain}</span>
                {:else}
                  <span class="cell-inline">
                    <span class="cell-main">+{col.totalCompensatedGain}</span>
                    {#if col.totalCompensatedGain !== col.totalRawGain}
                      <span class="cell-sub">raw +{col.totalRawGain}</span>
                    {/if}
                  </span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.statBreakdown}
          <tr>
            <th scope="row">Stat Split</th>
            {#each columns as col (col.id)}
              {@const gains = gainMode === 'raw' ? col.rawGains : col.compensatedGains}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                <div class="stat-split-list">
                  {#each CAREER_STAT_KEYS as statKey, idx (statKey)}
                    {@const statGain = gains[idx] ?? 0}
                    {#if statGain > 0}
                      <span
                        class="stat-split-item"
                        title={`${statKey} +${statGain}`}
                      >
                        <img
                          src={statIcon(statKey)}
                          alt=""
                          decoding="async"
                        />
                        <span>+{statGain}</span>
                      </span>
                    {/if}
                  {/each}
                  {#if gains.every((v) => v <= 0)}
                    <span class="cell-muted">-</span>
                  {/if}
                </div>
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.skillPoints}
          <tr>
            <th scope="row">Skill Pts</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.skillPointGain !== null && col.skillPointGain > 0}
                  <span class="sp-cell">
                    <span>+</span>
                    <SkillPoints value={col.skillPointGain} />
                  </span>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.energy}
          <tr>
            <th scope="row">Energy</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                <span class="cell-inline">
                  <span class={`cell-main ${energyTone(col.energyDelta)}`}>
                    {formatSigned(col.energyDelta)}
                  </span>
                  {#if col.energyRatio !== null && col.energyRatio > 0}
                    <span
                      class="cell-sub"
                      title="Compensated stat gain per energy spent"
                    >
                      {col.energyRatio.toFixed(1)}/E
                    </span>
                  {/if}
                </span>
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.failRate}
          <tr>
            <th scope="row">Fail %</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.failRate !== null}
                  <span class={`cell-main ${failTone(col.failRate)}`}>{col.failRate}%</span>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.rainbows && hasRainbowOrHint}
          <tr>
            <th scope="row">Rainbow / Hint</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.rainbowCount > 0 || col.hintCount > 0}
                  <span class="rainbow-cell">
                    {#if col.rainbowCount > 0}
                      <span
                        class="bonus-badge bonus-badge--rainbow"
                        title={`${col.rainbowCount} friendship training rainbow(s)`}
                      >
                        ★×{col.rainbowCount}
                      </span>
                    {/if}
                    {#if col.hintCount > 0}
                      <span
                        class="bonus-badge bonus-badge--hint"
                        title={`${col.hintCount} skill hint(s) available`}
                      >
                        !{col.hintCount} Hint
                      </span>
                    {/if}
                  </span>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.usefulBond}
          <tr>
            <th scope="row">Bond Gain</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.usefulBondGain > 0 || col.totalBondGain > 0}
                  <span class="cell-inline">
                    <span
                      class="cell-main"
                      class:tone-bond-gain={col.usefulBondGain > 0}
                      class:cell-muted={col.usefulBondGain === 0}
                    >
                      {col.usefulBondGain > 0 ? `+${col.usefulBondGain}` : '0'}
                    </span>
                    {#if col.totalBondGain !== col.usefulBondGain}
                      <span class="cell-sub">tot +{col.totalBondGain}</span>
                    {/if}
                  </span>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.evScore}
          <tr>
            <th scope="row">EV Score</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                <span
                  class="cell-main"
                  class:tone-good={col.isRecommended}
                >
                  {Math.round(col.evScore)}
                </span>
              </td>
            {/each}
          </tr>
        {/if}

        {#if hasScenarioNotes}
          <tr>
            <th scope="row">Scenario</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.scenarioNote}
                  <span
                    class="scenario-note-pill"
                    class:tone-info={col.scenarioTone === 'accent'}
                    class:tone-good={col.scenarioTone === 'success'}
                    class:tone-warn={col.scenarioTone === 'warning'}
                  >
                    {col.scenarioNote}
                  </span>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}

        {#if rows.partners}
          <tr>
            <th scope="row">Partners</th>
            {#each columns as col (col.id)}
              <td
                class:is-recommended={col.isRecommended}
                class:is-selected={activePreviewFac === col.facilityIndex}
                onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                onmouseleave={() => onhoverfacility?.(null)}
              >
                {#if col.partners.length > 0}
                  <div
                    class="partner-stack"
                    class:is-dense={col.partners.length >= 4}
                  >
                    {#each col.partners as partner (`${col.id}-${partner.id}`)}
                      {@const showImg = Boolean(
                        partner.image && !failedPartnerImages.has(partner.image)
                      )}
                      <span
                        class="partner-entry"
                        title={`${partner.name}: Bond ${partner.bond} -> ${Math.min(100, partner.bond + partner.bondGain)} (+${partner.bondGain})${partner.unlocksRainbow ? ', Unlocks Rainbow!' : partner.reachesCutoff ? ', Reaches cutoff!' : ''}${partner.isRainbow ? ', Active Rainbow' : partner.isRainbowReady ? ', Rainbow possible (80+)' : ''}${partner.hasHint ? ', Hint' : ''}`}
                      >
                        <span
                          class="partner-chip"
                          class:partner-chip--npc={partner.isSpecialNpc && !showImg}
                          class:partner-chip--npc-art={partner.isSpecialNpc && showImg}
                          class:partner-chip--rainbow={partner.isRainbow}
                          class:partner-chip--rainbow-ready={!partner.isRainbow &&
                            Boolean(partner.isRainbowReady)}
                        >
                          {#if showImg && partner.image}
                            <img
                              src={partner.image}
                              alt={partner.name}
                              decoding="async"
                              onerror={() => markPartnerImageFailed(partner.image!)}
                            />
                          {:else}
                            <span>{partnerMonogram(partner.name, partner.initials)}</span>
                          {/if}
                          {#if partner.isRainbow}
                            <span class="partner-indicator"></span>
                          {/if}
                          {#if partner.hasHint}
                            <span class="partner-indicator partner-indicator--hint"></span>
                          {/if}
                        </span>
                        {#if partner.bondGain > 0}
                          <span
                            class="partner-gain"
                            class:partner-gain--useful={partner.usefulBondGain > 0 &&
                              !partner.reachesCutoff &&
                              !partner.unlocksRainbow}
                            class:partner-gain--rainbow={Boolean(partner.unlocksRainbow)}
                            class:partner-gain--cutoff={partner.reachesCutoff &&
                              !partner.unlocksRainbow}
                          >
                            {partner.unlocksRainbow || partner.reachesCutoff
                              ? `★+${partner.bondGain}`
                              : `+${partner.bondGain}`}
                          </span>
                        {/if}
                      </span>
                    {/each}
                  </div>
                {:else}
                  <span class="cell-muted">-</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/if}
      </tbody>
    </table>
  </div>

  {#if showAltBar}
    <div
      class="training-alt-bar"
      aria-label="Rest, Infirmary, and Race turn alternatives"
    >
      <div class="alt-left">
        {#if energy !== null && maxEnergy !== null}
          <span
            class="alt-pill"
            class:alt-pill--warn={restWarning}
            title={`Rest averages +50 Energy (30 / 50 / 70). Current ${energy}/${maxEnergy} -> ~${restAfterAvg}${restWasteAvg > 0 ? ` (${restWasteAvg} avg overcap waste)` : ''}.`}
          >
            <strong>Rest</strong>
            <span>+50E avg</span>
            {#if restWasteAvg >= 15}
              <span class="alt-muted">({restWasteAvg} waste)</span>
            {:else if restWarning}
              <span class="alt-warn-tag">Safe</span>
            {/if}
          </span>
        {/if}
        {#if mood !== null && mood < 5}
          <span
            class="alt-pill"
            class:alt-pill--warn={mood <= 3}
            title={`Mood is ${mood}/5 — Recreation raises mood (+1..+2) and boosts all future training multipliers`}
          >
            <strong>Rec</strong>
            <span>+Mood</span>
          </span>
        {/if}
        {#if hasNegativeCondition}
          <span
            class="alt-pill alt-pill--danger"
            title="Active negative status condition — Infirmary cures it and restores +20 Energy"
          >
            <strong>Infirmary</strong>
            <span>Cures debuff · +20E</span>
          </span>
        {/if}
      </div>

      <div class="alt-right">
        {#if goalRaceToday && goalRaceToday.rewardEstimate}
          {@const rw = goalRaceToday.rewardEstimate}
          <button
            type="button"
            class="alt-race-btn alt-race-btn--goal"
            onclick={() => onopenraces?.()}
            title={deckBonuses?.hasMasterData
              ? `Goal race today: ${goalRaceToday.badge.name}. Expected 1st-place rewards with +${deckBonuses.raceBonusPct}% Race Bonus.`
              : `Goal race today: ${goalRaceToday.badge.name}. Base 1st-place rewards (local master.mdb needed for deck Race Bonus).`}
          >
            <span class="alt-tag alt-tag--goal">Goal</span>
            <strong class="alt-race-name">
              {goalRaceToday.badge.shortName ?? goalRaceToday.badge.name}
            </strong>
            <span class="alt-race-gain">{rw.statLabel} · +{rw.spGain} SP</span>
            <span class="alt-race-energy">{rw.energyDelta}E</span>
          </button>
        {:else if bestRaceToday}
          {@const rw = bestRaceToday.reward}
          <button
            type="button"
            class="alt-race-btn"
            class:alt-race-btn--gate={rw.clearsFanGate}
            class:alt-race-btn--risk={consecutiveRaces >= 2}
            onclick={() => onopenraces?.()}
            title={`Best optional race today (${bestRaceToday.name})${consecutiveRaces >= 2 ? ` · Warning: ${consecutiveRaces + 1} consecutive races risks fatigue (-stats & mood down)!` : ''}. Click to view all available races and schedule.`}
          >
            <span class={`alt-tag ${raceGradeTone(bestRaceToday.grade)}`}>
              {bestRaceToday.grade}
            </span>
            <strong class="alt-race-name">{bestRaceToday.shortName}</strong>
            <span class="alt-race-gain">
              {rw.statLabel} · +{rw.spGain} SP{#if rw.fanGain}
                · {formatCompactFans(rw.fanGain)}{/if}
            </span>
            <span class="alt-race-energy">{rw.energyDelta}E</span>
            {#if consecutiveRaces >= 2}
              <span class="alt-risk-pill">
                {consecutiveRaces === 2 ? '3rd' : `${consecutiveRaces + 1}th`} Race!
              </span>
            {:else if rw.clearsFanGate}
              <span class="alt-gate-pill">Fan Gate</span>
            {:else if bestRaceToday.hasG1Spark}
              <span class="alt-spark-pill">G1 Spark</span>
            {/if}
          </button>
        {:else if deckBonuses?.hasMasterData}
          <span
            class="alt-pill"
            title={deckBonuses.nextRaceBreakpoint
              ? `Deck Race Bonus +${deckBonuses.raceBonusPct}% (need +${deckBonuses.nextRaceBreakpoint.deficitPct}% for ${deckBonuses.nextRaceBreakpoint.targetPct}% breakpoint: ${deckBonuses.nextRaceBreakpoint.benefit}). Fan Bonus +${deckBonuses.fanBonusPct}%.`
              : `Deck Race Bonus +${deckBonuses.raceBonusPct}% · Fan Bonus +${deckBonuses.fanBonusPct}%`}
          >
            <strong>Race</strong>
            <span>+{deckBonuses.raceBonusPct}% Bonus · +{deckBonuses.fanBonusPct}% Fans</span>
          </span>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  @import './facility-training-table.css';

  .rows-trigger {
    width: 26px;
    height: 26px;
    display: inline-grid;
    place-items: center;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .rows-trigger:hover {
    color: var(--color-text);
    border-color: var(--border-secondary);
  }
</style>
