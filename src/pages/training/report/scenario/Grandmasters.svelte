<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { characterIcon, statIcon } from '@/lib/game-assets/art-links';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import RollPercentile from '../RollPercentile.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Icon from '@/components/Icon.svelte';
  import { signed, statNames } from '../../logs/compare';
  import type { CareerStep } from '../turns';
  import { chanceLabel } from '../rolls';
  import { goddess, type Color } from './snapshot';
  import { grandmasters } from './grandmasters';
  import Shards from './Shards.svelte';

  interface Props {
    steps: CareerStep[];
    inspect: (turn: number) => void;
    compact?: boolean;
  }
  let { steps, inspect, compact = false }: Props = $props();
  let mode = $state('color');
  let historyFilter = $state('all');
  let expanded = $state<string>();
  const report = $derived(grandmasters(steps));
  const rows = $derived(mode === 'color' ? report.offers.slice(0, 3) : report.offers.slice(3));
  const guaranteed = $derived(report.history.filter((event) => event.roll?.options.length === 1));
  const coinFlips = $derived(report.history.filter((event) => event.opponent));
  const history = $derived.by(() => {
    if (historyFilter === 'guaranteed') return guaranteed;
    if (historyFilter === 'ties') return coinFlips;

    return report.history;
  });
  const metrics = ['Stats', 'SP'] as const;
  const portrait = { red: 9040, blue: 9041, yellow: 9042 };
  const effects = {
    red: 'Restores 50 energy, sets mood to Great, upgrades facilities and adds 35% race bonus.',
    blue: 'Every support at the chosen facility gives a hint. Also boosts after-training events.',
    yellow:
      'All supports at the chosen facility trigger friendship, even below 80 bond or off specialty.'
  };

  function activation(step: CareerStep, color: Color) {
    const partners = step.chosen?.partners.filter((p) => p.cardId != null) ?? [];
    if (color === 'yellow' && partners.length)
      return (
        step.action +
        ' / ' +
        partners.length +
        (partners.length === 1 ? ' friendship' : ' friendships')
      );
    if (color === 'blue' && partners.length)
      return step.action + ' / ' + partners.length + (partners.length === 1 ? ' hint' : ' hints');
    if (color === 'red' && step.row.action === 'race') return 'Race / +35% bonus';

    return step.action;
  }
</script>

