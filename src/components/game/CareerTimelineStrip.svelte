<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import {
    CAREER_STAT_KEYS,
    type CareerTimelineMilestone,
    type CareerTurnLogEntry
  } from './career-types';

  interface Props {
    turn: number;
    maxTurns: number;
    milestones: CareerTimelineMilestone[];
    turnLog: CareerTurnLogEntry[];
  }

  let { turn, maxTurns, milestones, turnLog }: Props = $props();

  let logOpen = $state(false);
  let cardEl = $state<HTMLElement>();

  type TimelineCategory = 'goal' | 'summer' | 'scenario' | 'reserved' | 'fans';

  interface TimelineBlock {
    id: string;
    leftPct: number;
    widthPct: number;
    category: TimelineCategory;
    isPast: boolean;
    isCurrent: boolean;
    isSpan: boolean;
    lane: 'full' | 'top' | 'bottom';
    tooltip: string;
  }

  interface CareerSection {
    id: string;
    label: string;
    startTurn: number;
    endTurn: number;
    spanTurns: number;
    kind: 'year' | 'finals';
    elapsedPct: number;
    cursorPct: number | null;
    cursorWidthPct: number;
    isActive: boolean;
    isComplete: boolean;
    blocks: TimelineBlock[];
    finalsSlots: Array<{
      turn: number;
      isRace: boolean;
      isPast: boolean;
      isCurrent: boolean;
      shortTag: string;
      tooltip: string;
    }> | null;
  }

  const safeMaxTurns = $derived(Math.max(1, maxTurns));
  const turnsRemaining = $derived(Math.max(0, safeMaxTurns - turn));

  const nextMilestone = $derived(
    milestones.find((m) => m.turnsUntil >= 0 && m.kind !== 'summer') ??
      milestones.find((m) => m.turnsUntil >= 0) ??
      null
  );

  function categoryForKind(kind: CareerTimelineMilestone['kind']): TimelineCategory {
    if (kind === 'summer') return 'summer';
    if (kind === 'scenario') return 'scenario';
    if (kind === 'reserved') return 'reserved';
    if (kind === 'fans') return 'fans';
    return 'goal';
  }

  const legendItems = $derived.by<Array<{ category: TimelineCategory; label: string }>>(() => {
    const present = new Set<TimelineCategory>(milestones.map((m) => categoryForKind(m.kind)));
    const items: Array<{ category: TimelineCategory; label: string }> = [
      { category: 'goal', label: 'Goal' },
      { category: 'summer', label: 'Summer' }
    ];
    if (present.has('scenario')) {
      items.push({ category: 'scenario', label: 'Scenario' });
    }
    if (present.has('reserved')) {
      items.push({ category: 'reserved', label: 'Reserved' });
    }
    if (present.has('fans')) {
      items.push({ category: 'fans', label: 'Fans' });
    }
    return items;
  });

  function formatTooltip(item: CareerTimelineMilestone): string {
    const range =
      item.endTurn && item.endTurn > item.turn ? `T${item.turn}-T${item.endTurn}` : `T${item.turn}`;
    const when =
      item.turnsUntil < 0
        ? 'Completed'
        : item.turnsUntil === 0
          ? 'This turn'
          : `in ${item.turnsUntil} ${item.turnsUntil === 1 ? 'turn' : 'turns'}`;
    const detail = item.detail ? ` (${item.detail})` : '';
    return `${range}: ${item.label} (${when})${detail}`;
  }

  const sections = $derived.by<CareerSection[]>(() => {
    const defs: Array<{
      id: string;
      label: string;
      startTurn: number;
      endTurn: number;
      kind: 'year' | 'finals';
    }> = [
      {
        id: 'junior',
        label: 'JUNIOR',
        startTurn: 1,
        endTurn: Math.min(24, safeMaxTurns),
        kind: 'year'
      }
    ];
    if (safeMaxTurns > 24) {
      defs.push({
        id: 'classic',
        label: 'CLASSIC',
        startTurn: 25,
        endTurn: Math.min(48, safeMaxTurns),
        kind: 'year'
      });
    }
    if (safeMaxTurns > 48) {
      defs.push({
        id: 'senior',
        label: 'SENIOR',
        startTurn: 49,
        endTurn: Math.min(72, safeMaxTurns),
        kind: 'year'
      });
    }
    if (safeMaxTurns > 72) {
      defs.push({
        id: 'finals',
        label: 'FINALS',
        startTurn: 73,
        endTurn: safeMaxTurns,
        kind: 'finals'
      });
    }

    return defs.map((sec) => {
      const spanTurns = Math.max(1, sec.endTurn - sec.startTurn + 1);
      const isActive = turn >= sec.startTurn && turn <= sec.endTurn;
      const isComplete = turn > sec.endTurn;
      const elapsedPct = isComplete
        ? 100
        : turn < sec.startTurn
          ? 0
          : Math.max(0, Math.min(100, ((turn - sec.startTurn) / spanTurns) * 100));
      const cursorPct = isActive
        ? Math.max(0, Math.min(100 - 100 / spanTurns, ((turn - sec.startTurn) / spanTurns) * 100))
        : null;
      const cursorWidthPct = 100 / spanTurns;

      const overlapping = milestones.filter((m) => {
        const end = m.endTurn && m.endTurn > m.turn ? m.endTurn : m.turn;
        return end >= sec.startTurn && m.turn <= sec.endTurn;
      });

      const singleTurnCounts = new Map<number, number>();
      for (const m of overlapping) {
        const end = m.endTurn && m.endTurn > m.turn ? m.endTurn : m.turn;
        if (end === m.turn) {
          singleTurnCounts.set(m.turn, (singleTurnCounts.get(m.turn) ?? 0) + 1);
        }
      }
      const singleTurnSeen = new Map<number, number>();

      const blocks: TimelineBlock[] = [];
      for (const m of overlapping) {
        const category = categoryForKind(m.kind);
        const rawStart = Math.max(sec.startTurn, m.turn);
        const rawEnd = Math.min(sec.endTurn, m.endTurn && m.endTurn > m.turn ? m.endTurn : m.turn);
        const isSpan = rawEnd > rawStart;
        const tooltip = formatTooltip(m);

        if (isSpan && turn > rawStart && turn <= rawEnd) {
          const pastEnd = turn - 1;
          blocks.push({
            id: `${sec.id}-${m.id}-past`,
            leftPct: ((rawStart - sec.startTurn) / spanTurns) * 100,
            widthPct: ((pastEnd - rawStart + 1) / spanTurns) * 100,
            category,
            isPast: true,
            isCurrent: false,
            isSpan: true,
            lane: 'full',
            tooltip
          });
          blocks.push({
            id: `${sec.id}-${m.id}-active`,
            leftPct: ((turn - sec.startTurn) / spanTurns) * 100,
            widthPct: ((rawEnd - turn + 1) / spanTurns) * 100,
            category,
            isPast: false,
            isCurrent: true,
            isSpan: true,
            lane: 'full',
            tooltip
          });
          continue;
        }

        let lane: TimelineBlock['lane'] = 'full';
        if (!isSpan && (singleTurnCounts.get(m.turn) ?? 0) > 1) {
          const seenIdx = singleTurnSeen.get(m.turn) ?? 0;
          singleTurnSeen.set(m.turn, seenIdx + 1);
          lane = seenIdx % 2 === 0 ? 'top' : 'bottom';
        }

        const leftPct = ((rawStart - sec.startTurn) / spanTurns) * 100;
        const widthPct = ((rawEnd - rawStart + 1) / spanTurns) * 100;

        blocks.push({
          id: `${sec.id}-${m.id}`,
          leftPct: Math.min(leftPct, 100 - widthPct),
          widthPct,
          category,
          isPast: rawEnd < turn,
          isCurrent: turn >= rawStart && turn <= rawEnd,
          isSpan,
          lane,
          tooltip
        });
      }

      blocks.sort((a, b) => Number(b.isSpan) - Number(a.isSpan));

      const finalsSlots =
        sec.kind === 'finals' && spanTurns === 6
          ? Array.from({ length: 6 }, (_, idx) => {
              const slotTurn = sec.startTurn + idx;
              const isRace = idx % 2 === 1;
              const matched = overlapping.find((m) => m.turn === slotTurn && m.kind === 'finale');
              const stageName = idx < 2 ? 'Qualifiers' : idx < 4 ? 'Semifinals' : 'Finals';
              const label = isRace
                ? (matched?.label ?? `Finale ${stageName}`)
                : `Training before ${stageName}`;
              const turnsUntil = slotTurn - turn;
              const timing =
                turnsUntil === 0
                  ? 'now'
                  : turnsUntil > 0
                    ? `in ${turnsUntil}t`
                    : `${Math.abs(turnsUntil)}t ago`;
              return {
                turn: slotTurn,
                isRace,
                isPast: slotTurn < turn,
                isCurrent: slotTurn === turn,
                shortTag: isRace ? 'R' : 'T',
                tooltip: `T${slotTurn}: ${label} (${timing})`
              };
            })
          : null;

      return {
        ...sec,
        spanTurns,
        elapsedPct,
        cursorPct,
        cursorWidthPct,
        isActive,
        isComplete,
        blocks,
        finalsSlots
      };
    });
  });

  function compactCalendar(label: string): string {
    return label
      .replace(/^Junior\s+/i, 'Jr ')
      .replace(/^Classic\s+/i, 'Cl ')
      .replace(/^Senior\s+/i, 'Sr ')
      .replace(/\s+Early$/i, ' E')
      .replace(/\s+Late$/i, ' L')
      .trim();
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!logOpen || !cardEl) return;
    if (event.target instanceof Node && !cardEl.contains(event.target)) {
      logOpen = false;
    }
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (logOpen && event.key === 'Escape') {
      logOpen = false;
    }
  }
