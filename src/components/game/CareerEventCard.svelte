<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Icon from '@/components/Icon.svelte';
  import type {
    AnalyzedEventChoice,
    EventChoiceHoverPreview,
    EventSkillSlotInsight
  } from '@/pages/companion/career/career-events';
  import type { DecodedChoiceOption } from '@/pages/companion/career/local-master';
  import Artwork from './Artwork.svelte';
  import SkillChip from './SkillChip.svelte';

  interface Props {
    title: string;
    sourceLabel?: string;
    sourceImage?: string;
    chainStepLabel?: string | null;
    storyId: number;
    choiceNumbers: number[];
    decodedChoices: DecodedChoiceOption[] | null;
    analyzedChoices?: AnalyzedEventChoice[] | null;
    cardEventPassives?: { eventRecoveryPct: number; eventEffectivenessPct: number } | null;
    selectedChoice?: number | null;
    cached?: boolean;
    gameToraUrl?: string | null;
    onhoverchoice?: (choice: AnalyzedEventChoice | null) => void;
    onhoverpreview?: (preview: EventChoiceHoverPreview | null) => void;
    onselectchoice?: (choice: AnalyzedEventChoice | null) => void;
    ondismiss?: () => void;
  }

  let {
    title,
    sourceLabel,
    sourceImage,
    chainStepLabel = null,
    storyId,
    choiceNumbers,
    decodedChoices = null,
    analyzedChoices = null,
    cardEventPassives = null,
    selectedChoice = null,
    cached = false,
    gameToraUrl = null,
    onhoverchoice,
    onhoverpreview,
    onselectchoice,
    ondismiss
  }: Props = $props();

  const choiceLabels = ['Top', 'Middle', 'Bottom', 'Choice 4', 'Choice 5'];

  const hasEffects = $derived(
    Boolean(
      (analyzedChoices && analyzedChoices.length > 0) ||
      (decodedChoices && decodedChoices.length > 0)
    )
  );

  function choiceHeading(choiceNum: number, idx: number, total: number): string {
    if (total === 2) return idx === 0 ? 'Top' : 'Bottom';
    if (total === 3) return choiceLabels[idx] ?? `Choice ${choiceNum}`;
    return `Choice ${choiceNum}`;
  }

  function findSkillInsight(
    insights: readonly EventSkillSlotInsight[],
    skillId: number
  ): EventSkillSlotInsight | undefined {
    return insights.find((s) => s.skillId === skillId);
  }

  function handleSelectChoice(choice: AnalyzedEventChoice): void {
    const next = selectedChoice === choice.choiceNumber ? null : choice;
    onselectchoice?.(next);
  }
</script>

<section
  class="event-card"
  aria-label="Live event choices and career slot-in analysis"
