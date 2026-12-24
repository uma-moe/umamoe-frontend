<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { careerSteps } from '../report/turns';
  import { onMount, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import { watchFactors, factorLoadingState } from '@/lib/game-data/factors/factors';
  import { recordedInheritance } from '../report/inheritance/activations';
  import { eventLog } from '../report/events';
  import { biggestOffers } from './compare';
  import type { TurnPace } from '../report/pace';
  import { statIcon, skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import { skillRarity } from '@/lib/game-data/skills/skills';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import { hintLabel, resolveHintSkill } from '../training-analysis';
  import type { Log, Catalog } from './log-repository';
  import {
    statNames,
    difference,
    signed,
    valueAt,
    metrics,
    type ComparedTurn,
    type Outcome
  } from './compare';

  let {
    row,
    a,
    b,
    catalog,
    paceA,
    paceB,
    navigation
  }: {
    paceA?: TurnPace;
    paceB?: TurnPace;
    row: ComparedTurn;
    a: Log;
    b: Log;
    catalog: Catalog;
    navigation: Snippet;
  } = $props();
  let view = $state('summary');
  const careers = $derived(
    [a, b].map((log) => ({
      steps: careerSteps(log.report.turns),
      inheritance: recordedInheritance(log.run.turn_log)
    }))
  );
  const events = $derived.by(() => {
    if (view !== 'events') return [];

    $factorLoadingState;
    return careers.map(({ steps, inheritance }) =>
      eventLog(steps, {
        inheritance,
        cardName: (id) => catalog.supports.get(id)?.name ?? 'Support #' + id,
        skillName: (id) => resolveHintSkill(catalog.skills, id)?.name ?? 'Skill #' + id,
        conditionName: (id) => catalog.training?.conditions.get(id) ?? 'Condition #' + id
      }).find((item) => item.step.row.turn === row.turn)
    );
  });
  const slots = $derived([
    { key: 'A', outcome: row.a, path: a.path, deck: a.deck },
    { key: 'B', outcome: row.b, path: b.path, deck: b.deck }
  ]);
  const offered = $derived(slots.some((slot) => slot.outcome.row?.offeredFacilities.length));

  function leader(lead: number | null) {
    if (lead === null) return '-';
    if (lead === 0) return 'Even';
    return (lead > 0 ? 'A +' : 'B +') + Math.abs(lead);
  }
  function result(outcome: Outcome) {
    if (!outcome.row) return 'No record';
    const details = [];
    if (outcome.row.isRainbow) details.push('Friendship');
    if (outcome.row.failRate != null) details.push(outcome.row.failRate + '% risk');
    if (outcome.row.outcome === true) details.push('Failed');
    else if (outcome.row.failed) details.push('Likely failed');
    return details.join(' / ');
  }

  onMount(() => (careers.some((career) => career.inheritance.length) ? watchFactors() : undefined));
</script>

<div class="data parse-colors">
  <div class="turn-tools">
    {@render navigation()}
    <div class="lead">
      <span>Stat lead</span>
      <strong>{leader(row.lead)}</strong>
      <Icon
        name="arrow-right"
        size={14}
        label="After turn"
      />
      <strong>{leader(row.after)}</strong>
    </div>
    <SegmentedControl
      compact
      label="Turn breakdown"
      options={[
        { value: 'summary', label: 'Stats' },
        { value: 'options', label: 'Options' },
        { value: 'deck', label: 'Supports' },
        { value: 'events', label: 'Events' }
      ]}
      bind:value={view}
    />
  </div>
  <div class:matrix={view === 'summary'}>
    <div class="line heading table-heading">
      <span>
        Start / <span class="wide">change</span>
        <span class="short">gain</span>
      </span>
      {#each slots as slot}
        <div class="choice">
          <div class="action">
            <strong title={slot.outcome.action ?? undefined}>
              {slot.key} / {slot.outcome.action ?? '-'}{slot.outcome.row?.inferred ? '*' : ''}
            </strong>
            {#if result(slot.outcome)}
              <small>{result(slot.outcome)}</small>
            {/if}
          </div>
          {#if slot.path && slot.outcome.row}
            <Button
              size="sm"
              icon="enter"
              variant="row-accent"
              href={slot.path + '#t=' + row.turn}
              title={'Open run ' + slot.key + ' at turn ' + row.turn}
              ariaLabel={'Inspect ' + slot.key}
            />
          {/if}
        </div>
      {/each}
      <span>
        <span class="wide">Gain</span>
        <span>A - B</span>
      </span>
    </div>
    {#if view === 'summary'}
      {#if paceA && paceB}
        <div class="line">
          <span>Stat pace</span>
          {#each [paceA, paceB] as pace}
            <span><strong style:color={pace.color}>P{pace.rank}</strong></span>
          {/each}
          <strong title="Percentile gap">{signed(paceA.rank - paceB.rank)}</strong>
        </div>
      {/if}
      {#each metrics as name}
        {@const delta = difference(row.a.gain(name), row.b.gain(name))}
        <div
          class="line"
          class:total={name === 'Stats'}
        >
          <span>
            {#if name !== 'Stats' && name !== 'Energy' && name !== 'SP'}
              <img
                src={statIcon(name)}
                alt=""
                width="15"
                height="15"
              />
            {/if}
            {name}
          </span>
          {#each slots as slot}
            <span>
              {valueAt(slot.outcome.row, name)?.toLocaleString('en-US') ?? '-'}
              <b class:down={(slot.outcome.gain(name) ?? 0) < 0}>
                {signed(slot.outcome.gain(name))}
              </b>
            </span>
          {/each}
          <strong
            class:a={(delta ?? 0) > 0}
            class:b={(delta ?? 0) < 0}
          >
            {signed(delta)}
          </strong>
        </div>
      {/each}
      {#if slots.some((s) => s.outcome.row?.hintsGained.length)}
        <div class="line extras">
          <span>Hints</span>
          {#each slots as slot}
            <div>
              {#each slot.outcome.row?.hintsGained ?? [] as hint}
                {@const id = hint.skillId}
                {@const skill = resolveHintSkill(catalog.skills, id)}
                <SkillChip
                  compact
                  name={skill?.name ?? 'Skill #' + id}
                  level={hintLabel(hint) || undefined}
                  rarity={skillRarity(skill, false)}
                  icon={skillIcon(skill?.icon)}
                />
              {:else}-{/each}
            </div>
          {/each}
        </div>
      {/if}
    {:else if view === 'options'}
      {#if !offered}<p>No training offers on this turn.</p>{/if}
      {#each slots as slot}
        {@const best = biggestOffers(slot.outcome.row)}
        {@const alt = best.alternative}
        <div class="block">
          <h3>{slot.key} / {slot.outcome.action ?? '-'}</h3>
          {#if best.difference !== null && alt}
            <small>
              Best alternative by stats / {statNames[alt.option.facility]} ({signed(
                best.difference
              )} vs chosen)
            </small>
          {/if}
          {#if slot.outcome.row?.offeredFacilities.length}
            <div class="offer-scroll">
              <table>
                <thead class="table-heading">
                  <tr>
                    <th>Offer</th>
                    {#each statNames as stat}<th>
                        <img
                          src={statIcon(stat)}
                          width="15"
                          height="15"
                          alt={stat}
                        />
                      </th>{/each}
                    <th>Stats</th>
                    <th>SP</th>
                    <th>Energy</th>
                    <th>Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {#each slot.outcome.row.offeredFacilities as opt}
                    <tr class:chosen={opt.isChosen}>
                      <th>{statNames[opt.facility]}{opt.isChosen ? ' ✓' : ''}</th>
                      {#each opt.gains as n}<td>{n}</td>{/each}
                      <td><strong>{opt.gains.reduce((sum, n) => sum + n, 0)}</strong></td>
                      <td>{opt.spGain}</td>
                      <td>{signed(opt.energyDelta)}</td>
                      <td>{opt.failRate === null ? '-' : opt.failRate + '%'}</td>
                    </tr>{/each}
                </tbody>
              </table>
            </div>
          {:else}<small>No recorded offers</small>{/if}
        </div>
      {/each}
    {:else if view === 'deck'}
      {#each slots as slot}
        <h3>{slot.key} / {slot.outcome.action ?? '-'}</h3>
        <div class="support-row muted">
          <span>Support</span>
          <span>Training</span>
          <span>Bond</span>
          <span>Flags</span>
        </div>
        {#each slot.deck as card, index}
          {@const start = slot.outcome.row}
          {@const end = slot.outcome.next}
          {@const before = start?.bonds.get(index + 1) ?? start?.bonds.get(card.id)}
          {@const after = end?.bonds.get(index + 1) ?? end?.bonds.get(card.id)}
          {@const site = start?.offeredFacilities.find((f) =>
            f.partners.some((p) => p.cardId === card.id)
          )}
          {@const partner = site?.partners.find((p) => p.cardId === card.id)}
          <div
            class="support-row"
            class:chosen={site?.isChosen}
          >
            <span>
              <img
                width="24"
                height="24"
                src={supportCardHalf(card.id)}
                alt=""
              />
              <b>{catalog.supports.get(card.id)?.name ?? 'Card #' + card.id}</b>
            </span>
            <span>{site ? statNames[site.facility] : '-'}</span>
            <span>{before ?? '-'} → {after ?? '-'}</span>
            <span>
              {partner?.isRainbow ? 'Friend ' : ''}{partner?.hasHint
                ? 'Hint'
                : ''}{!partner?.hasHint && !partner?.isRainbow ? '-' : ''}
            </span>
          </div>
        {:else}<small>No support deck recorded.</small>{/each}
      {/each}
    {:else}
      <div class="events">
        {#each events as turnEvents, index}
          <div>
            <h3>{index === 0 ? 'A' : 'B'} / T{row.turn}</h3>
            {#if turnEvents}
              <div class="event">
                <small>Action</small>
                <strong>{turnEvents.actionText}</strong>
              </div>
              {#each turnEvents.details as item}
                <div class="event">
                  <small>{item.kind}</small>
                  <strong>{item.text}</strong>
                </div>
              {/each}
            {:else}<small>No record</small>{/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  @import './turn-detail.css';
  @import '../report/parse-colors.css';
  @import '@/components/data/table-heading.css';
</style>