</script>

<svelte:window
  onpointerdown={handleWindowPointerDown}
  onkeydown={handleWindowKeydown}
/>

<section
  bind:this={cardEl}
  class="timeline-band"
  aria-label="Scenario timeline and turn log"
>
  <div class="timeline-header">
    <div class="timeline-header-left">
      <Icon
        name="timeline"
        size={13}
      />
      <span class="timeline-title">Timeline</span>
      <span
        class="timeline-turn-current"
        title={`Current turn ${turn} of ${safeMaxTurns}`}
      >
        T{turn}/{safeMaxTurns}
      </span>
      <span
        class="timeline-left-pill"
        title={`Turn ${turn} of ${safeMaxTurns} (${turnsRemaining} turns remaining in run)`}
      >
        {turnsRemaining}t left
      </span>
      {#if nextMilestone}
        <span
          class="timeline-next-callout"
          class:is-urgent={nextMilestone.turnsUntil <= 2}
          title={formatTooltip(nextMilestone)}
        >
          {#if nextMilestone.turnsUntil <= 0}
            <strong>NOW</strong>
            <span class="timeline-next-label">{nextMilestone.label}</span>
          {:else}
            <span class="timeline-next-label">{nextMilestone.label}</span>
            <strong>{nextMilestone.turnsUntil}t</strong>
          {/if}
        </span>
      {/if}
    </div>

    <div class="timeline-header-right">
      <div
        class="timeline-legend"
        aria-label="Timeline color legend"
      >
        {#each legendItems as item (item.category)}
          <span class="tl-legend-item">
            <span
              class={`tl-legend-swatch tl-swatch--${item.category}`}
              aria-hidden="true"
            ></span>
            <span>{item.label}</span>
          </span>
        {/each}
      </div>

      <div class="timeline-log-control">
        <Button
          variant={logOpen ? 'primary' : 'secondary'}
          size="sm"
          ariaExpanded={logOpen}
          title="View turn-by-turn stat, SP, energy, and event history"
          onclick={() => (logOpen = !logOpen)}
        >
          Log ({turnLog.length})
        </Button>
      </div>
    </div>
  </div>

  <div
    class="timeline-grid"
    aria-label={`Career progress: turn ${turn} of ${safeMaxTurns}`}
  >
    {#each sections as sec (sec.id)}
      <div
        class={`tl-col tl-col--${sec.id}`}
        style:flex-grow={sec.spanTurns}
      >
        <div class={`tl-bar-wrap tl-bar-wrap--${sec.id}`}>
          <div
            class={`tl-bar tl-bar--${sec.id}`}
            class:is-active={sec.isActive}
            class:is-complete={sec.isComplete}
            class:is-finals={Boolean(sec.finalsSlots)}
            style:--turn-count={sec.spanTurns}
            title={`${sec.label} (T${sec.startTurn}-T${sec.endTurn})`}
          >
            {#if sec.finalsSlots}
              <div class="tl-finals-grid">
                {#each sec.finalsSlots as slot (slot.turn)}
                  <span
                    class="tl-finals-slot"
                    class:is-race={slot.isRace}
                    class:is-train={!slot.isRace}
                    class:is-past={slot.isPast}
                    class:is-current={slot.isCurrent}
                    title={slot.tooltip}
                  ></span>
                {/each}
              </div>
            {:else}
              <span
                class="tl-elapsed"
                style:width={`${sec.elapsedPct}%`}
                aria-hidden="true"
              ></span>

              {#each sec.blocks as blk (blk.id)}
                <span
                  class={`tl-event tl-event--${blk.category} tl-lane--${blk.lane}`}
                  class:is-past={blk.isPast}
                  class:is-current={blk.isCurrent}
                  class:is-span={blk.isSpan}
                  style:left={`${blk.leftPct}%`}
                  style:width={`${blk.widthPct}%`}
                  title={blk.tooltip}
                ></span>
              {/each}

              <span
                class="tl-ticks"
                aria-hidden="true"
              >
                {#each Array.from({ length: sec.spanTurns }, (_, idx) => idx) as idx (idx)}
                  <span
                    class="tl-tick"
                    class:is-quarter={idx > 0 && idx % 6 === 0}
                  ></span>
                {/each}
              </span>
            {/if}

            <span
              class="tl-phase-label"
              class:is-active={sec.isActive}
              class:is-complete={sec.isComplete}
            >
              {sec.label}
            </span>
          </div>

          {#if sec.cursorPct !== null}
            <span
              class="tl-cursor"
              style:left={`${sec.cursorPct}%`}
              style:width={`${sec.cursorWidthPct}%`}
              title={`Current turn: T${turn}/${safeMaxTurns}`}
            ></span>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  {#if logOpen}
    <div
      class="turn-log-popover"
      role="region"
      aria-label="Turn history log"
    >
      <div class="turn-log-head">
        <strong>Turn History ({turnLog.length})</strong>
        <IconButton
          icon="close"
          size="sm"
          label="Close turn log"
          onclick={() => (logOpen = false)}
        />
      </div>
      {#if turnLog.length === 0}
        <p class="turn-log-empty">
          Turn history populates automatically as you advance turns in this run.
        </p>
      {:else}
        <div class="turn-log-scroll">
          <table class="turn-log-table">
            <thead>
              <tr>
                <th scope="col">Turn</th>
                <th scope="col">Action / Events</th>
                <th scope="col">Stat Gains</th>
                <th
                  scope="col"
                  class="log-num"
                >
                  SP
                </th>
                <th
                  scope="col"
                  class="log-num"
                >
                  Energy
                </th>
                <th
                  scope="col"
                  class="log-num"
                >
                  Fans
                </th>
              </tr>
            </thead>
            <tbody>
              {#each turnLog as entry, idx (`log-${entry.turn}-${idx}`)}
                <tr>
                  <td
                    class="log-turn"
                    title={`Turn ${entry.turn} (${entry.calendarLabel})`}
                  >
                    <span class="log-turn-inline">
                      <strong>T{entry.turn}</strong>
                      <span class="log-cal">{compactCalendar(entry.calendarLabel)}</span>
                    </span>
                  </td>
                  <td class="log-action">
                    <div class="log-action-inner">
                      <span>{entry.actionLabel}</span>
                      {#each entry.eventTitles as title (`ev-${title}`)}
                        <span class="log-tag">{title}</span>
                      {/each}
                      {#each entry.gainedSkills as skill (`sk-${skill}`)}
                        <span class="log-tag log-tag--skill">+{skill}</span>
                      {/each}
                    </div>
                  </td>
                  <td class="log-stats">
                    {#if entry.statDeltas.some((d) => d !== 0)}
                      <span class="log-stat-list">
                        {#each CAREER_STAT_KEYS as key, statIdx (key)}
                          {@const d = entry.statDeltas[statIdx] ?? 0}
                          {#if d !== 0}
                            <span
                              class="log-stat-item"
                              class:is-neg={d < 0}
                            >
                              <img
                                src={statIcon(key)}
                                alt=""
                                width="11"
                                height="11"
                                decoding="async"
                              />
                              <span>{d > 0 ? `+${d}` : d}</span>
                            </span>
                          {/if}
                        {/each}
                      </span>
                    {:else}
                      <span class="log-muted">-</span>
                    {/if}
                  </td>
                  <td class="log-num">
                    {#if entry.spDelta !== 0}
                      <span
                        class="log-sp-val"
                        class:is-pos={entry.spDelta > 0}
                        class:is-neg={entry.spDelta < 0}
                      >
                        <img
                          src={SKILL_POINTS_ICON}
                          alt=""
                          width="11"
                          height="11"
                          decoding="async"
                        />
                        <span>
                          {entry.spDelta > 0
                            ? `+${entry.spDelta.toLocaleString('en-US')}`
                            : entry.spDelta.toLocaleString('en-US')}
                        </span>
                      </span>
                    {:else}
                      <span class="log-muted">-</span>
                    {/if}
                  </td>
                  <td
                    class="log-num"
                    class:is-pos={entry.energyDelta > 0}
                    class:is-neg={entry.energyDelta < 0}
                  >
                    {entry.energyDelta === 0
                      ? '-'
                      : entry.energyDelta > 0
                        ? `+${entry.energyDelta}`
                        : entry.energyDelta}
                  </td>
                  <td class="log-num">
                    {#if entry.fanDelta > 0}
                      <span class="is-pos">+{entry.fanDelta.toLocaleString('en-US')}</span>
                    {:else}
                      <span class="log-muted">-</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .timeline-band {
    --tl-goal: var(--accent-success);
    --tl-summer: var(--accent-warning);
    --tl-scenario: var(--accent-purple);
    --tl-reserved: var(--accent-primary);
    --tl-fans: var(--accent-pink);
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .timeline-header {
    --control-height: 24px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 34px;
    min-height: 34px;
    padding: 0 10px;
    border-bottom: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .timeline-header-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--color-text-muted);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
  }

  .timeline-title {
    font-size: 12px;
    font-weight: 750;
    color: var(--color-text);
    flex: none;
  }

  .timeline-turn-current {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 6px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text);
    font-size: 12.5px;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .timeline-left-pill {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 10px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .timeline-next-callout {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    padding-left: 7px;
    border-left: 1px solid var(--border-subtle);
    color: var(--color-text-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    min-width: 0;
    overflow: hidden;
  }

  .timeline-next-label {
    color: var(--color-text);
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .timeline-next-callout strong {
    color: var(--tl-goal);
    font-weight: 800;
    flex: none;
  }

  .timeline-next-callout.is-urgent strong {
    color: var(--tl-summer);
  }

  .timeline-header-right {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    flex: none;
  }

  .timeline-legend {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }

  .tl-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    font-weight: 650;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .tl-legend-swatch {
    width: 8px;
    height: 8px;
    border-radius: 1px;
    flex: none;
  }

  .tl-swatch--goal {
    background: var(--tl-goal);
  }

  .tl-swatch--summer {
    background: var(--tl-summer);
  }

  .tl-swatch--scenario {
    background: var(--tl-scenario);
  }

  .tl-swatch--reserved {
    background: var(--tl-reserved);
  }

  .tl-swatch--fans {
    background: var(--tl-fans);
  }

  .timeline-log-control {
    --control-height: 24px;
    flex: none;
  }

  .timeline-log-control :global(.ui-button) {
    box-sizing: border-box;
    height: 24px;
    min-height: 24px;
    padding: 0 9px;
    border-radius: var(--radius-sm);
    font-size: 11px;
    font-weight: 650;
  }

  .timeline-grid {
    display: flex;
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px 9px;
    gap: 4px;
    min-width: 0;
  }

  .tl-col {
    flex-basis: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .tl-bar-wrap {
    --phase-accent: var(--border-secondary);
    position: relative;
    width: 100%;
    min-width: 0;
  }

  .tl-bar-wrap--junior {
    --phase-accent: var(--accent-success);
  }

  .tl-bar-wrap--classic {
    --phase-accent: var(--accent-primary);
  }

  .tl-bar-wrap--senior {
    --phase-accent: var(--accent-pink);
  }

  .tl-bar-wrap--finals {
    --phase-accent: var(--color-gold);
  }

  .tl-bar {
    box-sizing: border-box;
    position: relative;
    display: flex;
    align-items: center;
    height: 30px;
    padding-inline: 5px;
    border-radius: 0;
    background-color: color-mix(in srgb, var(--surface-3) 72%, var(--surface-2));
    border: 1px solid var(--border-subtle);
    overflow: hidden;
  }

  .tl-ticks {
    position: absolute;
    inset: 0;
    z-index: 4;
    display: grid;
    grid-template-columns: repeat(var(--turn-count, 24), minmax(0, 1fr));
    pointer-events: none;
  }

  .tl-tick {
    display: block;
    height: 100%;
    box-sizing: border-box;
  }

  .tl-tick + .tl-tick {
    border-left: 1px solid rgb(15 23 42 / 0.56);
    box-shadow: inset 1px 0 0 rgb(255 255 255 / 0.14);
  }

  .tl-tick.is-quarter {
    border-left-color: rgb(255 255 255 / 0.42);
    box-shadow: inset 1px 0 0 rgb(15 23 42 / 0.45);
  }

  :global(:root[data-theme='light']) .tl-tick + .tl-tick {
    border-left-color: rgb(15 23 42 / 0.32);
    box-shadow: none;
  }

  :global(:root[data-theme='light']) .tl-tick.is-quarter {
    border-left-color: rgb(15 23 42 / 0.58);
    box-shadow: none;
  }

  .tl-bar--junior {
    --phase-accent: var(--accent-success);
    background-color: color-mix(in srgb, var(--phase-accent) 11%, var(--surface-2));
  }

  .tl-bar--classic {
    --phase-accent: var(--accent-primary);
    background-color: color-mix(in srgb, var(--phase-accent) 11%, var(--surface-2));
  }

  .tl-bar--senior {
    --phase-accent: var(--accent-pink);
    background-color: color-mix(in srgb, var(--phase-accent) 11%, var(--surface-2));
  }

  .tl-bar--finals {
    --phase-accent: var(--color-gold);
    padding-inline: 3px;
    background-color: color-mix(in srgb, var(--phase-accent) 14%, var(--surface-2));
  }

  .tl-phase-label {
    position: relative;
    z-index: 5;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1;
    color: color-mix(in srgb, var(--text-primary) 88%, transparent);
    text-shadow: 0 1px 2px color-mix(in srgb, var(--bg-primary) 78%, transparent);
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
  }

  .tl-phase-label.is-active {
    color: var(--text-primary);
  }

  .tl-phase-label.is-complete {
    opacity: 0.72;
  }

  .tl-bar.is-active {
    border-color: var(--border-secondary);
  }

  .tl-elapsed {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--phase-accent) 26%, transparent);
    z-index: 1;
    pointer-events: none;
  }

  .tl-bar.is-complete .tl-elapsed {
    background: color-mix(in srgb, var(--phase-accent) 20%, transparent);
  }

  .tl-event {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 3px;
    border-radius: 0;
    z-index: 2;
    opacity: 0.95;
    pointer-events: auto;
  }

  .tl-event.is-span {
    top: 0;
    bottom: 0;
    z-index: 2;
    opacity: 0.88;
  }

  .tl-event:not(.is-span) {
    z-index: 3;
  }

  .tl-event:not(.is-span)::before {
    content: '';
    position: absolute;
    inset: -2px -4px;
  }

  .tl-finals-grid {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    z-index: 2;
  }

  .tl-finals-slot {
    position: relative;
    display: block;
    height: 100%;
    background: transparent;
  }

  .tl-finals-slot + .tl-finals-slot {
    border-left: 1px solid rgb(15 23 42 / 0.6);
    box-shadow: inset 1px 0 0 rgb(255 255 255 / 0.18);
  }

  :global(:root[data-theme='light']) .tl-finals-slot + .tl-finals-slot {
    border-left: 1px solid rgb(15 23 42 / 0.34);
    box-shadow: none;
  }

  .tl-finals-slot.is-race {
    background: var(--tl-goal);
    opacity: 0.94;
  }

  .tl-finals-slot.is-train.is-past {
    background: color-mix(in srgb, var(--phase-accent) 26%, transparent);
  }

  .tl-finals-slot.is-race.is-past {
    opacity: 0.62;
  }

  .tl-finals-slot.is-current {
    height: 100%;
    background: var(--text-primary);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bg-primary) 72%, transparent);
  }

  .tl-event.tl-lane--top {
    top: 1px;
    bottom: auto;
    height: calc(50% - 1.5px);
  }

  .tl-event.tl-lane--bottom {
    top: auto;
    bottom: 1px;
    height: calc(50% - 1.5px);
  }

  .tl-event--goal {
    background: var(--tl-goal);
  }

  .tl-event--summer {
    background: var(--tl-summer);
  }

  .tl-event--scenario {
    background: var(--tl-scenario);
  }

  .tl-event--reserved {
    background: var(--tl-reserved);
  }

  .tl-event--fans {
    background: var(--tl-fans);
  }

  .tl-event.is-past {
    opacity: 0.72;
    filter: saturate(0.88);
  }

  :global(:root[data-theme='light']) .tl-event.is-past {
    opacity: 0.68;
    filter: saturate(0.85);
  }

  .tl-event.is-current {
    opacity: 1;
    z-index: 4;
  }

  .tl-cursor {
    position: absolute;
    top: 1px;
    bottom: 1px;
    min-width: 6px;
    box-sizing: border-box;
    border: 0;
    background: var(--text-primary);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--bg-primary) 72%, transparent);
    z-index: 6;
    pointer-events: none;
  }

  .turn-log-popover {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    left: 0;
    z-index: var(--z-overlay);
    border: 1px solid var(--border-secondary);
    border-radius: var(--radius-md);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-dropdown);
    overflow: hidden;
  }

  .turn-log-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 10px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 11px;
  }

  .turn-log-empty {
    margin: 0;
    padding: 10px;
    font-size: 11px;
    color: var(--color-text-muted);
  }

  .turn-log-scroll {
    max-height: 260px;
    overflow: auto;
  }

  .turn-log-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }

  .turn-log-table th,
  .turn-log-table td {
    height: 20px;
    padding: 1px 7px;
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 70%, transparent);
    text-align: left;
    white-space: nowrap;
    vertical-align: middle;
  }

  .turn-log-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--surface-overlay);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .turn-log-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .log-turn-inline {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
  }

  .log-cal {
    color: var(--color-text-subtle);
    font-size: 9.5px;
  }

  .log-action-inner {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .log-tag {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 9.5px;
    font-weight: 650;
  }

  .log-tag--skill {
    background: var(--color-secondary-soft);
    color: var(--accent-success);
  }

  .log-stat-list {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .log-stat-item {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 700;
    color: var(--color-text);
  }

  .log-stat-item.is-neg {
    color: var(--accent-error);
  }

  .log-num {
    text-align: right;
  }

  .log-sp-val {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    font-weight: 700;
  }

  .is-pos {
    color: var(--accent-success);
  }

  .is-neg {
    color: var(--accent-error);
  }

  .log-muted {
    color: var(--color-text-subtle);
  }

  :global([data-stage-layout='tall']) .timeline-header {
    height: 32px;
    min-height: 32px;
    padding: 0 8px;
    gap: 5px;
  }

  :global([data-stage-layout='tall']) .timeline-header-left {
    gap: 5px;
  }

  :global([data-stage-layout='tall']) .timeline-header-right {
    gap: 6px;
  }

  :global([data-stage-layout='tall']) .timeline-legend {
    gap: 5px;
  }

  :global([data-stage-layout='tall']) .tl-legend-item {
    gap: 3px;
    font-size: 9.5px;
  }

  :global([data-stage-layout='tall']) .tl-legend-swatch {
    width: 7px;
    height: 7px;
  }

  :global([data-stage-layout='tall']) .timeline-grid {
    padding: 7px 8px 8px;
  }

  :global([data-stage-layout='tall']) .tl-bar {
    height: 26px;
  }

  :global([data-stage-layout='tall']) .tl-phase-label {
    font-size: 10px;
  }
</style>
