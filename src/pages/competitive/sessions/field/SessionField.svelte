<script lang="ts">
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { MultiRaceAnalysis, MultiRaceCharacterStats } from '@/lib/race/multi-race-analysis';
  import { runningStyleName } from '@/lib/race/replay/race-display';
  import Artwork from '@/components/game/Artwork.svelte';
  import Button from '@/components/controls/Button.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import SessionKpis from '../SessionKpis.svelte';
  import { percent, portrait, rate, styleColors } from '../../analysis-view';
  import { opponentScoreKpi, rateClass, styleKpi, umaKpi, type SessionKpi } from '../session-kpis';
  import {
    averageRoom,
    bestPlacingOpponents,
    formatRate,
    isSmallSample,
    pacePromotionRooms,
    roomCompositions,
    scoreAverages,
    sessionBaseline,
    standoutUma,
    styleShares,
    styleStandouts,
    timesNeutral,
    umaStyleMix,
    type OpponentRecord
  } from '../session-insights';

  interface Props {
    analysis: MultiRaceAnalysis;
    captures: ParsedRaceCapture[];
    onstyle?: (style: string) => void;
    onuma?: (charaKey: string) => void;
  }

  let { analysis, captures, onstyle, onuma }: Props = $props();

  const EVEN_RANGE = 0.1;
  const LISTED_ROOMS = 12;
  const LISTED_UMAS = 6;

  let umaSort = $state<'population' | 'winrate'>('population');
  let opponentSort = $state<'frequency' | 'winrate'>('frequency');
  let fullDialog = $state<'umas' | 'opponents'>();

  const baseline = $derived(sessionBaseline(analysis));
  const shares = $derived(styleShares(analysis));
  const standouts = $derived(styleStandouts(shares));
  const styles = $derived(shares.map((row) => row.style));
  const rooms = $derived(roomCompositions(captures, styles));
  const listedRooms = $derived(rooms.slice(0, LISTED_ROOMS));
  const average = $derived(averageRoom(rooms, styles));
  const roomMax = $derived(Math.max(1, ...rooms.flatMap((room) => room.counts)));
  const pacePromotion = $derived(pacePromotionRooms(captures));
  const trackMax = $derived(
    Math.max(1, ...shares.flatMap((row) => [row.fieldShare, row.winShare]))
  );

  const styleMix = $derived(umaStyleMix(analysis));
  const opponents = $derived(bestPlacingOpponents(captures));
  const scores = $derived(scoreAverages(captures));
  const topUma = $derived(standoutUma(analysis));

  const sortedUmas = $derived(
    [...analysis.characters].sort((left, right) =>
      umaSort === 'population' ? byPopularity(left, right) : byWinRate(left, right)
    )
  );
  const mostUmaEntries = $derived(Math.max(1, ...analysis.characters.map((uma) => uma.races)));

  const sortedOpponents = $derived(
    [...opponents.rows].sort((left, right) =>
      opponentSort === 'frequency'
        ? right.races - left.races || right.wins - left.wins
        : byOpponentWinRate(left, right)
    )
  );
  const mostOpponentRaces = $derived(Math.max(1, ...opponents.rows.map((rival) => rival.races)));

  const kpis = $derived.by(() => {
    const list: SessionKpi[] = [];
    const rival = opponents.rows[0];

    if (standouts.strongest) {
      list.push(styleKpi(standouts.strongest, 'Best running style'));
    } else if (shares[0]) {
      const topByWins = [...shares].sort((a, b) => b.wins - a.wins || b.entries - a.entries)[0];
      if (topByWins) list.push(styleKpi(topByWins, 'Most winning style'));
    }

    list.push({
      id: 'pace-promotion',
      label: 'Pace promotion rooms',
      value: formatRate(rate(pacePromotion, captures.length)),
      detail: `${pacePromotion} of ${captures.length} races without a Front Runner`
    });

    const scoreTile = opponentScoreKpi(scores);
    if (scoreTile) list.push(scoreTile);

    if (rival) {
      list.push({
        id: 'rival',
        label: 'Best-placed opponent',
        value: `${rival.races} of ${opponents.races}`,
        subjects: [{ text: rival.name, cardId: rival.cardId }],
        detail: 'races ahead of other rivals' + (rival.wins > 0 ? ', winning ' + rival.wins : ''),
        action: onuma
          ? { label: 'Skills', icon: 'star', onselect: () => onuma(rival.key) }
          : undefined
      });
    } else if (topUma) {
      list.push(
        umaKpi(
          topUma,
          baseline,
          'Top Uma',
          onuma ? { label: 'Skills', icon: 'star', onselect: () => onuma(topUma.key) } : undefined
        )
      );
    }

    return list;
  });

  function byPopularity(left: MultiRaceCharacterStats, right: MultiRaceCharacterStats) {
    return right.races - left.races || right.wins - left.wins;
  }

  function byWinRate(left: MultiRaceCharacterStats, right: MultiRaceCharacterStats) {
    const measured = Number(isSmallSample(left.races)) - Number(isSmallSample(right.races));
    return (
      measured ||
      rate(right.wins, right.races) - rate(left.wins, left.races) ||
      right.races - left.races
    );
  }

  function byOpponentWinRate(left: OpponentRecord, right: OpponentRecord) {
    const measured = Number(isSmallSample(left.races)) - Number(isSmallSample(right.races));
    return (
      measured ||
      rate(right.wins, right.races) - rate(left.wins, left.races) ||
      right.races - left.races
    );
  }

  function againstField(winShare: number, fieldShare: number) {
    const times = timesNeutral(winShare, fieldShare);
    if (times === undefined) return { label: '-', tone: 'even' };

    const tone = times >= 1 + EVEN_RANGE ? 'over' : times <= 1 - EVEN_RANGE ? 'under' : 'even';
    return { label: times.toFixed(1) + '×', tone };
  }

  function roomCell(count: number, style: number) {
    if (count <= 0) return undefined;

    const strength = Math.round(14 + (count / roomMax) * 56);
    return `color-mix(in srgb, ${styleColors[style] ?? 'currentColor'} ${strength}%, transparent)`;
  }

  function winnersLabel(wins: number[]) {
    return styles
      .map((style, index) => ({ style, wins: wins[index] ?? 0 }))
      .filter((item) => item.wins > 0)
      .map((item) => runningStyleName(item.style) + ' ' + item.wins)
      .join(', ');
  }
