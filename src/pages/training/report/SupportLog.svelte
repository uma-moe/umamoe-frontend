<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { supportCardHalf, statIcon } from '@/lib/game-assets/art-links';
  import { statNames, signed } from '../logs/compare';
  import { supportPlacements } from './placements';
  import type { CareerStep } from './turns';
  import type { AnalyzedCardSummary } from '../training-analysis';

  let {
    steps,
    cards,
    cardName,
    inspect
  }: {
    steps: CareerStep[];
    cards: AnalyzedCardSummary[];
    cardName: (id: number) => string;
    inspect: (turn: number) => void;
  } = $props();

  let year = $state('');
  let metrics = $state('offers');

  const placement = $derived(
    supportPlacements(
      steps,
      cards.map((c) => c.cardId)
    )
  );
  const phase = $derived(placement.phases.find((p) => p === year) ?? placement.phases[0]);
  const entries = $derived(placement.turns.filter((s) => s.row.phase === phase));
  const recorded = $derived(placement.cards.some((c) => c.offered));
  const biggest = $derived(Math.max(1, ...placement.cards.map((c) => c.net ?? 0)));
</script>

{#snippet identity(id: number, limitBreak: number | null)}
  {@const name = cardName(id)}
  <div
    class="support"
    title={name}
  >
    <Artwork
      kind="card"
      src={supportCardHalf(id)}
      size="sm"
      alt=""
      unframed
    />
    <strong>{name}</strong>
    <LimitBreak value={limitBreak} />
  </div>
{/snippet}

{#snippet offers(chosen: number, offered: number | null)}
  {#if offered === null}
    -
  {:else}
    <span title={chosen + ' chosen / ' + offered + ' offered'}>
      <strong>{chosen}</strong>
      <span class="sr-only">chosen</span>
      / {offered}
      <span class="sr-only">offered</span>
    </span>
  {/if}
{/snippet}

<section aria-label="Support placements">
  <Card padding="sm">
    <div class="head">
      <h3>Deck performance</h3>
      {#if recorded}
        <InspectPopover label="How support contributions are counted">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Training, friendship and hints show how often you chose a facility with that offer.
            Choosing a hint does not guarantee a skill.
          </p>
          <p>
            Stats and SP are net changes on recorded turns with that support, including events and
            SP spent. Each support on a shared turn counts that turn. Select the peak to inspect its
            largest stat gain.
          </p>
        </InspectPopover>
        <span
          class="offer-key"
          class:hide-on-narrow={metrics === 'gains'}
        >
          <strong>Chosen</strong>
          / offered
        </span>
        <div class="metrics">
          <SegmentedControl
            compact
            label="Deck metrics"
            options={[
              { value: 'offers', label: 'Offers' },
              { value: 'gains', label: 'Gains & bond' }
            ]}
            value={metrics}
            onchange={(value) => (metrics = value)}
          />
        </div>
      {/if}
    </div>
    {#if recorded}
      <table
        class="comparison"
        class:gains={metrics === 'gains'}
        aria-label="Deck performance"
      >
        <thead class="table-heading">
          <tr>
            <th scope="col">Support</th>
            <th
              scope="col"
              class="offer"
            >
              Training
            </th>
            <th
              scope="col"
              class="offer"
            >
              Friendship
            </th>
            <th
              scope="col"
              class="offer"
            >
              Hints
            </th>
            <th
              scope="col"
              class="gain"
            >
              Net stats
            </th>
            <th
              scope="col"
              class="gain"
            >
              Net SP
            </th>
            <th
              scope="col"
              class="offer peak"
              aria-label="Peak stats"
            >
              <span class="long">Peak stats</span>
              <span class="short">Peak</span>
            </th>
            <th
              scope="col"
              class="gain"
            >
              80 bond
            </th>
            <th
              scope="col"
              class="gain"
            >
              T24 bond
            </th>
          </tr>
        </thead>
        <tbody>
          {#each placement.cards as card, i}
            {@const data = cards[i]}
            <tr>
              <th scope="row">
                {@render identity(card.id, data?.limitBreak ?? null)}
              </th>
              <td class="offer">{@render offers(card.taken, card.offered)}</td>
              <td
                class="offer"
                class:shine={card.takenFriendship > 0}
              >
                {@render offers(card.takenFriendship, card.friendship)}
              </td>
              <td class="offer">{@render offers(card.takenHints, card.hints)}</td>
              <td class="gain">
                <div class="net-stats">
                  <span
                    class="meter"
                    aria-hidden="true"
                  >
                    <i style:width={(100 * Math.max(0, card.net ?? 0)) / biggest + '%'}></i>
                  </span>
                  <strong>{signed(card.net)}</strong>
                </div>
              </td>
              <td class="gain">{signed(card.netSp)}</td>
              <td class="offer peak">
                {#if card.best}
                  {@const best = card.best}
                  <button
                    type="button"
                    class="turn"
                    title={'Inspect turn ' + best.turn}
                    aria-label={cardName(card.id) +
                      ' peak stats ' +
                      signed(best.stats) +
                      ' on turn ' +
                      best.turn}
                    onclick={() => inspect(best.turn)}
                  >
                    {signed(best.stats)}
                    <span class="peak-turn">T{best.turn}</span>
                  </button>
                {:else}
                  -
                {/if}
              </td>
              <td class="gain">
                {#if data?.turnToOrange != null}
                  {@const turn = data.turnToOrange}
                  <button
                    type="button"
                    class="turn"
                    title={'Inspect turn ' + turn}
                    onclick={() => inspect(turn)}
                    aria-label={cardName(card.id) + ' reached 80 bond on turn ' + turn}
                  >
                    T{turn}
                  </button>
                {:else}
                  -
                {/if}
              </td>
              <td class="gain">{data?.bondAtTurn24 ?? '-'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <div class="lineup">
        {#each cards as card}
          {@render identity(card.cardId, card.limitBreak)}
        {/each}
      </div>
      <p>No support placements were recorded.</p>
    {/if}
  </Card>
  {#if recorded}
    <Card padding="sm">
      <div class="head">
        <h3>Support placements</h3>
        <div class="legend">
          <span>Friendship</span>
          <span>Chosen</span>
        </div>
        <SegmentedControl
          compact
          label="Placement year"
          options={placement.phases.map((value) => ({ value, label: value }))}
          value={phase}
          onchange={(v) => (year = v)}
        />
      </div>
      <div class="scroll">
        <table class="tracks">
          <thead class="table-heading">
            <tr>
              <th>{phase}</th>
              {#each entries as step}<th>
                  <button onclick={() => inspect(step.row.turn)}>T{step.row.turn}</button>
                </th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each placement.cards as card}
              <tr>
                <th>
                  <img
                    src={supportCardHalf(card.id)}
                    alt={cardName(card.id)}
                    width="30"
                    height="30"
                  />
                  <span>{cardName(card.id)}</span>
                </th>
                {#each card.positions.filter((p) => p.step.row.phase === phase) as entry}
                  {@const stat = statNames[entry.offer?.facility ?? -1]}
                  <td
                    class:friend={entry.partner?.isRainbow}
                    class:taken={entry.offer?.isChosen}
                  >
                    {#if stat}
                      <button
                        title={cardName(card.id) +
                          ' / T' +
                          entry.step.row.turn +
                          ' / ' +
                          stat +
                          ' / Bond ' +
                          entry.partner?.bond +
                          (entry.offer?.isChosen ? ' / Chosen' : '') +
                          (entry.partner?.hasHint ? ' / Hint' : '')}
                        aria-label={cardName(card.id) + ' T' + entry.step.row.turn + ' ' + stat}
                        onclick={() => inspect(entry.step.row.turn)}
                      >
                        <img
                          src={statIcon(stat)}
                          alt=""
                          width="18"
                          height="18"
                        />
                      </button>
                    {:else}-{/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </Card>
    {#if placement.pairs.length}
      <div class="pairs">
        <Disclosure
          size="sm"
          title={'Shared placements (' + placement.pairs.length + ' pairs)'}
        >
          <p>
            Baseline estimates joint placements if each card kept its observed facility counts but
            the turns were shuffled within each year. This measures timing against this run’s own
            pattern. It does not estimate game drop rates.
          </p>
          {#each placement.pairs as pair}
            <Disclosure
              size="sm"
              title={cardName(pair.a) + ' / ' + cardName(pair.b)}
            >
              {#snippet heading()}<div class="support-pair">
                  <span>
                    <img
                      src={supportCardHalf(pair.a)}
                      alt=""
                      width="30"
                      height="30"
                    />
                    <img
                      src={supportCardHalf(pair.b)}
                      alt=""
                      width="30"
                      height="30"
                    />
                    {cardName(pair.a)} / {cardName(pair.b)}
                  </span>
                  <b>{pair.together.length} together</b>
                  <span>{pair.expected.toFixed(1)} baseline</span>
                  <span>{pair.used} taken</span>
                </div>{/snippet}
              {#each pair.together as p}
                <button
                  class="link"
                  onclick={() => inspect(p.step.row.turn)}
                >
                  T{p.step.row.turn}
                  {statNames[p.offer?.facility ?? -1]}
                  {p.offer?.isChosen ? ' / Chosen' : ''}
                </button>
              {:else}<p>No joint placements on recorded turns.</p>{/each}
            </Disclosure>
          {/each}
        </Disclosure>
      </div>{/if}
  {/if}
</section>

<style>
  @import './support-log.css';
  @import '@/components/data/table-heading.css';
</style>
