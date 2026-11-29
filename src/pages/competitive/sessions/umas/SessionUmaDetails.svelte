<script lang="ts">
  import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    formatRaceTime,
    hpRemainingColor,
    moodName,
    ordinalPlace,
    runningStyleIcon,
    runningStyleName
  } from '@/lib/race/replay/race-display';
  import { moodIcon } from '@/lib/game-assets/art-links';
  import { normalizeVeteranRecord } from '@/lib/veterans/records/veteran-normalizer';
  import { veteranSupportCards } from '@/lib/veterans/records/veteran-profile';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import AptitudeTile from '@/components/game/AptitudeTile.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import RunnerLineage from '../../runners/RunnerLineage.svelte';
  import RunnerSupportDeck from '../../runners/RunnerSupportDeck.svelte';
  import { raceAptitudes, type RaceContext } from '../../runners/race-aptitudes';
  import { portrait, rate, skillPointsStat, stats, styleColors } from '../../analysis-view';
  import { formatRate } from '../session-insights';
  import { rateClass } from '../session-kpis';
  import type { FocusedRace } from '../team/session-team-focus';
  import { analyzeTeamSkills } from '../skills/session-skill-analysis';
  import SessionUmaBehaviourCard from './SessionUmaBehaviourCard.svelte';
  import SessionUmaHpCard from './SessionUmaHpCard.svelte';
  import SessionUmaSkillsCard from './SessionUmaSkillsCard.svelte';
  import {
    average,
    median,
    runConditions,
    shareOf,
    type UmaRecord,
    type UmaRun
  } from './session-uma-records';
  import { theme } from '@/stores/theme';

  interface Props {
    records: UmaRecord[];
    selectedKey?: string;
    playerRaces: FocusedRace[];
    neutral: { win: number; top3: number };
    raceContext?: RaceContext;
    survivalTolerance?: number;
    skillNames: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    skillEffects?: Map<number, SkillEffectAlternative[]>;
    onselectuma?: (umaKey: string) => void;
    onbuild?: (runner: RaceRunner, raceIndex: number) => void;
    onskills?: (umaKey: string) => void;
  }

  let {
    records,
    selectedKey,
    playerRaces,
    neutral,
    raceContext = {},
    survivalTolerance = $bindable(0),
    skillNames,
    skillCatalog,
    skillEffects,
    onselectuma,
    onbuild,
    onskills
  }: Props = $props();

  const id = $props.id();
  const pickerId = id + '-uma';
  const toleranceId = id + '-tolerance';

  const recordIndex = $derived.by(() => {
    if (records.length === 0) return -1;
    const found = selectedKey ? records.findIndex((item) => item.key === selectedKey) : -1;
    return found >= 0 ? found : 0;
  });
  const record = $derived(recordIndex >= 0 ? records[recordIndex] : undefined);

  const umaChoices = $derived(
    records.map((item) => {
      const itemWins = item.runs.filter((run) => run.finishOrder === 1).length;
      const runLabel = item.runs.length === 1 ? '1 run' : `${item.runs.length} runs`;
      const winLabel = itemWins === 1 ? '1 win' : `${itemWins} wins`;
      return {
        value: item.key,
        label: item.name,
        image: portrait(item.cardId),
        description: `${runningStyleName(item.style)}, ${runLabel}, ${winLabel}`
      };
    })
  );

  const runner = $derived(record?.representative);
  const styleColor = $derived(styleColors[record?.style ?? 0] ?? styleColors[0]);
  const styleBadge = $derived(record ? runningStyleIcon(record.style) : undefined);
  const skillPoints = $derived(
    runner && skillCatalog
      ? (skillPointTotal(skillCatalog, runner.skillIds) ?? undefined)
      : undefined
  );
  const statItems = $derived(runner ? [...stats(runner), skillPointsStat(skillPoints)] : []);
  const aptitudes = $derived(runner ? raceAptitudes(runner, raceContext) : []);
  const deck = $derived(
    runner
      ? veteranSupportCards(runner.raw).map((card) => ({
          id: card.support_card_id,
          lb: card.limit_break_count ?? 0
        }))
      : []
  );
  const parents = $derived.by(() => {
    if (!runner) return [];
    try {
      return normalizeVeteranRecord(runner.raw).parents;
    } catch {
      return [];
    }
  });

  const runs = $derived(record?.runs ?? []);
  const conditions = $derived(runConditions(survivalTolerance));
  const wins = $derived(runs.filter((run) => run.finishOrder === 1).length);
  const podiums = $derived(runs.filter((run) => run.finishOrder <= 3).length);
  const winRate = $derived(rate(wins, runs.length));
  const podiumRate = $derived(rate(podiums, runs.length));
  const avgFinish = $derived(average(runs.map((run) => run.finishOrder)));
  const bestFinish = $derived(
    runs.length ? Math.min(...runs.map((run) => run.finishOrder)) : undefined
  );
  const worstFinish = $derived(
    runs.length ? Math.max(...runs.map((run) => run.finishOrder)) : undefined
  );

  const spurtShare = $derived(
    shareOf(
      runs,
      conditions.find((item) => item.id === 'spurt')!
    )
  );
  const survivalShare = $derived(
    shareOf(
      runs,
      conditions.find((item) => item.id === 'survived')!
    )
  );
  const rushedCount = $derived(runs.filter((run) => run.rushed).length);
  const duelCount = $derived(runs.filter((run) => run.dueled).length);
  const rushedRate = $derived(rate(rushedCount, runs.length));
  const duelRate = $derived(rate(duelCount, runs.length));
  const avgDelay = $derived(average(runs.map((run) => run.spurtDelay)));
  const avgFinishHp = $derived(average(runs.map((run) => run.finishHp)));
  const times = $derived(
    runs.flatMap((run) => (run.finishTime === undefined ? [] : [run.finishTime]))
  );
  const avgTime = $derived(average(times));
  const medTime = $derived(median(times));

  const placementCounts = $derived.by(() => {
    const raceField = Math.max(0, ...playerRaces.map((race) => race.capture.runners.length));
    const maxFinish = Math.max(
      0,
      ...runs.map((run) => (Number.isFinite(run.finishOrder) ? Math.floor(run.finishOrder) : 0))
    );
    const field = Math.max(1, Math.min(36, Math.max(raceField, maxFinish)));
    const counts = Array<number>(field).fill(0);
    for (const run of runs) {
      const slot = Math.floor(run.finishOrder) - 1;
      if (slot >= 0 && slot < counts.length) {
        counts[slot] = (counts[slot] ?? 0) + 1;
      }
    }

    return counts;
  });
  const mostPlacements = $derived(Math.max(1, ...placementCounts));

  const moodBreakdown = $derived.by(() => {
    const groups = new Map<number, UmaRun[]>();
    for (const run of runs) {
      if (run.mood === undefined) continue;
      const list = groups.get(run.mood);
      if (list) list.push(run);
      else groups.set(run.mood, [run]);
    }

    return [5, 4, 3, 2, 1]
      .filter((mood) => groups.has(mood))
      .map((mood) => {
        const list = groups.get(mood)!;
        const moodWins = list.filter((run) => run.finishOrder === 1).length;
        const moodTop3 = list.filter((run) => run.finishOrder <= 3).length;
        const label = moodName(mood);
        return {
          mood,
          label: label ?? String(mood),
          icon: label ? moodIcon(label) : undefined,
          runs: list.length,
          wins: moodWins,
          top3: moodTop3,
          winRate: rate(moodWins, list.length),
          top3Rate: rate(moodTop3, list.length),
          avgFinish: average(list.map((run) => run.finishOrder)) ?? 0
        };
      });
  });

  const umaSkills = $derived(
    record
      ? analyzeTeamSkills(playerRaces, {
          skillNames,
          skillCatalog,
          skillEffects,
          umaKey: record.key
        })
      : []
  );

  function stepUma(direction: number) {
    const next = records[recordIndex + direction];
    if (next) onselectuma?.(next.key);
  }

  function setTolerance(next: string) {
    const raw = Number(next);
    survivalTolerance = Number.isFinite(raw) && raw >= 0 ? Math.min(1000, raw) : 0;
  }