>
  <header class="event-head">
    <div class="event-title-group">
      {#if sourceImage}
        <Artwork
          src={sourceImage}
          alt={sourceLabel ?? title}
          kind="card"
          size="xs"
        />
      {/if}
      <div class="event-title-copy">
        <div class="event-title-row">
          <span class="event-kicker-pill">Event</span>
          <strong>{title}</strong>
          {#if chainStepLabel}
            <Badge tone="neutral">{chainStepLabel}</Badge>
          {/if}
          {#if hasEffects}
            <Badge tone={cached ? 'neutral' : 'success'}>
              {cached ? 'Cached' : 'Effects Live'}
            </Badge>
          {:else}
            <Badge tone="warning">Press Effects</Badge>
          {/if}
          {#if sourceLabel}
            <span class="event-source">{sourceLabel} · #{storyId}</span>
          {/if}
          {#if cardEventPassives && (cardEventPassives.eventRecoveryPct > 0 || cardEventPassives.eventEffectivenessPct > 0)}
            <span
              class="event-passive-pill"
              title="Card passive event bonuses (already included in Cygames live [Effects] numbers)"
            >
              {#if cardEventPassives.eventRecoveryPct > 0}Rec +{cardEventPassives.eventRecoveryPct}%{/if}
              {#if cardEventPassives.eventRecoveryPct > 0 && cardEventPassives.eventEffectivenessPct > 0}
                ·
              {/if}
              {#if cardEventPassives.eventEffectivenessPct > 0}Eff +{cardEventPassives.eventEffectivenessPct}%{/if}
            </span>
          {/if}
        </div>
      </div>
    </div>

    <div class="event-actions">
      {#if analyzedChoices && analyzedChoices.length > 0}
        <span class="event-hover-hint">Hover choice to preview</span>
      {/if}
      {#if gameToraUrl}
        <a
          class="event-gt-link"
          href={gameToraUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open GameTora Event Helper"
        >
          <span>GameTora</span>
          <Icon
            name="external"
            size={12}
          />
        </a>
      {/if}
      {#if ondismiss}
        <span class="event-dismiss">
          <IconButton
            icon="close"
            size="sm"
            label="Dismiss event panel"
            onclick={ondismiss}
          />
        </span>
      {/if}
    </div>
  </header>

  {#if analyzedChoices && analyzedChoices.length > 0}
    <div class="event-choices">
      {#each analyzedChoices as choice, idx (`choice-${choice.choiceNumber}-${idx}`)}
        {@const isSelected = selectedChoice === choice.choiceNumber}
        <div
          class="event-choice-row is-interactive"
          class:is-recommended={choice.isRecommended}
          class:is-selected={isSelected}
          class:is-chain-end={choice.endsChain}
          role="button"
          tabindex="0"
          aria-pressed={isSelected}
          onmouseenter={() => {
            onhoverchoice?.(choice);
            onhoverpreview?.(choice.preview);
          }}
          onmouseleave={() => {
            onhoverchoice?.(null);
            onhoverpreview?.(null);
          }}
          onclick={() => handleSelectChoice(choice)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleSelectChoice(choice);
            }
          }}
        >
          <div class="event-choice-col">
            <span class="event-choice-tag">
              {choiceHeading(choice.choiceNumber, idx, analyzedChoices.length)}
            </span>
            {#if choice.verdictBadge}
              <span
                class="rec-pill"
                title="Highest live career utility for your current energy, mood, bonds, and SP plan"
              >
                {choice.verdictBadge}
              </span>
            {/if}
            {#if choice.isRng}
              <span
                class="rng-pill"
                title="Random multi-outcome choice — hover each outcome row to preview its exact impact"
              >
                RNG
              </span>
            {/if}
          </div>

          <div class="event-branches">
            {#each choice.branches as branch (`b-${branch.branchIndex}`)}
              <div
                class="event-branch"
                role="presentation"
                onmouseenter={() => onhoverpreview?.(branch.preview)}
              >
                {#if choice.branches.length > 1}
                  <span class="branch-badge">
                    {branch.branchIndex === 0
                      ? 'Outcome A'
                      : `Outcome ${String.fromCharCode(65 + branch.branchIndex)}`}
                  </span>
                {/if}
                <div class="event-effect-list">
                  {#each branch.items as item, iIdx (`item-${iIdx}-${item.label}`)}
                    {#if item.kind === 'skill' && item.skill}
                      {@const insight = findSkillInsight(branch.skillInsights, item.skill.skillId)}
                      <span class="skill-slot-wrap">
                        <SkillChip
                          name={item.skill.name}
                          icon={item.skill.icon}
                          level={item.skill.levelLabel}
                          rarity={item.skill.rarity}
                          compact
                        />
                        {#if insight}
                          <span
                            class={`slot-pill slot-pill--${insight.slotTone}`}
                            title={insight.alreadyOwned
                              ? 'Already learned on this trainee'
                              : `${insight.name}: ${insight.spCost} SP, +${insight.ratingPoints} rating (${insight.ptsPerSp.toFixed(2)} pts/SP)`}
                          >
                            {insight.slotTag}
                          </span>
                        {/if}
                      </span>
                    {:else}
                      <span
                        class="effect-pill"
                        class:effect-pill--pos={item.tone === 'positive'}
                        class:effect-pill--neg={item.tone === 'negative'}
                      >
                        {item.label}
                      </span>
                    {/if}
                  {/each}
                </div>

                {#if branch.impacts.length > 0}
                  <div
                    class="event-impact-strip"
                    aria-label="Live career impact"
                  >
                    {#each branch.impacts as impact, impIdx (`imp-${impIdx}-${impact.label}`)}
                      <span
                        class={`impact-pill impact-pill--${impact.tone}`}
                        title={impact.title}
                      >
                        {impact.label}
                      </span>
                    {/each}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {:else if decodedChoices && decodedChoices.length > 0}
    <div class="event-choices">
      {#each decodedChoices as choice, idx (`choice-${choice.choiceNumber}-${idx}`)}
        <div class="event-choice-row">
          <div class="event-choice-col">
            <span class="event-choice-tag">
              {choiceHeading(choice.choiceNumber, idx, decodedChoices.length)}
            </span>
          </div>
          <div class="event-branches">
            {#each choice.branches as branch (`b-${branch.branchIndex}`)}
              <div class="event-branch">
                {#if choice.branches.length > 1}
                  <span class="branch-badge">
                    {branch.branchIndex === 0
                      ? 'Outcome A'
                      : `Outcome ${String.fromCharCode(65 + branch.branchIndex)}`}
                  </span>
                {/if}
                <div class="event-effect-list">
                  {#each branch.items as item, iIdx (`item-${iIdx}-${item.label}`)}
                    {#if item.kind === 'skill' && item.skill}
                      <SkillChip
                        name={item.skill.name}
                        icon={item.skill.icon}
                        level={item.skill.levelLabel}
                        rarity={item.skill.rarity}
                        compact
                      />
                    {:else}
                      <span
                        class="effect-pill"
                        class:effect-pill--pos={item.tone === 'positive'}
                        class:effect-pill--neg={item.tone === 'negative'}
                      >
                        {item.label}
                      </span>
                    {/if}
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  {:else}
    <div class="event-awaiting">
      <div class="event-awaiting-copy">
        <Icon
          name="info"
          size={15}
        />
        <span>
          Press the in-game <strong>Effects</strong>
          button to reveal, cache, and slot outcomes into your live career for all
          {choiceNumbers.length} choices.
        </span>
      </div>
      <div class="event-placeholder-choices">
        {#each choiceNumbers as choiceNum, idx (`pending-${choiceNum}`)}
          <span class="event-choice-tag">
            {choiceHeading(choiceNum, idx, choiceNumbers.length)}
          </span>
        {/each}
      </div>
    </div>
  {/if}
</section>

<style>
  .event-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 6px 9px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 42%, var(--card-surface-border));
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
  }

  .event-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .event-title-group {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .event-title-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .event-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    font-size: var(--font-xs);
  }

  .event-kicker-pill {
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
    font-size: 9.5px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .event-title-row strong {
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text);
  }

  .event-source {
    font-size: 10px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .event-passive-pill {
    padding: 1px 5px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 9.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .event-actions {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .event-hover-hint {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .event-gt-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 25px;
    padding: 0 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .event-gt-link:hover {
    color: var(--color-text);
    background: var(--surface-3);
  }

  .event-choices {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .event-choice-row {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr);
    align-items: center;
    gap: 7px;
    padding: 4px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    transition:
      border-color var(--duration-fast),
      background var(--duration-fast);
  }

  .event-choice-row.is-interactive {
    cursor: pointer;
  }

  .event-choice-row.is-interactive:hover {
    border-color: color-mix(in srgb, var(--stat-speed) 55%, var(--border-primary));
    background: color-mix(in srgb, var(--stat-speed) 7%, var(--surface-2));
  }

  .event-choice-row.is-recommended {
    border-color: color-mix(in srgb, var(--color-success) 48%, var(--border-subtle));
    background: color-mix(in srgb, var(--color-success) 7%, var(--surface-2));
  }

  .event-choice-row.is-selected {
    border-color: color-mix(in srgb, var(--color-success) 72%, var(--border-primary));
    background: color-mix(in srgb, var(--color-success) 13%, var(--surface-2));
  }

  .event-choice-row.is-chain-end:not(.is-recommended) {
    border-color: color-mix(in srgb, var(--color-danger) 35%, var(--border-subtle));
  }

  .event-choice-col {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
  }

  .event-choice-tag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px 6px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xs);
    background: var(--surface-1);
    color: var(--color-text);
    font-size: 10px;
    font-weight: 750;
    white-space: nowrap;
  }

  .rec-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-success) 22%, transparent);
    color: var(--color-success);
    font-size: 8.5px;
    font-weight: 850;
    letter-spacing: 0.05em;
    line-height: 1.4;
  }

  .rng-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-warning) 20%, transparent);
    color: var(--color-warning);
    font-size: 8px;
    font-weight: 850;
    letter-spacing: 0.05em;
    line-height: 1.4;
  }

  .event-branches {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .event-branch {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
  }

  .branch-badge {
    font-size: 9px;
    font-weight: 750;
    text-transform: uppercase;
    color: var(--color-text-muted);
    padding-right: 3px;
  }

  .event-effect-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .skill-slot-wrap {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .slot-pill {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    font-size: 9.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .slot-pill--success {
    background: color-mix(in srgb, var(--color-success) 18%, transparent);
    color: var(--color-success);
  }

  .slot-pill--info {
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
  }

  .slot-pill--warning {
    background: color-mix(in srgb, var(--color-warning) 18%, transparent);
    color: var(--color-warning);
  }

  .slot-pill--muted {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  .effect-pill {
    display: inline-flex;
    align-items: center;
    padding: 1.5px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--surface-1);
    color: var(--color-text);
    font-size: 10.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .effect-pill--pos {
    color: var(--color-success);
  }

  .effect-pill--neg {
    color: var(--color-danger);
  }

  .event-impact-strip {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .impact-pill {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    font-size: 9.5px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .impact-pill--positive {
    background: color-mix(in srgb, var(--color-success) 18%, transparent);
    color: var(--color-success);
  }

  .impact-pill--info {
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
  }

  .impact-pill--warning {
    background: color-mix(in srgb, var(--color-warning) 18%, transparent);
    color: var(--color-warning);
  }

  .impact-pill--negative {
    background: color-mix(in srgb, var(--color-danger) 20%, transparent);
    color: var(--color-danger);
  }

  .impact-pill--muted {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  .event-awaiting {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: 11px;
    color: var(--color-text-muted);
  }

  .event-awaiting-copy {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .event-awaiting-copy strong {
    color: var(--color-text);
  }

  .event-placeholder-choices {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  :global([data-stage-layout='tall']) .event-hover-hint {
    display: none;
  }
</style>
