<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { hintLabel } from '../training-analysis';
  import MoodBadge from '@/components/game/MoodBadge.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { TurnPace } from './pace';
  import type { FriendshipBoard } from './placement-luck';
  import { chanceLabel } from './rolls';
  import { metrics, signed, valueAt, statNames, type Metric } from '../logs/compare';
  import type { CareerStep } from './turns';
  let {
    step,
    split,
    conditionName,
    skillName,
    cardName,
    pace,
    board,
    deck
  }: {
    step: CareerStep;
    split: boolean;
    pace?: TurnPace | null;
    board?: FriendshipBoard | null;
    conditionName: (id: number) => string;
    skillName: (id: number) => string;
    cardName: (id: number) => string;
    deck: { card_id: number }[];
  } = $props();
  const statMetrics: readonly Metric[] = ['Stats', ...statNames];
  const resourceMetrics: readonly Metric[] = ['SP', 'Energy'];
  const row = $derived(step.row);
  const next = $derived(step.next);
  const bonds = $derived(
    deck
      .map((card, i) => {
        const before = row.bonds.get(i + 1) ?? row.bonds.get(card.card_id);
        const after = next?.bonds.get(i + 1) ?? next?.bonds.get(card.card_id);
        return {
          id: card.card_id,
          before,
          after,
          change: after != null && before != null ? after - before : null
        };
      })
      .filter((b) => b.before != null || b.after != null)
  );
  const offer = $derived(step.chosen?.gains.reduce((sum, n) => sum + n, 0));
  const net = $derived(step.gain('Stats'));
</script>