</script>

{#snippet umaList(list: MultiRaceCharacterStats[])}
  <div class="column-head umas">
    <span>Uma</span>
    <span>Styles run</span>
    <span>Wins</span>
    <span>{umaSort === 'population' ? 'Field' : 'Win %'}</span>
  </div>
  <ol
    class="uma-list"
    aria-label="Uma breakdown"
  >
    {#each list as uma (uma.key)}
      {@const winRate = rate(uma.wins, uma.races)}
      {@const popRate = rate(uma.races, analysis.entries.length)}
      <li>
        <button
          type="button"
          class="uma-row"
          disabled={!onuma}
          onclick={() => onuma?.(uma.key)}
        >
          <span class="uma-name">
            <Artwork
              src={portrait(uma.cardId)}
              alt=""
              size="xs"
            />
            <span class="name-text">{uma.name}</span>
          </span>
          <span class="share-track">
            <span style:width={(uma.races / mostUmaEntries) * 100 + '%'}>
              {#each styleMix.get(uma.key) ?? [] as part (part.strategy)}
                <i
                  style:width={(part.entries / uma.races) * 100 + '%'}
                  style:background={styleColors[part.strategy]}
                  title={part.entries + ' ' + runningStyleName(part.strategy) + ' entries'}
                ></i>
              {/each}
            </span>
          </span>
          <span
            class="record"
            class:few={isSmallSample(uma.races)}
          >
            {uma.wins}/{uma.races}
          </span>
          {#if umaSort === 'population'}
            <strong>{formatRate(popRate)}</strong>
          {:else}
            <strong class={rateClass(winRate, uma.races, baseline.uma)}>
              {formatRate(winRate)}
            </strong>
          {/if}
        </button>
      </li>
    {/each}
  </ol>
{/snippet}

{#snippet opponentList(list: OpponentRecord[])}
  <div class="column-head opponents">
    <span>Opponent</span>
    <span></span>
    <span>Best-placed</span>
    <span>Won</span>
    <span>Avg. finish</span>
  </div>
  <ol
    class="uma-list opponents"
    aria-label="Best-placed opponents"
  >
    {#each list as rival (rival.key)}
      <li>
        <button
          type="button"
          class="uma-row opponents"
          disabled={!onuma}
          onclick={() => onuma?.(rival.key)}
        >
          <span class="uma-name">
            <Artwork
              src={portrait(rival.cardId)}
              alt=""
              size="xs"
            />
            <span class="name-text">{rival.name}</span>
          </span>
          <span class="share-track">
            <span
              class="rival-share"
              style:width={(rival.races / mostOpponentRaces) * 100 + '%'}
            ></span>
          </span>
          <span class="record">
            {rival.races}
            <small>{percent(rival.races, opponents.races)}</small>
          </span>
          <span class="record">{rival.wins}</span>
          <strong>{(rival.finishTotal / rival.races).toFixed(1)}</strong>
        </button>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="field">
  <SessionKpis
    label="Field at a glance"
    {kpis}
  />

  <div class="panels">
    <ChartFrame
      plain
      surface
      id="session-style-breakdown"
      title="Style breakdown"
      description="Win share above field share means a style outperformed its lobby share."
    >
      <div class="breakdown">
        <div class="breakdown-key">
          <span>Running style</span>
          <span class="track-key">
            <i></i>
            Field
            <i class="win-key"></i>
            Wins
          </span>
          <span>Wins</span>
          <span>vs. field</span>
        </div>
        {#each shares as row (row.style)}
          {@const comparison = againstField(row.winShare, row.fieldShare)}
          <div class="style-row">
            <button
              type="button"
              class="style-link"
              disabled={!onstyle}
              onclick={() => onstyle?.(String(row.style))}
            >
              <i style:background={styleColors[row.style]}></i>
              <span style:color={styleColors[row.style]}>{runningStyleName(row.style)}</span>
              <small>{row.entries}</small>
            </button>
            <div
              class="tracks"
              role="img"
              aria-label={runningStyleName(row.style) +
                ': ' +
                formatRate(row.fieldShare) +
                ' of the field, ' +
                formatRate(row.winShare) +
                ' of wins'}
            >
              <span class="track">
                <i style:width={(row.fieldShare / trackMax) * 100 + '%'}></i>
              </span>
              <span class="track">
                <i
                  style:width={(row.winShare / trackMax) * 100 + '%'}
                  style:background={styleColors[row.style]}
                ></i>
              </span>
            </div>
            <span class="readout">
              <strong>{formatRate(row.winShare)}</strong>
              <small>{formatRate(row.fieldShare)}</small>
            </span>
            <strong
              class="ratio {comparison.tone}"
              class:few={isSmallSample(row.entries)}
              title={row.wins + ' wins from ' + row.entries + ' entries'}
            >
              {comparison.label}
            </strong>
          </div>
        {/each}
        <p class="footnote">vs. field divides win share by field share, so 1.0× is even.</p>
      </div>
    </ChartFrame>

    <ChartFrame
      plain
      surface
      id="session-rooms"
      title="Room compositions"
      description={'Rooms with pace promotion: ' + formatRate(rate(pacePromotion, captures.length))}
    >
      <div
        class="rooms"
        style:--styles={styles.length}
      >
        <div class="room-head">
          {#each styles as style (style)}
            <span style:color={styleColors[style]}>{runningStyleName(style, true)}</span>
          {/each}
          <span>Races</span>
          <span>Won by</span>
        </div>
        <div class="room-row average">
          {#each average as value, index (index)}
            <span class="count">{value.toFixed(1)}</span>
          {/each}
          <span class="races">average</span>
          <span></span>
        </div>
        {#each listedRooms as room (room.key)}
          <div class="room-row">
            {#each room.counts as count, index (index)}
              <span
                class="count"
                class:none={count === 0}
                style:background={roomCell(count, styles[index] ?? 0)}
              >
                {count || '-'}
              </span>
            {/each}
            <span class="races">
              {room.races}
              <small>{formatRate(rate(room.races, captures.length))}</small>
            </span>
            <span
              class="winners"
              role="img"
              aria-label={'Won by ' + (winnersLabel(room.wins) || 'unknown')}
              title={winnersLabel(room.wins)}
            >
              {#each room.wins as wins, index (index)}
                {#if wins > 0}
                  <i
                    style:flex-grow={wins}
                    style:background={styleColors[styles[index] ?? 0]}
                  ></i>
                {/if}
              {/each}
            </span>
          </div>
        {/each}
      </div>
    </ChartFrame>
  </div>

  <div class="panels">
    <ChartFrame
      plain
      surface
      id="session-uma-breakdown"
      title="Uma breakdown"
      description={formatRate(baseline.uma) + ' win rate is neutral.'}
    >
      {#snippet actions()}
        <SegmentedControl
          compact
          label="Sort Uma breakdown"
          options={[
            { value: 'population', label: 'Popularity' },
            { value: 'winrate', label: 'Win %' }
          ]}
          bind:value={umaSort}
        />
        {#if sortedUmas.length > LISTED_UMAS}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => (fullDialog = 'umas')}
          >
            View all ({sortedUmas.length})
          </Button>
        {/if}
      {/snippet}
      {@render umaList(sortedUmas.slice(0, LISTED_UMAS))}
    </ChartFrame>

    <ChartFrame
      plain
      surface
      id="session-opponents"
      title="Best-placed opponents"
      description="Highest-finishing rival in each race with your team."
    >
      {#snippet actions()}
        {#if sortedOpponents.length > 1}
          <SegmentedControl
            compact
            label="Sort best-placed opponents"
            options={[
              { value: 'frequency', label: 'Frequency' },
              { value: 'winrate', label: 'Win %' }
            ]}
            bind:value={opponentSort}
          />
        {/if}
        {#if sortedOpponents.length > LISTED_UMAS}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => (fullDialog = 'opponents')}
          >
            View all ({sortedOpponents.length})
          </Button>
        {/if}
      {/snippet}
      {#if sortedOpponents.length > 0}
        {@render opponentList(sortedOpponents.slice(0, LISTED_UMAS))}
        <p class="footnote">Counted over {opponents.races} races with your team.</p>
      {:else}
        <p class="empty">No opposing runners were separated from your team in these captures.</p>
      {/if}
    </ChartFrame>
  </div>
</div>

<Dialog
  open={fullDialog !== undefined}
  title={fullDialog === 'umas' ? 'All Umas in session' : 'All best-placed opponents'}
  maxWidth="640px"
  onclose={() => (fullDialog = undefined)}
>
  <div class="full-list">
    {#if fullDialog === 'umas'}
      {@render umaList(sortedUmas)}
    {:else if fullDialog === 'opponents'}
      {@render opponentList(sortedOpponents)}
    {/if}
  </div>
</Dialog>

<style>
  @import './session-field.css';
</style>
