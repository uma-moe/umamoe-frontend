<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import SkillPoints from './SkillPoints.svelte';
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

  interface SectionNote {
    id: string;
    label: string;
    countdown: string;
    kind: CareerTimelineMilestone['kind'];
    isNext: boolean;
    isUrgent: boolean;
    completed: boolean;
    tooltip: string;
  }

  interface CareerSection {
    id: string;
    label: string;
    startTurn: number;
    endTurn: number;
    spanTurns: number;
    kind: 'year' | 'finals';
    summerStart?: number;
    summerEnd?: number;
    fillPct: number;
    isActive: boolean;
    isComplete: boolean;
    ticks: Array<{
      id: string;
      leftPct: number;
      kind: CareerTimelineMilestone['kind'];
      isNext: boolean;
      completed: boolean;
      tooltip: string;
    }>;
    notes: SectionNote[];
  }

  const safeMaxTurns = $derived(Math.max(1, maxTurns));
  const turnsRemaining = $derived(Math.max(0, safeMaxTurns - turn));

  const nextMilestone = $derived(
    milestones.find((m) => m.turnsUntil >= 0 && m.kind !== 'summer') ??
      milestones.find((m) => m.turnsUntil >= 0) ??
      null
  );

  function formatCountdown(delta: number): string {
    if (delta < 0) return 'Done';
    if (delta === 0) return 'NOW';
    return `${delta}t`;
  }

  function compactNoteLabel(raw: string, isFinals = false): string {
    if (isFinals) {
      if (/ura/i.test(raw)) return 'URA';
      return 'Finals';
    }
    const clean = raw
      .replace(/^Junior\s+/i, '')
      .replace(/^URA\s+/i, '')
      .replace(/\s*\(Autumn\)/i, '')
      .replace(/\s*\(Spring\)/i, '')
      .replace(/Championship/i, 'Ch.')
      .replace(/Summer\s*1/i, 'Summer')
      .replace(/Summer\s*2/i, 'Summer')
      .trim();
    return clean.length > 14 ? `${clean.slice(0, 13).trimEnd()}…` : clean;
  }

  function formatTooltip(item: CareerTimelineMilestone): string {
    const range =
      item.endTurn && item.endTurn > item.turn ? `T${item.turn}–T${item.endTurn}` : `T${item.turn}`;
    const when =
      item.turnsUntil < 0
        ? 'Completed'
        : item.turnsUntil === 0
          ? 'This turn'
          : `in ${item.turnsUntil} ${item.turnsUntil === 1 ? 'turn' : 'turns'}`;
    const detail = item.detail ? ` · ${item.detail}` : '';
    return `${range}: ${item.label} (${when})${detail}`;
  }

  const sections = $derived.by<CareerSection[]>(() => {
    const defs: Array<{
      id: string;
      label: string;
      startTurn: number;
      endTurn: number;
      kind: 'year' | 'finals';
      summerStart?: number;
      summerEnd?: number;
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
        kind: 'year',
        summerStart: 37,
        summerEnd: 40
      });
    }
    if (safeMaxTurns > 48) {
      defs.push({
        id: 'senior',
        label: 'SENIOR',
        startTurn: 49,
        endTurn: Math.min(72, safeMaxTurns),
        kind: 'year',
        summerStart: 61,
        summerEnd: 64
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
      const fillPct = isComplete
        ? 100
        : turn < sec.startTurn
          ? 0
          : Math.max(0, Math.min(100, ((turn - sec.startTurn + 1) / spanTurns) * 100));

      const inSection = milestones.filter((m) => m.turn >= sec.startTurn && m.turn <= sec.endTurn);

      const ticks = inSection
        .filter((m) => m.kind !== 'summer' && m.kind !== 'finale')
        .map((m) => ({
          id: `tick-${m.id}`,
          leftPct: Math.max(2, Math.min(98, ((m.turn - sec.startTurn + 0.5) / spanTurns) * 100)),
          kind: m.kind,
          isNext: nextMilestone?.id === m.id,
          completed: m.completed,
          tooltip: formatTooltip(m)
        }));

      // Pick up to 2 crisp notes per year section (1 for Finals): prioritize next milestone, then upcoming goals/summer.
      const maxNotes = sec.kind === 'finals' ? 1 : 2;
      const upcomingInSec = inSection.filter((m) => m.turnsUntil >= 0);
      const source = upcomingInSec.length > 0 ? upcomingInSec : inSection.slice(-1);
      const sorted = [...source].sort((a, b) => {
        const aNext = nextMilestone?.id === a.id ? 0 : 1;
        const bNext = nextMilestone?.id === b.id ? 0 : 1;
        if (aNext !== bNext) return aNext - bNext;
        return a.turn - b.turn;
      });
      const picked = sorted.slice(0, maxNotes).sort((a, b) => a.turn - b.turn);
      const notes: SectionNote[] = picked.map((m) => ({
        id: `note-${m.id}`,
        label: compactNoteLabel(m.shortLabel || m.label, sec.kind === 'finals'),
        countdown: formatCountdown(m.turnsUntil),
        kind: m.kind,
        isNext: nextMilestone?.id === m.id,
        isUrgent: m.turnsUntil >= 0 && m.turnsUntil <= 2,
        completed: m.completed,
        tooltip: formatTooltip(m)
      }));

      return {
        ...sec,
        spanTurns,
        fillPct,
        isActive,
        isComplete,
        ticks,
        notes
      };
    });
  });

  function summerStyle(sec: CareerSection): { left: string; width: string } | null {
    if (!sec.summerStart || !sec.summerEnd) return null;
    const left = ((sec.summerStart - sec.startTurn) / sec.spanTurns) * 100;
    const width = ((sec.summerEnd - sec.summerStart + 1) / sec.spanTurns) * 100;
    return { left: `${left}%`, width: `${width}%` };
  }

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
  class="timeline-card"
  aria-label="Scenario timeline and turn log"