{#snippet mood(value: number | undefined)}
  {#if value != null && Number.isInteger(value) && value >= 1 && value <= 5}
    <MoodBadge
      mood={value}
      compact
    />
  {:else}-{/if}
{/snippet}

{#snippet delta(value: number | null)}
  <b
    class:up={value !== null && value > 0}
    class:down={value !== null && value < 0}
  >
    {signed(value)}
  </b>
{/snippet}
{#snippet changes(group: readonly Metric[])}
  <table>
    <thead class="table-heading">
      <tr>
        <th>Resource</th>
        <th>Start</th>
        {#if pace}<th title="Scenario median before the action">Median</th>{/if}
        <th>Next</th>
        <th>Change</th>
      </tr>
    </thead>
    <tbody>
      {#each group as metric}
        <tr>
          <th>
            {#if metric !== 'SP' && metric !== 'Stats' && metric !== 'Energy'}<img
                src={statIcon(metric)}
                width="16"
                height="16"
                alt=""
              />{/if}{metric}
          </th>
          <td>{valueAt(row, metric) ?? '-'}</td>
          {#if pace}
            <td class="median">
              {#if metric === 'Stats'}{Math.round(pace.point.median)}
              {:else if metric === 'SP'}{Math.round(pace.point.medianSp)}
              {:else if metric === 'Energy'}-
              {:else}{Math.round(pace.point.medianStats[statNames.indexOf(metric)] ?? 0)}
              {/if}
            </td>
          {/if}
          <td>{valueAt(next, metric) ?? '-'}</td>
          <td>{@render delta(step.gain(metric))}</td>
        </tr>
      {/each}
      {#if group.includes('Energy')}
        {#if pace && bonds.length}
          <tr>
            <th>Bond 80+</th>
            <td>{row.orangeBonds}</td>
            <td class="median">{Math.round(pace.point.medianBonds)}</td>
            <td>{next?.bonds.size ? next.orangeBonds : '-'}</td>
            <td>{@render delta(next?.bonds.size ? next.orangeBonds - row.orangeBonds : null)}</td>
          </tr>
        {/if}
        <tr>
          <th>Fans</th>
          <td>{row.recorded.fans ? row.fans.toLocaleString('en-US') : '-'}</td>
          {#if pace}<td class="median">-</td>{/if}
          <td>{next?.recorded.fans ? next.fans.toLocaleString('en-US') : '-'}</td>
          <td>{@render delta(step.fans)}</td>
        </tr>
        <tr>
          <th>Mood</th>
          <td>{@render mood(row.recorded.mood ? row.mood : undefined)}</td>
          {#if pace}<td class="median">-</td>{/if}
          <td>{@render mood(next?.recorded.mood ? next.mood : undefined)}</td>
          <td>{@render delta(step.mood)}</td>
        </tr>
        {#each [{ label: 'Rating', a: row.evaluation, b: next?.evaluation }, { label: 'Races', a: row.races, b: next?.races }, { label: 'Wins', a: row.wins, b: next?.wins }] as entry}
          {#if entry.a != null || entry.b != null}
            <tr>
              <th>{entry.label}</th>
              <td>{entry.a ?? '-'}</td>
              {#if pace}<td class="median">-</td>{/if}
              <td>{entry.b ?? '-'}</td>
              <td>
                {@render delta(entry.a != null && entry.b != null ? entry.b - entry.a : null)}
              </td>
            </tr>
          {/if}
        {/each}
      {/if}
    </tbody>
  </table>
{/snippet}

<div class="outcome">
  <h4>Turn outcome</h4>
  {#if row.inferred}<p>Choice estimated from changes before the next turn.</p>{/if}
  {#if !next}<p>No next turn recorded. Showing starting values only.</p>{/if}
  {#if split}
    <div class="resource-groups">
      {@render changes(statMetrics)}
      {@render changes(resourceMetrics)}
    </div>
  {:else}
    {@render changes(metrics)}
  {/if}
  {#if offer != null && net !== null}
    <p>
      Offered <strong>{signed(offer)}</strong>
      stats. Net change
      <strong>{signed(net)}</strong>
      including events, failures and caps.
    </p>
  {/if}
  {#if step.skills.length}<h4>Skills learned or upgraded</h4>
    {#each step.skills as skill}<div>{skillName(skill.skillId)} Lv{skill.level}</div>{/each}{/if}
  {#if row.hintsGained.length}<h4>New hints</h4>
    {#each row.hintsGained as hint}<div>
        {skillName(hint.skillId)}
        <b>{hintLabel(hint)}</b>
      </div>{/each}{/if}
  {#if row.conditions.length || step.added.length}
    <h4>Conditions</h4>
    {#each row.conditions as id}<div>
        {conditionName(id)}
        {step.removed.includes(id) ? 'removed' : 'active'}
      </div>{/each}{#each step.added as id}<div>{conditionName(id)} gained</div>{/each}
  {/if}
</div>
{#if board || bonds.length || row.learned.length}
  <div class="support-detail">
    {#if board}
      <div class="report-note">
        <Disclosure
          size="sm"
          title={'Friendship placements (' + board.hits + ' of ' + board.ready + ')'}
          open={board.tail <= 0.2}
        >
          <table>
            <thead class="table-heading">
              <tr>
                <th>Bonded card</th>
                <th>On-stat odds</th>
                <th>Placed on</th>
              </tr>
            </thead>
            <tbody>
              {#each board.cards as card}
                <tr>
                  <th>{cardName(card.id)}</th>
                  <td>{chanceLabel(card.chance)}</td>
                  <td class:up={card.on}>
                    {card.facility == null ? 'Absent' : statNames[card.facility]}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </Disclosure>
      </div>
    {/if}
    {#if bonds.length}
      <div class="report-note">
        <Disclosure
          size="sm"
          title={'Support bonds (' + bonds.length + ')'}
        >
          <table>
            <thead class="table-heading">
              <tr>
                <th>Support</th>
                <th>Start</th>
                <th>Next</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {#each bonds as bond}
                <tr>
                  <th>{cardName(bond.id)}</th>
                  <td>{bond.before ?? '-'}</td>
                  <td>{bond.after ?? '-'}</td>
                  <td>{@render delta(bond.change)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </Disclosure>
      </div>
    {/if}
    {#if row.learned.length}
      <div class="report-note">
        <Disclosure
          size="sm"
          title={'Known skills at start (' + row.learned.length + ')'}
        >
          {#each row.learned as s}<div>{skillName(s.skillId)} Lv{s.level}</div>{/each}
        </Disclosure>
      </div>
    {/if}
  </div>
{/if}

<style>
  @import '@/components/data/table-heading.css';

  .outcome {
    min-width: 0;
    container-type: inline-size;
  }
  .resource-groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
    align-items: start;
    gap: var(--space-2) var(--space-4);
  }
  .support-detail {
    grid-column: 1/-1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));
    column-gap: var(--space-2);
  }
  .outcome h4:first-child {
    margin: 0 0 4px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    font-size: var(--font-xs);
  }
  th,
  td {
    font-weight: 500;
    text-align: right;
    height: 30px;
    padding: 3px var(--space-1);
    border-bottom: 1px solid var(--color-border);
    overflow-wrap: break-word;
  }
  thead th {
    height: 34px;
    font-weight: inherit;
  }
  tbody tr:hover {
    background: color-mix(in srgb, var(--color-surface-2) 60%, transparent);
  }
  th:first-child {
    text-align: left;
  }
  img {
    display: inline-block;
    vertical-align: middle;
    margin-right: 4px;
  }
  .median,
  p {
    color: var(--color-text-muted);
  }
  .outcome th:first-child {
    white-space: nowrap;
  }
  @container (max-width:350px) {
    .outcome th img {
      display: none;
    }
    th,
    td {
      padding-inline: 2px;
    }
    .outcome table {
      font-size: 10px;
    }
  }
  h4,
  p,
  .report-note,
  .outcome > div {
    margin: 6px 0;
    font-size: var(--font-sm);
  }

  .up {
    color: var(--accent-success);
  }
  .down {
    color: var(--accent-error);
  }
</style>