</script>

{#if !record || !runner}
  <div class="uma-details-panel">
    <EmptyState
      compact
      icon="user"
      title="No Uma selected"
      description="No player Umas were found in the current team scope."
    />
  </div>
{:else}
  <div class="uma-details-panel">
    <header class="report-heading">
      <h2>Uma details</h2>
      <div class="runner-switcher">
        <Button
          variant="secondary"
          size="sm"
          icon="arrow-left"
          ariaLabel="Previous Uma"
          disabled={recordIndex <= 0}
          onclick={() => stepUma(-1)}
        />
        <div class="runner-select">
          <SelectField
            id={pickerId}
            label="Uma"
            hideLabel
            options={umaChoices}
            bind:value={() => record.key, (next) => onselectuma?.(next)}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="arrow-right"
          ariaLabel="Next Uma"
          disabled={recordIndex >= records.length - 1}
          onclick={() => stepUma(1)}
        />
      </div>
      <div class="heading-tools">
        <div
          class="tolerance-field"
          title="Count runs that ran out of HP within this many metres of the finish as survived"
        >
          <span>Full survival within</span>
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
          <span aria-hidden="true">m</span>
        </div>
        {#if onskills}
          <Button
            variant="secondary"
            size="sm"
            icon="star"
            onclick={() => onskills(record.key)}
          >
            Skill timing
          </Button>
        {/if}
        {#if onbuild}
          <Button
            variant="secondary"
            size="sm"
            icon="clipboard"
            onclick={() => onbuild(runner, runs[0]?.raceIndex ?? 0)}
          >
            Build details
          </Button>
        {/if}
      </div>
    </header>

    <div class="uma-report">
      <section
        class="runner-profile report-card"
        aria-label={record.name + ' profile'}
        style:--runner-color={styleColor}
      >
        <div class="profile-zones">
          <section
            class="profile-zone profile-identity"
            aria-label="Runner"
          >
            <div class="identity-title">
              <Artwork
                src={portrait(record.cardId)}
                alt=""
                size="sm"
              />
              <div>
                <h3>{record.name}</h3>
                {#if runner.trainerName}
                  <p class="trainer">{runner.trainerName}</p>
                {/if}
              </div>
              {#if styleBadge}
                <img
                  class="style-badge"
                  src={styleBadge}
                  alt={runningStyleName(record.style)}
                  title={runningStyleName(record.style)}
                  width="32"
                  height="32"
                />
              {:else}
                <span
                  class="style-pill"
                  style:--style-color={styleColor}
                >
                  {runningStyleName(record.style, true)}
                </span>
              {/if}
            </div>
            <dl class="zone-metrics">
              <div
                class="metric"
                class:winner={wins > 0}
              >
                <dt>Record</dt>
                <dd>
                  <strong>{formatRate(winRate)}</strong>
                  <small>{wins}/{runs.length} wins, {podiums} top-3</small>
                </dd>
              </div>
              {#if avgFinish !== undefined}
                <div
                  class="metric"
                  class:podium={avgFinish <= 3}
                >
                  <dt>Average</dt>
                  <dd>
                    <strong>#{avgFinish.toFixed(1)}</strong>
                    {#if bestFinish !== undefined && worstFinish !== undefined}
                      <small>
                        {bestFinish === worstFinish
                          ? ordinalPlace(bestFinish)
                          : ordinalPlace(bestFinish) + ' to ' + ordinalPlace(worstFinish)}
                      </small>
                    {/if}
                  </dd>
                </div>
              {/if}
              {#if record.score !== undefined || record.grade !== undefined}
                <div class="metric">
                  <dt>Rank</dt>
                  <dd>
                    {#if record.grade !== undefined}
                      <RankBadge
                        rarity={record.grade}
                        size="xs"
                      />
                    {:else if record.score !== undefined}
                      <RankBadge
                        score={record.score}
                        size="xs"
                      />
                    {/if}
                    {#if record.score !== undefined}
                      <strong>{record.score.toLocaleString()}</strong>
                    {/if}
                  </dd>
                </div>
              {/if}
            </dl>
          </section>

          <section
            class="profile-zone profile-build"
            aria-label="Build"
          >
            <h3>Build</h3>
            <StatStrip
              items={statItems}
              label={record.name + ' build stats'}
              presentation="tiles"
              compact
            />
            <div
              class="race-aptitudes"
              aria-label="Aptitudes for this race"
            >
              {#each aptitudes as item (item.group)}
                <AptitudeTile
                  label={item.label ?? item.group}
                  grade={item.grade}
                  title={item.group + ': ' + (item.label ?? 'not detected')}
                />
              {/each}
            </div>
          </section>

          <section
            class="profile-zone profile-result"
            aria-label="Session outcomes"
          >
            <h3>Session outcomes</h3>
            <dl class="zone-metrics">
              <div class="metric">
                <dt>Last spurt</dt>
                <dd>
                  <strong
                    style:color={spurtShare
                      ? hpRemainingColor(spurtShare.rate, $theme === 'dark')
                      : undefined}
                  >
                    {spurtShare ? formatRate(spurtShare.rate) : '-'}
                  </strong>
                  {#if avgDelay !== undefined}
                    <small>
                      {avgDelay < 0.05 ? 'On time' : 'Avg +' + avgDelay.toFixed(1) + 'm'}
                    </small>
                  {/if}
                </dd>
              </div>
              <div class="metric">
                <dt>
                  {survivalTolerance > 0
                    ? `Survived (≤${Math.round(survivalTolerance)}m)`
                    : 'HP result'}
                </dt>
                <dd>
                  <strong
                    style:color={survivalShare
                      ? hpRemainingColor(survivalShare.rate, $theme === 'dark')
                      : undefined}
                  >
                    {survivalShare ? formatRate(survivalShare.rate) : '-'}
                  </strong>
                  {#if avgFinishHp !== undefined}
                    <small>{Math.round(avgFinishHp).toLocaleString()} HP avg</small>
                  {/if}
                </dd>
              </div>
              <div class="metric">
                <dt>Avg. time</dt>
                <dd>
                  <strong>{avgTime === undefined ? '-' : formatRaceTime(avgTime, 2)}</strong>
                  {#if medTime !== undefined}
                    <small class="time-behind">med {formatRaceTime(medTime, 2)}</small>
                  {/if}
                </dd>
              </div>
              <div
                class="metric"
                class:good={rushedCount === 0}
                class:bad={rushedRate >= 30}
              >
                <dt>Rushed / Duel</dt>
                <dd>
                  <strong>{formatRate(rushedRate)}</strong>
                  <small>rushed, {formatRate(duelRate)} duel</small>
                </dd>
              </div>
            </dl>
          </section>

          <div class="profile-zone profile-deck">
            <RunnerSupportDeck {deck} />
          </div>
          <div class="profile-zone profile-parents">
            <RunnerLineage {parents} />
          </div>
        </div>
      </section>

      <div class="report-grid">
        <SessionUmaHpCard
          umaName={record.name}
          {runs}
          {playerRaces}
          neutralWin={neutral.win}
          courseDistance={raceContext.distance}
          {survivalTolerance}
        />

        <div class="secondary-column">
          <section
            class="report-block report-card placements-mood-card"
            aria-label="Placements and mood breakdown"
          >
            <header class="section-heading">
              <h3>
                Placements &amp; mood
                <small>
                  {runs.length}
                  {runs.length === 1 ? 'run' : 'runs'}, {formatRate(podiumRate)} podium
                </small>
              </h3>
            </header>

            <div
              class="placements-mood-body"
              class:has-mood={moodBreakdown.length > 0}
            >
              <ol
                class="placements"
                style:--places={placementCounts.length}
              >
                {#each placementCounts as count, index (index)}
                  {@const share = rate(count, runs.length)}
                  <li
                    title={`${ordinalPlace(index + 1)}: ${count} ${count === 1 ? 'race' : 'races'} (${formatRate(share)})`}
                  >
                    <strong>{count > 0 ? Math.round(share) + '%' : '0%'}</strong>
                    <span class="bar">
                      <i
                        class:win={index === 0}
                        class:podium={index === 1 || index === 2}
                        style:height={(count / mostPlacements) * 100 + '%'}
                      ></i>
                    </span>
                    <span class="place-label">{ordinalPlace(index + 1)}</span>
                    <small>{count}</small>
                  </li>
                {/each}
              </ol>

              {#if moodBreakdown.length > 0}
                <div class="mood-panel">
                  <table class="compact-table">
                    <thead>
                      <tr>
                        <th scope="col">Mood</th>
                        <th scope="col">Runs</th>
                        <th scope="col">Win</th>
                        <th scope="col">Top 3</th>
                        <th scope="col">Avg.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {#each moodBreakdown as item (item.mood)}
                        <tr>
                          <th scope="row">
                            <span class="mood-row-label">
                              {#if item.icon}
                                <img
                                  src={item.icon}
                                  alt=""
                                  width="20"
                                  height="20"
                                />
                              {/if}
                              <span>{item.label}</span>
                            </span>
                          </th>
                          <td>{item.runs}</td>
                          <td>
                            <strong class={rateClass(item.winRate, item.runs, neutral.win)}>
                              {formatRate(item.winRate)}
                            </strong>
                            <small>{item.wins}/{item.runs}</small>
                          </td>
                          <td>{formatRate(item.top3Rate)}</td>
                          <td>#{item.avgFinish.toFixed(1)}</td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              {/if}
            </div>
          </section>

          <SessionUmaBehaviourCard
            umaName={record.name}
            {runs}
            learnedDodgingDanger={record.learnedDodgingDanger}
            neutralWin={neutral.win}
          />
        </div>
      </div>

      <SessionUmaSkillsCard
        umaName={record.name}
        skills={umaSkills}
      />
    </div>
  </div>
{/if}

<style>
  @import '../../race-analysis/diagnostics/diagnostics-section.css';
  @import '../../race-analysis/diagnostics/report-card.css';
  @import '../../race-analysis/diagnostics/report/report-section.css';
  @import '../../race-analysis/replay/runner/replay-runner-profile.css';
  @import './session-uma-details.css';
</style>