>
  <div class="timeline-header">
    <div class="timeline-header-left">
      <Icon
        name="timeline"
        size={13}
      />
      <span
        class="timeline-turn-readout"
        title={`Turn ${turn} of ${safeMaxTurns} (${turnsRemaining} turns remaining in run)`}
      >
        <strong>Turn {turn}</strong>
        <span class="timeline-turn-max">/{safeMaxTurns}</span>
      </span>
      <span class="timeline-left-pill">{turnsRemaining}t left</span>
      {#if nextMilestone}
        <span
          class="timeline-next-callout"
          class:is-urgent={nextMilestone.turnsUntil <= 2}
          title={formatTooltip(nextMilestone)}
        >
          {#if nextMilestone.turnsUntil <= 0}
            <strong>NOW</strong>
            <span>{nextMilestone.label}</span>
          {:else}
            <span class="timeline-next-prefix">Next:</span>
            <span class="timeline-next-label">{nextMilestone.label}</span>
            <strong>in {nextMilestone.turnsUntil}t</strong>
          {/if}
        </span>
      {/if}
    </div>

    <button
      type="button"
      class="timeline-log-btn timeline-log-toggle"
      class:is-open={logOpen}
      aria-expanded={logOpen}
      title="View turn-by-turn stat, SP, energy, and event history"
      onclick={() => (logOpen = !logOpen)}
    >
      <span>Log ({turnLog.length})</span>
      <Icon
        name="chevron"
        size={11}
      />
    </button>
  </div>

  <div
    class="timeline-grid"
    aria-label={`Career progress: turn ${turn} of ${safeMaxTurns}`}
  >
    {#each sections as sec (sec.id)}
      {@const summer = summerStyle(sec)}
      <div
        class={`tl-col tl-col--${sec.id}`}
        style:flex-grow={sec.kind === 'finals' ? Math.max(sec.spanTurns, 9) : sec.spanTurns}
      >
        <div
          class={`tl-bar tl-bar--${sec.id}`}
          class:is-finals={sec.kind === 'finals'}
          class:is-active={sec.isActive}
          class:is-complete={sec.isComplete}
          title={`${sec.label} (T${sec.startTurn}–T${sec.endTurn})`}
        >
          {#if sec.kind === 'year'}
            <span
              class="tl-qmark"
              style:left="25%"
              aria-hidden="true"
            ></span>
            <span
              class="tl-qmark"
              style:left="50%"
              aria-hidden="true"
            ></span>
            <span
              class="tl-qmark"
              style:left="75%"
              aria-hidden="true"
            ></span>
          {/if}
          {#if summer}
            <span
              class="tl-summer"
              style:left={summer.left}
              style:width={summer.width}
              title={`Summer Camp (T${sec.summerStart}–T${sec.summerEnd})`}
            >
              <span class="tl-summer-tag">SUM</span>
            </span>
          {/if}
          <span
            class="tl-fill"
            style:width={`${sec.fillPct}%`}
          ></span>
          {#if sec.isActive}
            <span
              class="tl-cursor"
              style:left={`${sec.fillPct}%`}
              title={`Current turn: T${turn}/${safeMaxTurns}`}
            ></span>
          {/if}
          {#each sec.ticks as tk (tk.id)}
            <span
              class={`tl-tick tl-tick--${tk.kind}`}
              class:is-next={tk.isNext}
              class:is-done={tk.completed}
              style:left={`${tk.leftPct}%`}
              title={tk.tooltip}
            ></span>
          {/each}
          <span class="tl-phase-label">{sec.label}</span>
        </div>

        <div class="tl-col-notes">
          {#each sec.notes as note (note.id)}
            <span
              class={`tl-note tl-note--${note.kind}`}
              class:is-next={note.isNext}
              class:is-urgent={note.isUrgent}
              class:is-done={note.completed}
              title={note.tooltip}
            >
              <span class="tl-note-bar"></span>
              <span class="tl-note-name">{note.label}</span>
              <span class="tl-note-cd">{note.countdown}</span>
            </span>
          {/each}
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
        <span class="turn-log-hint">Per-turn stat, SP, energy &amp; event deltas</span>
        <button
          type="button"
          class="turn-log-close"
          aria-label="Close turn log"
          onclick={() => (logOpen = false)}
        >
          <Icon
            name="close"
            size={12}
          />
        </button>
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
                    title={`Turn ${entry.turn} · ${entry.calendarLabel}`}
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
                        {#if entry.spDelta > 0}+{/if}<SkillPoints value={entry.spDelta} />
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
  .timeline-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 10px 7px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    min-width: 0;
  }

  .timeline-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 20px;
  }

  .timeline-header-left {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--color-text-muted);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
  }

  .timeline-turn-readout {
    display: inline-flex;
    align-items: baseline;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    flex: none;
  }

  .timeline-turn-readout strong {
    color: var(--color-text);
    font-weight: 800;
  }

  .timeline-turn-max {
    color: var(--color-text-subtle);
    font-weight: 600;
  }

  .timeline-left-pill {
    display: inline-flex;
    align-items: center;
    height: 16px;
    padding: 0 5px;
    border-radius: 0;
    background: color-mix(in srgb, var(--stat-speed) 14%, var(--surface-2));
    border: 1px solid color-mix(in srgb, var(--stat-speed) 32%, transparent);
    color: var(--color-text);
    font-size: 10px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .timeline-next-callout {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
    color: var(--color-text-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .timeline-next-prefix {
    color: var(--color-text-subtle);
    font-weight: 600;
  }

  .timeline-next-label {
    color: var(--color-text);
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .timeline-next-callout strong {
    color: #22c55e;
    font-weight: 800;
    flex: none;
  }

  .timeline-next-callout.is-urgent strong {
    color: #f59e0b;
  }

  .timeline-log-btn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 20px;
    padding: 0 6px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 10px;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .timeline-log-btn:hover,
  .timeline-log-btn.is-open {
    color: var(--color-text);
    background: var(--surface-3);
    border-color: var(--stat-speed);
  }

  .timeline-log-btn :global(svg) {
    transition: transform var(--duration-fast);
  }

  .timeline-log-btn.is-open :global(svg) {
    transform: rotate(180deg);
  }

  /* ── Vibrant 4-section flat-edged UmaLauncher-inspired career timeline ───── */

  .timeline-grid {
    display: flex;
    width: 100%;
    gap: 3px;
    min-width: 0;
  }

  .tl-col {
    flex-basis: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .tl-col--finals {
    min-width: 82px;
  }

  .tl-bar {
    --phase-accent: #10b981;
    --phase-fill: #22c55e;
    position: relative;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding-inline: 7px;
    border-radius: 0;
    background: color-mix(in srgb, var(--phase-accent) 16%, var(--surface-2));
    border: 1px solid color-mix(in srgb, var(--phase-accent) 26%, transparent);
    overflow: hidden;
  }

  .tl-bar--junior {
    --phase-accent: #22c55e;
    --phase-fill: #22c55e;
  }

  .tl-bar--classic {
    --phase-accent: #38bdf8;
    --phase-fill: #0ea5e9;
  }

  .tl-bar--senior {
    --phase-accent: #f43f5e;
    --phase-fill: #f43f5e;
  }

  .tl-bar--finals {
    --phase-accent: #eab308;
    --phase-fill: #eab308;
    background: color-mix(in srgb, #eab308 20%, var(--surface-2));
  }

  .tl-bar.is-active {
    border-color: color-mix(in srgb, var(--phase-accent) 55%, transparent);
  }

  .tl-qmark {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: color-mix(in srgb, var(--color-text) 9%, transparent);
    z-index: 1;
    pointer-events: none;
  }

  .tl-summer {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(245, 158, 11, 0.34);
    border-left: 1px solid rgba(251, 191, 36, 0.55);
    border-right: 1px solid rgba(251, 191, 36, 0.55);
    z-index: 1;
    pointer-events: auto;
  }

  .tl-summer-tag {
    font-size: 8.5px;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #fde68a;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);
    user-select: none;
    pointer-events: none;
  }

  .tl-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 0;
    background: color-mix(in srgb, var(--phase-fill) 78%, transparent);
    z-index: 2;
    pointer-events: none;
  }

  .tl-bar.is-complete .tl-fill {
    background: color-mix(in srgb, var(--phase-fill) 52%, transparent);
  }

  .tl-cursor {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    transform: translateX(-1px);
    background: #ffffff;
    box-shadow: 0 0 6px rgba(255, 255, 255, 0.85);
    z-index: 5;
    pointer-events: none;
  }

  .tl-tick {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    transform: translateX(-50%);
    background: color-mix(in srgb, var(--color-text) 35%, transparent);
    z-index: 4;
    pointer-events: auto;
  }

  .tl-tick::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 6px;
    height: 6px;
    transform: translateX(-50%);
    background: inherit;
  }

  .tl-tick--goal,
  .tl-tick--debut {
    background: #22c55e;
  }

  .tl-tick--fans {
    background: #f59e0b;
  }

  .tl-tick--scenario {
    background: #38bdf8;
  }

  .tl-tick.is-next {
    width: 3px;
    background: #4ade80;
    box-shadow: 0 0 8px rgba(74, 222, 128, 0.75);
  }

  .tl-tick.is-next::after {
    width: 8px;
    height: 6px;
    background: #86efac;
  }

  .tl-tick.is-done {
    opacity: 0.35;
  }

  .tl-phase-label {
    position: relative;
    z-index: 3;
    font-size: 10.5px;
    font-weight: 850;
    letter-spacing: 0.06em;
    color: color-mix(in srgb, var(--phase-accent) 42%, var(--color-text));
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: none;
    pointer-events: none;
  }

  .tl-bar.is-active .tl-phase-label,
  .tl-bar.is-complete .tl-phase-label {
    color: #ffffff;
  }

  .tl-col-notes {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 15px;
    padding-inline: 1px;
    overflow: hidden;
  }

  .tl-note {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    font-size: 10px;
    line-height: 1.2;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }

  .tl-note-bar {
    width: 3px;
    height: 10px;
    border-radius: 0;
    background: var(--color-text-muted);
    flex: none;
  }

  .tl-note--goal .tl-note-bar,
  .tl-note--debut .tl-note-bar {
    background: #22c55e;
  }

  .tl-note.is-next .tl-note-bar {
    background: #22c55e;
  }

  .tl-note.is-next.is-urgent .tl-note-bar {
    background: #f59e0b;
  }

  .tl-note--summer .tl-note-bar,
  .tl-note--fans .tl-note-bar {
    background: #f59e0b;
  }

  .tl-note--finale .tl-note-bar {
    background: #eab308;
  }

  .tl-note--scenario .tl-note-bar {
    background: #38bdf8;
  }

  .tl-note-name {
    font-weight: 650;
    color: var(--color-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tl-note-cd {
    font-weight: 800;
    color: #22c55e;
    flex: none;
  }

  .tl-note--summer .tl-note-cd,
  .tl-note--fans .tl-note-cd {
    color: #f59e0b;
  }

  .tl-note--finale .tl-note-cd {
    color: #eab308;
  }

  .tl-note--scenario .tl-note-cd {
    color: #38bdf8;
  }

  .tl-note.is-next .tl-note-name {
    color: var(--color-text);
    font-weight: 750;
  }

  .tl-note.is-next.is-urgent .tl-note-cd {
    color: #f59e0b;
  }

  .tl-note.is-done {
    opacity: 0.42;
  }

  :global([data-theme='light']) .tl-bar {
    background: color-mix(in srgb, var(--phase-accent) 16%, #ffffff);
  }

  :global([data-theme='light']) .tl-phase-label {
    color: color-mix(in srgb, var(--phase-fill) 78%, #0f172a);
    text-shadow: none;
  }

  :global([data-theme='light']) .tl-bar.is-active .tl-phase-label,
  :global([data-theme='light']) .tl-bar.is-complete .tl-phase-label {
    color: #0f172a;
    text-shadow: 0 1px 0 rgba(255, 255, 255, 0.55);
  }

  :global([data-theme='light']) .tl-summer-tag {
    color: #92400e;
    text-shadow: none;
  }

  :global([data-theme='light']) .tl-cursor {
    background: #0f172a;
    box-shadow: 0 0 4px rgba(15, 23, 42, 0.45);
  }

  :global([data-theme='light']) .tl-note--finale .tl-note-cd {
    color: #b45309;
  }

  /* ── Compact, evenly-aligned Turn History Log popover ────────────────────── */

  .turn-log-popover {
    position: absolute;
    z-index: 30;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 6px 8px;
    border: 1px solid var(--border-secondary);
    border-radius: var(--radius-md);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-dropdown);
  }

  .turn-log-head {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .turn-log-head strong {
    font-size: 11.5px;
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
  }

  .turn-log-hint {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .turn-log-close {
    margin-left: auto;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    color: var(--color-text-muted);
    cursor: pointer;
    flex: none;
  }

  .turn-log-close:hover {
    color: var(--color-text);
    background: var(--surface-3);
  }

  .turn-log-empty {
    margin: 0;
    font-size: 11px;
    color: var(--color-text-muted);
  }

  .turn-log-scroll {
    max-height: 175px;
    overflow-y: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
  }

  .turn-log-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }

  .turn-log-table th,
  .turn-log-table td {
    padding: 3px 6px;
    border-bottom: 1px solid var(--border-subtle);
    text-align: left;
    vertical-align: middle;
    white-space: nowrap;
  }

  .turn-log-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 4px 6px;
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 9.5px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .turn-log-table tbody tr:hover td {
    background: color-mix(in srgb, var(--surface-2) 65%, transparent);
  }

  .turn-log-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .log-turn-inline {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
  }

  .log-turn-inline strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .log-cal {
    font-size: 9.5px;
    color: var(--color-text-muted);
  }

  /* Inner flex container keeps <td> a true table-cell so row borders stay 100% level. */
  .log-action-inner {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
    color: var(--color-text);
  }

  .log-tag {
    padding: 0 4px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    font-size: 9.5px;
    font-weight: 650;
    color: var(--color-text-muted);
  }

  .log-tag--skill {
    color: var(--stat-speed);
  }

  .log-stat-list {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .log-stat-item {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 700;
    color: var(--color-success);
    white-space: nowrap;
  }

  .log-stat-item.is-neg {
    color: var(--color-danger);
  }

  .log-stat-item img {
    width: 11px;
    height: 11px;
    object-fit: contain;
  }

  .log-sp-val {
    display: inline-flex;
    align-items: center;
    gap: 1px;
  }

  .log-num {
    text-align: right !important;
    font-weight: 700;
  }

  .log-muted {
    color: var(--color-text-subtle);
  }

  .is-pos {
    color: var(--color-success);
  }

  .is-neg {
    color: var(--color-danger);
  }
</style>