{#snippet goddessPortrait(color: Color)}
  <Artwork
    unframed
    src={characterIcon(portrait[color])}
    kind="character"
    alt=""
    size="sm"
  />
{/snippet}

{#snippet turnLink(turn: number)}
  <strong class="turn-link">
    T{turn}<Icon
      name="chevron"
      size={14}
    />
  </strong>
{/snippet}

<div class="mechanics">
  <Card padding="sm">
    <header>
      <h3>Grandmasters</h3>
      <InspectPopover label="Wisdom rolls and ties">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p>
          Shards 1 and 5 pick the contenders. If their colors differ, the more frequent of those two
          wins. Equal counts trigger a 50/50 roll.
        </p>
        <p>
          Expected uses count guaranteed results plus half the ties. Tie luck compares wins on those
          rolls with a fair coin. P50 is typical. Select a goddess for her effects and turns.
        </p>
      </InspectPopover>
      <span>{report.history.length} Wisdoms / {report.additions} shards</span>
    </header>
    {#if !report.turns.length}
      <p>This log has no Insight Tree snapshots. Shards and Wisdom rolls are unavailable.</p>
    {:else}
      <div
        class="results"
        class:hideSequence={!report.history.length || report.history.length > 12}
      >
        <div class="wisdom-line heading table-heading">
          <span>Goddess</span>
          <span class="sequence">
            {#each report.history as event}
              <span>T{event.step.row.turn}</span>
            {/each}
          </span>
          <span>Used</span>
          <span>Expected</span>
          <span>Guaranteed</span>
          <span>50/50 wins</span>
          <span>Tie luck</span>
        </div>
        {#each report.summary as s}
          <details>
            <summary class="wisdom-line">
              <span class="title">
                <Icon
                  name="chevron"
                  size={14}
                />
                {@render goddessPortrait(s.color)}
                <span>
                  <strong data-color={s.color}>{goddess[s.color]}</strong>
                  {#if s.level != null}
                    <small>Lv {s.level} / +{[0, 5, 8, 11, 13, 15][s.level]}% training</small>
                  {/if}
                </span>
              </span>
              <span
                class="sequence"
                data-color={s.color}
              >
                {#each report.history as event}
                  {@const active = event.outcome === s.color}
                  {@const lost = event.opponent === s.color}
                  <span
                    class:active
                    class:lost
                  >
                    {#if active || lost}
                      <span class="sr-only">T{event.step.row.turn}</span>
                      {#if lost}Lost{:else if event.opponent}Won{:else if event.roll}Used{:else}Used*{/if}
                    {:else}-{/if}
                  </span>
                {/each}
              </span>
              <strong data-label="Used">{s.uses}</strong>
              <span data-label="Expected">
                {s.ties || s.caused ? (s.caused + s.roll.expected).toFixed(1) : '-'}
              </span>
              <span data-label="Guaranteed">{s.caused}</span>
              <span data-label="50/50 wins">{s.ties ? s.wins + ' / ' + s.ties : '-'}</span>
              <span class="percentile">
                <small>Tie luck</small>
                <RollPercentile
                  compact
                  value={s.ties ? s.roll.percentile : null}
                />
              </span>
            </summary>
            <div class="detail">
              <strong>{effects[s.color]}</strong>
              <p>{s.caused} guaranteed / {s.wins} won on a tie</p>
              {#if s.ties}
                <p>
                  {s.wins} of {s.ties} coin flips went to {goddess[s.color]}. The chance of {s.wins} or
                  {s.roll.high ? 'more' : 'fewer'} wins was
                  <strong>{chanceLabel(s.roll.tail)}</strong>
                  .
                </p>
              {:else}<p>No confirmed coin flips for {goddess[s.color]}.</p>{/if}
              <div class="links">
                {#each report.history.filter((e) => e.outcome === s.color || e.opponent === s.color) as e}
                  <button onclick={() => inspect(e.step.row.turn)}>
                    T{e.step.row.turn} /
                    {#if !e.opponent}Used{:else if e.outcome === s.color}Won tie{:else}Lost tie{/if}
                  </button>
                {/each}
              </div>
            </div>
          </details>
        {/each}
      </div>

      {#if report.unresolved}<p>
          * {report.unresolved} without a matching full tree. Included in uses only.
        </p>{/if}
    {/if}
  </Card>
  {#if report.turns.length}
    {#if !compact && report.history.length}
      <Card padding="sm">
        <header class="history-tools">
          <h4>Wisdom history</h4>
          <InspectPopover label="Reading Wisdom history">
            {#snippet trigger()}<InfoIcon />{/snippet}
            <p>
              The underlined shards in slots 1 and 5 pick the contenders. A match guarantees that
              color. Otherwise the more common contender wins, with a 50/50 draw if tied.
            </p>
            <p>
              Stats and SP show the net change to the next recorded turn. Level increases reveal
              some activations when the exact turn is unknown. Select a row to inspect that turn.
            </p>
          </InspectPopover>
          {#if guaranteed.length || coinFlips.length}
            <SegmentedControl
              compact
              label="Filter Wisdom history"
              options={[
                { value: 'all', label: 'All ' + report.history.length },
                {
                  value: 'guaranteed',
                  label: 'Guaranteed ' + guaranteed.length,
                  disabled: guaranteed.length === 0
                },
                {
                  value: 'ties',
                  label: '50/50 ' + coinFlips.length,
                  disabled: coinFlips.length === 0
                }
              ]}
              bind:value={historyFilter}
            />
          {/if}
        </header>
        <div class="results">
          <div class="history heading table-heading">
            <span>Turn</span>
            <span>Wisdom</span>
            <span>Shards</span>
            <span>Chance</span>
            <span>Action</span>
            <span>Stats</span>
            <span>SP</span>
          </div>
          {#each history as event}
            {@const step = event.step}
            <button
              type="button"
              class="history"
              onclick={() => inspect(step.row.turn)}
            >
              <span class="date">
                {@render turnLink(step.row.turn)}
                <small>{step.row.calendarLabel}</small>
              </span>
              <span class="winner">
                {#if event.outcome}
                  {@render goddessPortrait(event.outcome)}
                  <span>
                    <strong data-color={event.outcome}>{goddess[event.outcome]}</strong>
                    {#if !event.confirmed}
                      <small>From level up</small>
                    {:else if event.ready != null && event.ready < step.row.turn}
                      <small>Ready T{event.ready}</small>
                    {/if}
                  </span>
                {:else}-{/if}
              </span>
              <Shards
                slots={event.board}
                showContenders
              />
              <span class="reason">
                {#if event.opponent}
                  <b>50/50</b>
                  <small>vs {goddess[event.opponent]}</small>
                {:else if event.roll}
                  <b>100%</b>
                  <small>
                    {event.roll.reason === 'Same color'
                      ? 'Slots 1 and 5 match'
                      : event.roll.reason + ' shards'}
                  </small>
                {:else}<small>Unknown</small>{/if}
              </span>
              <span class="decision">
                {event.outcome && event.confirmed ? activation(step, event.outcome) : step.action}
                {step.row.inferred ? ' (est.)' : ''}
              </span>
              {#each metrics as metric}
                {@const value = step.gain(metric)}
                <span
                  class="number"
                  class:increase={value != null && value > 0}
                  class:quiet={value === 0 || value === null}
                >
                  {signed(value)}
                  <small>{metric}</small>
                </span>
              {/each}
            </button>
          {/each}
        </div>
      </Card>
    {/if}

    <Card padding="sm">
      <header>
        <h4>Training shard luck</h4>
        <InspectPopover label="How shard estimates work">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            {rows[0]?.total ?? 0} eligible offers. Doubles count once. Estimated picks are listed separately.
            Gained counts new shards from all sources on consecutive turns.
          </p>
          <p>
            Expected counts use <a
              href="https://github.com/mee1080/umasim/blob/main/data/grand_masters_memo.md#L322-L356"
              target="_blank"
              rel="noreferrer"
            >
              umasim samples
            </a>
            from 324 offers per facility. The model treats offers as independent. Actual game rates may
            differ. Full trees, active Wisdoms and unknown offers are excluded. Percentiles compare results
            with the same opportunities and count half of tied results.
          </p>
        </InspectPopover>
        {#if rows[0]?.total}<span class="offer-count">{rows[0].total} offers</span>{/if}
        <SegmentedControl
          compact
          label="Group shards by"
          options={[
            { value: 'color', label: 'Goddess' },
            { value: 'stat', label: 'Stat' }
          ]}
          bind:value={mode}
          onchange={() => (expanded = undefined)}
        />
      </header>
      {#if rows.some((r) => r.total)}
        <div class="results">
          <div class="row odds heading table-heading">
            <span>{mode === 'color' ? 'Goddess' : 'Stat'}</span>
            <span>Seen</span>
            <span>Expected</span>
            <span>×2</span>
            <span>Picked</span>
            <span>Gained</span>
            <span class="percentile">Offer luck</span>
          </div>
          {#each rows as row, i}
            {@const color = mode === 'color' ? report.summary[i]?.color : undefined}
            {@const stat = statNames[i]}
            <button
              class="row odds"
              aria-expanded={expanded === row.name}
              onclick={() => (expanded = expanded === row.name ? undefined : row.name)}
            >
              <span
                class="title"
                data-color={color}
              >
                <Icon
                  name="chevron"
                  size={14}
                />
                {#if color}
                  {@render goddessPortrait(color)}
                {:else if stat}
                  <img
                    src={statIcon(stat)}
                    width="18"
                    height="18"
                    alt=""
                  />
                {/if}
                {row.name}
              </span>
              <strong data-label="Seen">{row.hits.length}</strong>
              <span data-label="Expected">{row.expected.toFixed(1)}</span>
              <span data-label="×2">{row.doubles}</span>
              <span data-label="Picked">
                {row.picked}{#if row.inferred}<small>+{row.inferred} est.</small>{/if}
              </span>
              <strong data-label="Gained">{row.collected}</strong>
              <span class="percentile">
                <small>Offer luck</small>
                <RollPercentile
                  compact
                  value={row.percentile}
                />
              </span>
            </button>
            {#if expanded === row.name}
              <div class="detail">
                <strong>
                  {chanceLabel(row.tail)} estimated chance of {row.hits.length} or {row.high
                    ? 'more'
                    : 'fewer'} offers.
                </strong>
                <p>
                  Compared with the same mix of training facilities. Selected offers are marked with
                  a check.
                </p>
                <div class="links">
                  {#each row.hits as hit}
                    <button onclick={() => inspect(hit.turn)}>
                      T{hit.turn}
                      {statNames[hit.facility]}{hit.doubled
                        ? ' ×2'
                        : ''}{#if hit.chosen && hit.inferred}
                        est.{:else if hit.chosen}<Icon
                          name="check"
                          size={12}
                        />{/if}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
          {/each}
        </div>

        {#if report.wit.rolls.length}
          <div class="method">
            <Disclosure
              size="sm"
              title={'Wit friendship doubles (' +
                report.wit.wins +
                ' of ' +
                report.wit.rolls.length +
                ')'}
            >
              <p>{report.wit.wins} doubles recorded, {report.wit.expected.toFixed(1)} expected.</p>
              <p>
                Wit can roll one or two shards. The sample had 32 doubles in 68 offers. Only turns
                with room for two shards and a recorded quantity count.
              </p>
              <div class="links">
                {#each report.wit.rolls as roll}
                  <button onclick={() => inspect(roll.turn)}>
                    T{roll.turn}
                    {roll.doubled ? '×2' : '×1'}
                  </button>
                {/each}
              </div>
            </Disclosure>
          </div>
        {/if}
      {:else}<p>No eligible training shard offers recorded.</p>{/if}
    </Card>
    {#if !compact}
      {#if report.groupTraining.length || report.passion.length}
        <Card padding="sm">
          <header>
            <h4>Progenitors and Guides</h4>
            <span>{report.passion.length} turns with Pure Passion</span>
          </header>
          <p>
            {report.passionTraining.length} of {report.groupTraining.length} trainings with the group
            took place during Pure Passion.
          </p>
          <div class="links">
            {#each report.groupTraining as turn}
              <button onclick={() => inspect(turn.step.row.turn)}>
                T{turn.step.row.turn} / {turn.step.action}{turn.step.row.conditions.includes(102)
                  ? ' / Passion'
                  : ''}
              </button>
            {/each}
          </div>
        </Card>
      {/if}
      <Disclosure
        size="sm"
        title={'Shard history (' + report.turns.length + ' turns)'}
      >
        <div class="results">
          {#each report.turns as turn}
            <button
              class="turn"
              onclick={() => inspect(turn.step.row.turn)}
            >
              {@render turnLink(turn.step.row.turn)}
              <Shards slots={turn.tree.slots} />
              <span>{turn.step.action}{turn.step.row.inferred ? ' (est.)' : ''}</span>
              {#if turn.tree.active}<strong data-color={turn.tree.active}>
                  {goddess[turn.tree.active]}
                </strong>
              {:else if turn.additions.length}<span class="gain">
                  +{turn.additions.length}<Shards slots={turn.additions} />
                </span>
              {:else}<span>{turn.filled === 8 ? 'Ready' : '-'}</span>{/if}
            </button>
          {/each}
        </div>
      </Disclosure>
    {/if}
  {/if}
</div>

<style>
  @import './grandmasters.css';
  @import '@/components/data/table-heading.css';
</style>
