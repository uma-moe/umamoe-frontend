<script lang="ts">
  import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    formatRaceTime,
    hpRemainingColor,
    moodName,
    runningStyleIcon,
    runningStyleName
  } from '@/lib/race/replay/race-display';
  import { moodIcon } from '@/lib/game-assets/art-links';
  import TextField from '@/components/controls/TextField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    capturedTrainerName,
    portrait,
    rate,
    skillPointsStat,
    stats,
    styleColors
  } from '../../analysis-view';
  import { formatRate, isSmallSample } from '../session-insights';
  import { rateClass } from '../session-kpis';
  import {
    average,
    median,
    moodCounts,
    runConditions,
    shareOf,
    type UmaRecord
  } from './session-uma-records';
  import { theme } from '@/stores/theme';

  let {
    records,
    selectedKey,
    neutral,
    survivalTolerance = $bindable(0),
    skillCatalog,
    pending,
    oninspect
  }: {
    records: UmaRecord[];
    selectedKey?: string;
    neutral: { win: number; top3: number };
    survivalTolerance?: number;
    skillCatalog?: Map<number, SkillData>;
    pending: boolean;
    oninspect?: (umaKey: string) => void;
  } = $props();

  const id = $props.id();
  const toleranceId = id + '-tolerance';

  const conditions = $derived(runConditions(survivalTolerance));
  const hasMultipleTrainers = $derived(
    new Set(records.map((record) => capturedTrainerName(record.representative)).filter(Boolean))
      .size > 1
  );
  const hasDownhill = $derived(
    records.some((record) => record.runs.some((run) => run.downhill !== undefined))
  );
  const hasPace = $derived(
    records.some((record) =>
      record.runs.some((run) => run.paceUp !== undefined || run.paceDown !== undefined)
    )
  );

  const columnHelp: Record<string, string> = {
    'Last spurt':
      'Share of runs whose last spurt started within 3 m of the first check at full target speed, with average spurt delay below.',
    'HP result':
      'Share of runs that reached the finish with HP left (or within the survival tolerance), with average finish HP below.',
    Rushed: 'Share of runs where the Uma became rushed (kakari) at least once.',
    Duel: 'Share of runs with a final-straight duel, plus average duel duration when resimulated.',
    Downhill: 'Average seconds in downhill mode, with pre-late duration below.',
    Pace: 'Average seconds in Pace Up / Speed Up / Overtake (green) and Pace Down (blue).',
    'Avg. time': 'Average finish time, with median below. Hover for fastest to slowest range.',
    Stats: 'Base stats and total SP cost of learned skills before hint discounts.'
  };

  const columns = $derived<TableColumn[]>([
    { key: 'name', label: 'Uma' },
    { key: 'style', label: 'Style', sortable: false },
    { key: 'mood', label: 'Mood', sortable: false },
    { key: 'runs', label: 'Runs', numeric: true },
    { key: 'winrate', label: 'Win rate', numeric: true },
    { key: 'spurt', label: 'Last spurt', numeric: true },
    { key: 'survived', label: 'HP result', numeric: true },
    { key: 'rushed', label: 'Rushed', numeric: true },
    { key: 'dueled', label: 'Duel', numeric: true },
    ...(hasDownhill ? [{ key: 'downhill', label: 'Downhill', numeric: true }] : []),
    ...(hasPace ? [{ key: 'pace', label: 'Pace', numeric: true }] : []),
    { key: 'time', label: 'Avg. time', numeric: true },
    { key: 'stats', label: 'Stats', sortable: false }
  ]);

  const rows = $derived(
    records.map((record) => {
      const wins = record.runs.filter((run) => run.finishOrder === 1).length;
      const top3 = record.runs.filter((run) => run.finishOrder <= 3).length;
      const avgFinish = average(record.runs.map((run) => run.finishOrder));
      const times = record.runs.flatMap((run) =>
        run.finishTime === undefined ? [] : [run.finishTime]
      );
      const conditionRates = Object.fromEntries(
        conditions.map((condition) => [condition.id, shareOf(record.runs, condition)?.rate ?? '-'])
      );

      const rushedCount = record.runs.filter((run) => run.rushed).length;
      const duelCount = record.runs.filter((run) => run.dueled).length;
      const avgDelay = average(record.runs.map((run) => run.spurtDelay));
      const avgFinishHp = average(record.runs.map((run) => run.finishHp));
      const avgDownhill = average(record.runs.map((run) => run.downhill));
      const avgDownhillEarly = average(record.runs.map((run) => run.downhillPreLate));
      const avgDuelSeconds = average(
        record.runs.filter((run) => run.dueled).map((run) => run.duelSeconds)
      );
      const avgPaceUp = average(record.runs.map((run) => run.paceUp));
      const avgPaceDown = average(record.runs.map((run) => run.paceDown));

      return {
        id: record.key,
        name: record.name,
        runs: record.runs.length,
        wins,
        top3Count: top3,
        avgFinish: avgFinish ?? '-',
        winrate: rate(wins, record.runs.length),
        top3: rate(top3, record.runs.length),
        ...conditionRates,
        avgDelay: avgDelay ?? '-',
        avgFinishHp: avgFinishHp ?? '-',
        rushedCount,
        duelCount,
        duelSeconds: avgDuelSeconds ?? '-',
        downhill: avgDownhill ?? '-',
        downhillEarly: avgDownhillEarly ?? '-',
        pace: avgPaceUp ?? '-',
        paceDown: avgPaceDown ?? '-',
        time: average(times) ?? '-',
        medianTime: median(times) ?? '-',
        fastest: times.length ? Math.min(...times) : '-',
        slowest: times.length ? Math.max(...times) : '-'
      };
    })
  );

  function skillPoints(runner: RaceRunner) {
    if (!skillCatalog) return undefined;
    return skillPointTotal(skillCatalog, runner.skillIds) ?? undefined;
  }

  function runnerSubline(record: UmaRecord, avgFinish: unknown): string {
    const parts: string[] = [];
    const trainer = capturedTrainerName(record.representative);
    if (hasMultipleTrainers && trainer) parts.push(`[${trainer}]`);

    if (typeof avgFinish === 'number') {
      parts.push(`Avg. #${avgFinish.toFixed(1)}`);
    }

    if (record.score !== undefined) {
      parts.push(record.score.toLocaleString());
    }

    return parts.join(', ');
  }

  function inspect(key: string) {
    oninspect?.(key);
  }

  function setTolerance(next: string) {
    const raw = Number(next);
    survivalTolerance = Number.isFinite(raw) && raw >= 0 ? Math.min(1000, raw) : 0;
  }
