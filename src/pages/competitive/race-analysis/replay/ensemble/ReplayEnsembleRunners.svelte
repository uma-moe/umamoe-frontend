<script
  module
  lang="ts"
>
  export interface EnsembleRunnerGroup {
    id: string;
    label: string;
    color?: string;
    own?: boolean;
    indices: number[];
  }
</script>

<script lang="ts">
  import Artwork from '@/components/game/Artwork.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';
  import { theme } from '@/stores/theme';
  import type { ReplayState } from '../replay-state.svelte';
  import EnsembleDotSwatch from './EnsembleDotSwatch.svelte';
  import { ensembleDotStyle } from './ensemble-dots';

  let {
    replay,
    raceCount,
    selected = $bindable('0'),
    groups,
    picked,
    winRates
  }: {
    replay: ReplayState;
    raceCount: number;
    selected?: string;
    groups?: EnsembleRunnerGroup[];
    picked?: number[];
    /** Per-runner win rate in percent (0 to 100), indexed by runner.index. */
    winRates?: number[];
  } = $props();

  const dark = $derived($theme === 'dark');
  const runners = $derived(replay.capture.runners);
  const visibleCount = $derived(replay.ensembleVisibleIndices.length);
  const allVisible = $derived(visibleCount === runners.length);

  const effectiveGroups = $derived.by((): EnsembleRunnerGroup[] => {
    if (groups && groups.length >= 2) return groups;

    const byTeam = new Map<number, number[]>();
    for (const runner of runners) {
      const team = Number(runner.raw.team_id);
      if (!Number.isInteger(team) || team <= 0) continue;

      const list = byTeam.get(team) ?? [];
      list.push(runner.index);
      byTeam.set(team, list);
    }

    if (byTeam.size < 2) return [];

    return [...byTeam.entries()].map(([team, indices], position) => ({
      id: 'team-' + team,
      label: 'Team ' + (position + 1),
      indices
    }));
  });

  const orderedRunners = $derived.by(() => {
    if (effectiveGroups.length >= 2) {
      const grouped = effectiveGroups.flatMap((group) =>
        group.indices.flatMap((index) => {
          const runner = runners.find((item) => item.index === index);
          return runner ? [runner] : [];
        })
      );

      if (grouped.length === runners.length) return grouped;
    }

    return runners;
  });

  const topTwoIndices = $derived.by(() => {
    if (runners.length <= 2) return runners.map((runner) => runner.index);

    if (winRates && winRates.length === runners.length) {
      return [...runners]
        .sort((a, b) => (winRates[b.index] ?? 0) - (winRates[a.index] ?? 0) || a.index - b.index)
        .slice(0, 2)
        .map((runner) => runner.index);
    }

    return runners.slice(0, 2).map((runner) => runner.index);
  });

  const validPicked = $derived(
    (picked ?? []).filter((index) => runners.some((runner) => runner.index === index))
  );

  const showPickedAction = $derived(validPicked.length > 0 && validPicked.length < runners.length);

  const opacityHint = $derived.by(() => {
    if (replay.ensembleDisplay === 'density') return '2D density contours with median markers';
    if (replay.ensembleDisplay === 'spread') {
      return 'Bell curve with middle 50% and 80% range';
    }

    return `Peak-lit density (${raceCount} races)`;
  });

  function formatRate(rate: number | undefined): string | undefined {
    if (rate === undefined || !Number.isFinite(rate)) return undefined;
    return (rate >= 10 || rate === 0 ? rate.toFixed(0) : rate.toFixed(1)) + '%';
  }

  const runnerColumns = $derived.by(() => {
    const count = orderedRunners.length;
    if (count <= 2) return Math.max(1, count);
    if (count === 4) return 2;
    if (count % 4 === 0 && count <= 16) return 4;
    return 3;
  });

  const hoveredSet = $derived(replay.ensembleHovered);
  const hasSpotlight = $derived(
    hoveredSet.size > 0 && [...hoveredSet].some((index) => replay.isEnsembleRunnerVisible(index))
  );

  function hoverOne(index: number) {
    replay.setEnsembleHovered([index]);
  }

  function hoverTeam(indices: number[]) {
    replay.setEnsembleHovered(indices);
  }

  function clearHover() {
    replay.clearEnsembleHovered();
  }

  function toggleUma(index: number, solo: boolean) {
    if (solo) {
      replay.soloEnsembleRunner(index);
      selected = String(index);
      return;
    }

    const wasVisible = replay.isEnsembleRunnerVisible(index);
    replay.toggleEnsembleRunner(index);

    if (!wasVisible) {
      selected = String(index);
      return;
    }

    if (Number(selected) === index) {
      const nextVisible = replay.ensembleVisibleIndices[0];
      if (nextVisible !== undefined) selected = String(nextVisible);
    }
  }

  function applySelection(indices: number[]) {
    replay.setEnsembleVisibleRunners(indices);
    if (indices[0] !== undefined) selected = String(indices[0]);
  }

  function toggleTeam(group: EnsembleRunnerGroup) {
    replay.toggleEnsembleTeam(group.indices);
    const active = replay.ensembleVisibleIndices;
    if (active.length > 0 && !active.includes(Number(selected))) {
      selected = String(active[0]);
    }
  }
