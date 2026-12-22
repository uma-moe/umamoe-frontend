<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { characterIcon } from '@/lib/game-assets/art-links';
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
  let expanded = $state<string>();
  const report = $derived(grandmasters(steps));
  const rows = $derived(mode === 'color' ? report.offers.slice(0, 3) : report.offers.slice(3));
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
      return step.action + ' / ' + partners.length + ' friendship';
    if (color === 'blue' && partners.length)
      return step.action + ' / ' + partners.length + ' hints';
    if (color === 'red' && step.row.action === 'race') return 'Race / +35% bonus';

    return step.action;
  }
</script>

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
          Expected uses count guaranteed results plus half the ties. Won and lost mark 50/50 rolls.
          Select a goddess for her effects and turns.
        </p>
      </InspectPopover>
      <span>{report.additions} shards gained / {report.history.length} Wisdoms</span>
    </header>
    {#if !report.turns.length}
      <p>This log has no Insight Tree snapshots. Shards and Wisdom rolls are unavailable.</p>
    {:else}
      <div class="results">
        <div class="wisdom-line heading table-heading">
          <span>Goddess</span>
          <span>Uses and 50/50 rolls</span>
          <span>Used</span>
          <span>Expected</span>
          <span>Ties won</span>
          <span>Tie luck</span>
        </div>
        {#each report.summary as s}
          <details>
            <summary class="wisdom-line">
              <span
                class="title"
                data-color={s.color}
              >
                <Icon
                  name="chevron"
                  size={13}
                /><Artwork
                  unframed
                  src={characterIcon(portrait[s.color])}
                  kind="character"
                  alt=""
                  size="sm"
                />{goddess[s.color]}
                {#if s.level != null}<small>Lv{s.level}</small>{/if}
              </span>
              <span
                class="sequence"
                data-color={s.color}
              >
                {#each report.history as event}
                  {@const active = event.outcome === s.color}
                  {@const lost = event.opponent === s.color}
                  {#if active || lost}
                    <span
                      class:active
                      class:lost
                      title={event.outcome
                        ? goddess[event.outcome] + ' / ' + (event.roll?.reason ?? 'Unknown roll')
                        : undefined}
                    >
                      T{event.step.row.turn}{#if event.opponent}{lost ? ' lost' : ' won'}{/if}
                    </span>
                  {/if}
                {/each}
              </span>
              <strong data-label="Used">{s.uses}</strong>
              <span data-label="Expected">
                {s.ties || s.caused ? (s.caused + s.roll.expected).toFixed(1) : '-'}
              </span>
              <span data-label="Ties won">{s.ties ? s.wins + ' / ' + s.ties : '-'}</span>
              <span data-label="Luck">
                <RollPercentile value={s.ties ? s.roll.percentile : null} />
              </span>
            </summary>
            <div class="detail">
              <strong>{effects[s.color]}</strong>
              <p>{s.caused} guaranteed / {s.wins} won on a tie</p>
              {#if s.level != null}<p>
                  Insight Lv{s.level} / +{[0, 5, 8, 11, 13, 15][s.level]}% training bonus
                </p>{/if}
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
                    T{e.step.row.turn} / {e.outcome === s.color ? 'Used' : 'Lost tie'}
                  </button>
                {/each}
              </div>
            </div>
          </details>
        {/each}
      </div>

      {#if report.unresolved}<p>
          {report.unresolved} activations lack a matching full tree and only count toward uses.
        </p>{/if}
    {/if}
  </Card>
  {#if report.turns.length}
    {#if !compact && report.history.length}
      <Card padding="sm">
        <header>
          <h4>Wisdom history</h4>
          <span>{report.history.length} uses / Net change to next turn</span>
        </header>
        <div class="results">
          <div class="history heading table-heading">
            <span>Turn</span>
            <span>Shards</span>
            <span>Decided by</span>
            <span>Wisdom</span>
            <span>Action</span>
            <span>Stats</span>
            <span>SP</span>
          </div>
          {#each report.history as event}
            {@const step = event.step}
            <button
              class="history"
              onclick={() => inspect(step.row.turn)}
            >
              <strong>T{step.row.turn}</strong>
              <Shards slots={event.board} />
              <span class="reason">
                {event.roll?.reason ?? '-'}
                {#if event.opponent}<small>vs {goddess[event.opponent]}</small>{/if}
              </span>
              <strong data-color={event.outcome}>
                {event.outcome ? goddess[event.outcome] : '-'}{#if !event.confirmed}
                  (level up){/if}
              </strong>
              <span class="decision">
                {event.outcome && event.confirmed ? activation(step, event.outcome) : step.action}
                {step.row.inferred ? ' (est.)' : ''}
                {#if event.ready != null && event.ready < step.row.turn}<small>
                    Ready T{event.ready}
                  </small>{/if}
              </span>
              <span class="number">
                {signed(step.gain('Stats'))}
                <small>Stats</small>
              </span>
              <span class="number">
                {signed(step.gain('SP'))}
                <small>SP</small>
              </span>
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
            Doubles count once. Estimated picks are listed separately. Gained counts new shards from
            all sources on consecutive turns.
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
            <span>{rows[0]?.total} offers</span>
            <span>Seen</span>
            <span>Expected</span>
            <span>×2</span>
            <span>Picked</span>
            <span>Gained</span>
            <span class="percentile">Offer luck</span>
          </div>
          {#each rows as row, i}
            <button
              class="row odds"
              aria-expanded={expanded === row.name}
              onclick={() => (expanded = expanded === row.name ? undefined : row.name)}
            >
              <span
                class="title"
                data-color={mode === 'color' ? report.summary[i]?.color : undefined}
              >
                <Icon
                  name="chevron"
                  size={13}
                />{row.name}
              </span>
              <strong data-label="Seen">{row.hits.length}</strong>
              <span data-label="Expected">{row.expected.toFixed(1)}</span>
              <span data-label="×2">{row.doubles}</span>
              <span data-label="Picked">
                {row.picked}{#if row.inferred}<small>+{row.inferred} est.</small>{/if}
              </span>
              <strong data-label="Gained">{row.collected}</strong>
              <span class="percentile"><RollPercentile value={row.percentile} /></span>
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
              <strong>T{turn.step.row.turn}</strong>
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