</script>

<section
  class="uma-results"
  aria-label="Your Umas performance"
>
  <header>
    <div class="results-title">
      <h2>Your Umas</h2>
      <InspectPopover label="Reading your Umas">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <h3>Reading your Umas</h3>
        <p>
          Each row combines every run of one Uma build across the active races. Select any Uma to
          open her placement breakdown, recovery scenarios, spot struggle splits, and skill
          activation rates.
        </p>
        <p>
          Last spurt, duel, downhill, and pace columns populate once the races are resimulated. Full
          survival tolerance counts runs that ran out of HP within that distance of the finish.
        </p>
      </InspectPopover>
    </div>
    <div
      class="tolerance-field"
      title="Count runs that ran out of HP within this many metres of the finish as survived"
    >
      <span class="tolerance-label">Full survival within</span>
      <span class="tolerance-input">
        <TextField
          id={toleranceId}
          label="Full survival within (m)"
          hideLabel
          type="number"
          inputmode="numeric"
          min={0}
          max={1000}
          step={10}
          bind:value={() => String(survivalTolerance), setTolerance}
        />
      </span>
      <span
        class="tolerance-unit"
        aria-hidden="true"
      >
        m
      </span>
    </div>
  </header>

  <DataTable
    plain
    compact
    caption="Your Umas"
    {columnHelp}
    pinnedColumns={1}
    emptyMessage="No player runners were identified in these captures."
    {rows}
    rowKey="id"
    onrowclick={(row) => inspect(String(row.id))}
    {columns}
  >
    {#snippet cell(row, column)}
      {@const record = records.find((item) => item.key === row.id)}
      {#if !record}
        {row[column.key]}
      {:else if column.key === 'name'}
        {@const subline = runnerSubline(record, row.avgFinish)}
        <button
          type="button"
          class="runner-name"
          class:focused={selectedKey === record.key}
          aria-label={'Inspect ' + record.name + ' details'}
          onclick={(event) => {
            event.stopPropagation();
            inspect(record.key);
          }}
        >
          <span class="rank-slot">
            {#if record.grade !== undefined}
              <RankBadge
                rarity={record.grade}
                size="sm"
              />
            {:else if record.score !== undefined}
              <RankBadge
                score={record.score}
                size="sm"
              />
            {/if}
          </span>
          <Artwork
            src={portrait(record.cardId)}
            alt=""
            size="sm"
          />
          <span class="runner-meta">
            <strong>{record.name}</strong>
            {#if subline}
              <small>{subline}</small>
            {/if}
          </span>
          <Icon
            name="arrow-right"
            size={14}
          />
        </button>
      {:else if column.key === 'style'}
        {@const styleIcon = runningStyleIcon(record.style)}
        {#if styleIcon}
          <img
            class="style-icon"
            src={styleIcon}
            alt={runningStyleName(record.style)}
            title={runningStyleName(record.style)}
            width="34"
            height="34"
          />
        {:else}
          <span
            class="style-pill"
            style:--style-color={styleColors[record.style] ?? styleColors[0]}
            title={runningStyleName(record.style)}
          >
            {runningStyleName(record.style, true)}
          </span>
        {/if}
      {:else if column.key === 'mood'}
        {@const moods = moodCounts(record.runs)}
        {#if moods.length === 1}
          {@const singleMood = moodName(moods[0]!.mood)}
          {#if singleMood}
            <img
              class="mood"
              src={moodIcon(singleMood)}
              alt={singleMood + ' mood'}
              title={moods[0]!.count + ' × ' + singleMood + ' mood'}
              width="34"
              height="34"
            />
          {:else}
            <span class="value unmeasured">-</span>
          {/if}
        {:else if moods.length > 1}
          <span class="mood-mix">
            {#each moods as item (item.mood)}
              {@const label = moodName(item.mood)}
              {#if label}
                <span
                  class="mood-count"
                  title={item.count + ' × ' + label + ' mood'}
                >
                  <img
                    src={moodIcon(label)}
                    alt={label}
                    width="26"
                    height="26"
                  />
                  <b>{item.count}</b>
                </span>
              {/if}
            {/each}
          </span>
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'runs'}
        <span class="value">{row.runs}</span>
        <small>{row.wins === 1 ? '1 win' : row.wins + ' wins'}</small>
      {:else if column.key === 'winrate'}
        <span
          class="value {isSmallSample(Number(row.runs))
            ? 'few'
            : (rateClass(Number(row.winrate), Number(row.runs), neutral.win) ?? '')}"
        >
          {formatRate(Number(row.winrate))}
        </span>
        <small>Top 3 {formatRate(Number(row.top3))}</small>
      {:else if column.key === 'spurt'}
        {#if typeof row.spurt === 'number'}
          <span
            class="value"
            style:color={hpRemainingColor(row.spurt, $theme === 'dark')}
          >
            {formatRate(row.spurt)}
          </span>
          {#if typeof row.avgDelay === 'number'}
            <small>
              {row.avgDelay < 0.05 ? 'On time' : 'Avg +' + row.avgDelay.toFixed(1) + 'm'}
            </small>
          {/if}
        {:else}
          <span
            class="value unmeasured"
            title={pending ? 'Resimulating the races' : 'Available after resimulation'}
          >
            {pending ? '…' : '-'}
          </span>
        {/if}
      {:else if column.key === 'survived'}
        {#if typeof row.survived === 'number'}
          <span
            class="value"
            style:color={hpRemainingColor(row.survived, $theme === 'dark')}
          >
            {formatRate(row.survived)}
          </span>
          {#if typeof row.avgFinishHp === 'number'}
            <small>{Math.round(row.avgFinishHp).toLocaleString()} HP avg</small>
          {/if}
        {:else}
          <span
            class="value unmeasured"
            title={pending ? 'Resimulating the races' : 'Not measured in these captures'}
          >
            {pending ? '…' : '-'}
          </span>
        {/if}
      {:else if column.key === 'rushed'}
        {#if typeof row.rushed === 'number'}
          <span
            class="value"
            class:mode-active={row.rushed > 0}
          >
            {formatRate(row.rushed)}
          </span>
          <small>{row.rushedCount}/{row.runs}</small>
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'dueled'}
        {#if typeof row.dueled === 'number'}
          <span
            class="value"
            class:mode-active={row.dueled > 0}
          >
            {formatRate(row.dueled)}
          </span>
          {#if typeof row.duelSeconds === 'number'}
            <small>{row.duelSeconds.toFixed(1)}s avg</small>
          {:else}
            <small>{row.duelCount}/{row.runs}</small>
          {/if}
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'downhill'}
        {#if typeof row.downhill === 'number'}
          <span
            class="value"
            class:mode-time={row.downhill > 0}
          >
            {row.downhill.toFixed(1)}s
          </span>
          {#if typeof row.downhillEarly === 'number' && row.downhill > 0}
            <small>{row.downhillEarly.toFixed(1)}s pre-late</small>
          {/if}
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'pace'}
        {#if typeof row.pace === 'number' || typeof row.paceDown === 'number'}
          <span class="value pace-up">
            {typeof row.pace === 'number' ? '↑' + row.pace.toFixed(1) + 's' : '-'}
          </span>
          {#if typeof row.paceDown === 'number' && row.paceDown > 0}
            <small class="pace-down">↓{row.paceDown.toFixed(1)}s</small>
          {/if}
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'time'}
        {#if typeof row.time === 'number'}
          <span
            class="value"
            title={typeof row.fastest === 'number' && typeof row.slowest === 'number'
              ? `Fastest ${formatRaceTime(row.fastest, 2)}, slowest ${formatRaceTime(row.slowest, 2)}`
              : undefined}
          >
            {formatRaceTime(row.time, 2)}
          </span>
          {#if typeof row.medianTime === 'number'}
            <small>med {formatRaceTime(row.medianTime, 2)}</small>
          {/if}
        {:else}
          <span class="value unmeasured">-</span>
        {/if}
      {:else if column.key === 'stats'}
        <div class="result-stats">
          <StatStrip
            items={[
              ...stats(record.representative),
              skillPointsStat(skillPoints(record.representative))
            ]}
            label={record.name + ' build stats'}
            presentation="values"
            compact
          />
        </div>
      {:else}
        {row[column.key]}
      {/if}
    {/snippet}
  </DataTable>
</section>

<style>
  @import './session-uma-records.css';
</style>