</script>

<section
  class="ensemble-runners"
  aria-label="Toggle Umas on race display"
>
  <div class="runners-header">
    <div class="runners-meta">
      <div class="runners-summary">
        <strong>
          {#if allVisible}
            All {runners.length} Umas
          {:else}
            {visibleCount} of {runners.length} Umas
          {/if}
        </strong>
        <span class="opacity-note">{opacityHint}</span>
      </div>
      {#if effectiveGroups.length >= 2}
        <div
          class="team-toggles"
          role="group"
          aria-label="Toggle teams"
          onpointerleave={clearHover}
        >
          {#each effectiveGroups as group (group.id)}
            {@const shownInTeam = group.indices.filter((index) =>
              replay.isEnsembleRunnerVisible(index)
            ).length}
            {@const teamActive = shownInTeam > 0}
            <button
              type="button"
              class="team-chip"
              class:active={teamActive}
              class:partial={shownInTeam > 0 && shownInTeam < group.indices.length}
              style:--team-accent={group.color}
              aria-pressed={shownInTeam === 0
                ? false
                : shownInTeam === group.indices.length
                  ? true
                  : 'mixed'}
              onpointerenter={() => hoverTeam(group.indices)}
              onfocus={() => hoverTeam(group.indices)}
              onblur={clearHover}
              onclick={() => toggleTeam(group)}
            >
              {#if group.color}
                <span
                  class="team-pip"
                  aria-hidden="true"
                ></span>
              {/if}
              <span>{group.label}</span>
              {#if group.own}
                <span class="own-badge">You</span>
              {/if}
              <small>{shownInTeam}/{group.indices.length}</small>
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <div
      class="quick-actions"
      role="group"
      aria-label="Quick Uma selection"
    >
      <Button
        variant="secondary"
        size="sm"
        disabled={allVisible}
        onclick={replay.showAllEnsembleRunners}
      >
        All
      </Button>
      {#if showPickedAction}
        <Button
          variant="secondary"
          size="sm"
          title="Show only the runners picked for comparison"
          onclick={() => applySelection(validPicked)}
        >
          Picked ({validPicked.length})
        </Button>
      {/if}
      {#if runners.length > 2}
        <Button
          variant="secondary"
          size="sm"
          title="Compare the top two Umas"
          onclick={() => applySelection(topTwoIndices)}
        >
          Top 2
        </Button>
      {/if}
      <Button
        variant="secondary"
        size="sm"
        disabled={visibleCount === 0}
        onclick={replay.hideAllEnsembleRunners}
      >
        None
      </Button>
    </div>
  </div>

  <div
    class="uma-toggles"
    class:spotlight={hasSpotlight}
    style:--runner-cols={runnerColumns}
    role="group"
    aria-label="Uma visibility toggles"
    onpointerleave={clearHover}
  >
    {#each orderedRunners as runner (runner.index)}
      {@const style = ensembleDotStyle(runner.index, dark)}
      {@const visible = replay.isEnsembleRunnerVisible(runner.index)}
      {@const spotlighted = hoveredSet.has(runner.index)}
      {@const rate = formatRate(winRates?.[runner.index])}
      <button
        type="button"
        class="uma-chip"
        class:visible
        class:spotlighted
        class:followed={Number(selected) === runner.index}
        style:--uma-dot={style.color}
        aria-pressed={visible}
        data-ensemble-runner-toggle={runner.index}
        title={runner.name +
          ' (' +
          style.label +
          '). Hover to spotlight, click to toggle, Shift-click to solo.'}
        onpointerenter={() => hoverOne(runner.index)}
        onfocus={() => hoverOne(runner.index)}
        onblur={clearHover}
        onclick={(event) => toggleUma(runner.index, event.shiftKey)}
      >
        <EnsembleDotSwatch
          shape={style.shape}
          color={style.color}
          size={13}
        />
        <Artwork
          src={portrait(runner.cardId)}
          alt=""
          size="xs"
        />
        <span class="uma-name">{runner.name}</span>
        {#if rate !== undefined}
          <span class="uma-rate">{rate}</span>
        {/if}
      </button>
    {/each}
  </div>
</section>

<style>
  @import './replay-ensemble-runners.css';
</style>
