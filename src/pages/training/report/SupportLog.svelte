<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { supportCardHalf, supportCardFull, statIcon } from '@/lib/game-assets/art-links';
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
  const placement = $derived(
    supportPlacements(
      steps,
      cards.map((c) => c.cardId)
    )
  );
  let year = $state('');
  const phase = $derived(placement.phases.find((p) => p === year) ?? placement.phases[0]);
  const entries = $derived(placement.turns.filter((s) => s.row.phase === phase));
  const recorded = $derived(placement.cards.some((c) => c.offered));
  const biggest = $derived(Math.max(1, ...placement.cards.map((c) => c.net ?? 0)));
</script>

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
        <span>Chosen / offered</span>
      {/if}
    </div>
    <div class="lineup">
      {#each placement.cards as card, i}
        {@const data = cards[i]}
        <div class="support">
          <img
            class="portrait"
            src={supportCardFull(card.id)}
            alt=""
          />
          <strong
            class="name"
            title={cardName(card.id)}
          >
            {cardName(card.id)}
          </strong>
          <div class="limit">
            <span>
              {#if data}{data.limitBreak === 4 ? 'MLB' : data.limitBreak + ' LB'}{:else}-{/if}
            </span>
            {#if recorded}<b title="Net stats on chosen turns">
                {signed(card.net)}
                <span>stats</span>
              </b>{/if}
          </div>
          {#if recorded}
            <div class="meter">
              <i style:width={(100 * Math.max(0, card.net ?? 0)) / biggest + '%'}></i>
            </div>
            <dl>
              <div>
                <dt>Training</dt>
                <dd>{card.taken}/{card.offered}</dd>
              </div>
              <div class:shine={card.takenFriendship > 0}>
                <dt>Friendship</dt>
                <dd>{card.takenFriendship}/{card.friendship}</dd>
              </div>
              <div>
                <dt>Hints</dt>
                <dd>
                  {#if card.hints != null}{card.takenHints}/{card.hints}{:else}-{/if}
                </dd>
              </div>
              <div>
                <dt>80 bond</dt>
                <dd>
                  {#if data?.turnToOrange != null}{@const turn = data.turnToOrange}
                    <button
                      class="bond"
                      onclick={() => inspect(turn)}
                      aria-label={cardName(card.id) + ' reached 80 bond on turn ' + turn}
                    >
                      T{turn}
                    </button>{:else}-{/if}
                </dd>
              </div>
              <div>
                <dt>Bond T24</dt>
                <dd>{data?.bondAtTurn24 ?? '-'}</dd>
              </div>
              <div class="net">
                <dt>Net SP</dt>
                <dd>{signed(card.netSp)}</dd>
              </div>
              <div>
                <dt>Peak stats</dt>
                <dd>
                  {#if card.best}
                    {@const best = card.best}
                    <button
                      class="bond"
                      title={'Inspect turn ' + best.turn}
                      aria-label={cardName(card.id) +
                        ' peak stats ' +
                        signed(best.stats) +
                        ' on turn ' +
                        best.turn}
                      onclick={() => inspect(best.turn)}
                    >
                      {signed(best.stats)}
                    </button>
                  {:else}-{/if}
                </dd>
              </div>
            </dl>
          {/if}
        </div>
      {/each}
    </div>
    {#if !recorded}<p>No support placements were recorded.</p>{/if}
  </Card>
  {#if recorded}
    <Card padding="sm">
      <div class="head">
        <h3>Support placements</h3>
        <SegmentedControl
          compact
          label="Placement year"
          options={placement.phases.map((value) => ({ value, label: value }))}
          value={phase}
          onchange={(v) => (year = v)}
        />
      </div>
      <div class="legend">
        <span>Friendship</span>
        <span>Chosen</span>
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
