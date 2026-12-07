<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Icon from '@/components/Icon.svelte';
  import type {
    AnalyzedEventChoice,
    EventChoiceHoverPreview,
    EventSkillSlotInsight
  } from '@/pages/companion/career/career-events';
  import type { LiveCareerEventChoicePayload } from '@/pages/companion/companion-live-state';
  import type { DecodedChoiceOption } from '@/pages/companion/career/local-master';
  import { moodIcon, SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import Artwork from './Artwork.svelte';
  import SkillChip from './SkillChip.svelte';

  interface Props {
    title: string;
    sourceLabel?: string;
    sourceImage?: string;
    chainStepLabel?: string | null;
    storyId: number;
    choiceNumbers: number[];
    choiceMeta?: LiveCareerEventChoicePayload[];
    decodedChoices: DecodedChoiceOption[] | null;
    analyzedChoices?: AnalyzedEventChoice[] | null;
    cardEventPassives?: { eventRecoveryPct: number; eventEffectivenessPct: number } | null;
    selectedChoice?: number | null;
    hoveredChoiceNumber?: number | null;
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
    choiceMeta = [],
    decodedChoices = null,
    analyzedChoices = null,
    cardEventPassives = null,
    selectedChoice = null,
    hoveredChoiceNumber = null,
    cached = false,
    gameToraUrl = null,
    onhoverchoice,
    onhoverpreview,
    onselectchoice,
    ondismiss
  }: Props = $props();

  const choiceLabels = ['Top', 'Middle', 'Bottom', 'Choice 4', 'Choice 5'];

  const choiceMetaByNumber = $derived(
    new Map(choiceMeta.map((item) => [item.choice_number, item]))
  );

  const orderedAnalyzedChoices = $derived.by(() => {
    if (!analyzedChoices || analyzedChoices.length === 0) return null;
    if (choiceNumbers.length === 0) return analyzedChoices;
    const order = new Map(choiceNumbers.map((num, idx) => [num, idx]));
    return [...analyzedChoices].sort(
      (a, b) => (order.get(a.choiceNumber) ?? 99) - (order.get(b.choiceNumber) ?? 99)
    );
  });

  const orderedDecodedChoices = $derived.by(() => {
    if (!decodedChoices || decodedChoices.length === 0) return null;
    if (choiceNumbers.length === 0) return decodedChoices;
    const order = new Map(choiceNumbers.map((num, idx) => [num, idx]));
    return [...decodedChoices].sort(
      (a, b) => (order.get(a.choiceNumber) ?? 99) - (order.get(b.choiceNumber) ?? 99)
    );
  });

  const hasEffects = $derived(
    Boolean(
      (orderedAnalyzedChoices && orderedAnalyzedChoices.length > 0) ||
      (orderedDecodedChoices && orderedDecodedChoices.length > 0)
    )
  );

  const choiceColCount = $derived.by(() => {
    const count =
      orderedAnalyzedChoices?.length ?? orderedDecodedChoices?.length ?? choiceNumbers.length;
    return Math.max(1, Math.min(3, count));
  });

  function predictionMarkSymbol(mark: number | undefined): string {
    if (mark === 1) return '◎';
    if (mark === 2) return '○';
    if (mark === 3) return '△';
    if (mark === 4) return '✕';
    return '';
  }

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

  function isChainEndItem(item: { label: string }): boolean {
    return /end.*chain/i.test(item.label);
  }

  function isEnergyItem(item: { label: string }): boolean {
    return /^(max\s+)?energy\b/i.test(item.label);
  }

  function itemAssetIcon(item: { kind: string; label: string; tone: string }): string | undefined {
    const lower = item.label.toLowerCase();
    if (/^speed\b/.test(lower)) return statIcon('speed');
    if (/^stamina\b/.test(lower)) return statIcon('stamina');
    if (/^power\b/.test(lower)) return statIcon('power');
    if (/^guts\b/.test(lower)) return statIcon('guts');
    if (/^(wit|wiz|wisdom)\b/.test(lower)) return statIcon('wit');
    if (/^(skill\s*pts?|sp)\b/.test(lower)) return SKILL_POINTS_ICON;
    if (/^mood\b/.test(lower)) return moodIcon(item.tone === 'negative' ? 'Bad' : 'Great');
    return undefined;
  }

  function itemKey(item: { kind: string; label: string; skill?: { skillId: number } }): string {
    return item.kind === 'skill' && item.skill
      ? `skill:${item.skill.skillId}:${item.label}`
      : `${item.kind}:${item.label}`;
  }

  function splitSharedBranchItems<
    TItem extends { kind: string; label: string; skill?: { skillId: number } }
  >(
    branches: ReadonlyArray<{ readonly items: ReadonlyArray<TItem> }>
  ): { shared: TItem[]; perBranch: TItem[][] } {
    if (branches.length <= 1) {
      return {
        shared: [],
        perBranch: branches.map((b) => [...b.items])
      };
    }
    const first = branches[0]!.items;
    const sharedKeys = new Set<string>();
    const shared: TItem[] = [];
    for (const item of first) {
      const k = itemKey(item);
      if (sharedKeys.has(k)) continue;
      const inAll = branches.every((b) => b.items.some((other) => itemKey(other) === k));
      if (inAll) {
        sharedKeys.add(k);
        shared.push(item);
      }
    }
    if (sharedKeys.size === 0 || shared.length === first.length) {
      return {
        shared: [],
        perBranch: branches.map((b) => [...b.items])
      };
    }
    return {
      shared,
      perBranch: branches.map((b) => b.items.filter((it) => !sharedKeys.has(itemKey(it))))
    };
  }
</script>

<section
  class="event-card"
  data-companion-overlay
  aria-label="Live event choices and career slot-in analysis"
>
  <header class="event-head">
    <div class="event-title-group">
      {#if sourceImage}
        <div class="event-portrait">
          <Artwork
            src={sourceImage}
            alt={sourceLabel ?? title}
            kind="card"
            size="sm"
          />
        </div>
      {/if}
      <div class="event-title-copy">
        <div class="event-title-row">
          <h2>{title}</h2>
          {#if chainStepLabel}
            <Badge tone="neutral">{chainStepLabel}</Badge>
          {/if}
          {#if !hasEffects}
            <Badge tone="warning">Press Effects</Badge>
          {/if}
          {#if cached}
            <span class="event-cached-tag">Cached</span>
          {/if}
        </div>
        <div class="event-meta-row">
          {#if sourceLabel}
            <span
              class="event-source"
              title={storyId > 0 ? `${sourceLabel} (Story ${storyId})` : sourceLabel}
            >
              {sourceLabel}
            </span>
          {/if}
          {#if cardEventPassives && (cardEventPassives.eventRecoveryPct > 0 || cardEventPassives.eventEffectivenessPct > 0)}
            <span
              class="event-passive-pill"
              title="Card passive event bonuses (already included in Cygames live [Effects] numbers)"
            >
              {#if cardEventPassives.eventRecoveryPct > 0}Rec +{cardEventPassives.eventRecoveryPct}%{/if}
              {#if cardEventPassives.eventRecoveryPct > 0 && cardEventPassives.eventEffectivenessPct > 0}
                {' / '}
              {/if}
              {#if cardEventPassives.eventEffectivenessPct > 0}Eff +{cardEventPassives.eventEffectivenessPct}%{/if}
            </span>
          {/if}
        </div>
      </div>
    </div>

    <div class="event-actions">
      {#if gameToraUrl}
        <Button
          variant="secondary"
          size="sm"
          icon="external"
          href={gameToraUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open GameTora Event Helper"
        >
          GameTora
        </Button>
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

  {#if orderedAnalyzedChoices && orderedAnalyzedChoices.length > 0}
    <div
      class="event-choices-grid"
      style:--choice-cols={choiceColCount}
    >
      {#each orderedAnalyzedChoices as choice, idx (`choice-${choice.choiceNumber}-${idx}`)}
        {@const isSelected = selectedChoice === choice.choiceNumber}
        {@const isHovered = hoveredChoiceNumber === choice.choiceNumber}
        {@const meta = choiceMetaByNumber.get(choice.choiceNumber)}
        {@const mark = predictionMarkSymbol(meta?.prediction_mark)}
        {@const split = splitSharedBranchItems(choice.branches)}
        {@const primaryBranch = choice.branches[0]}
        {@const singleBranchImpacts =
          choice.branches.length === 1 && primaryBranch
            ? primaryBranch.items.some((it) => /end.*chain/i.test(it.label))
              ? primaryBranch.impacts.filter((imp) => !/ends chain/i.test(imp.label))
              : primaryBranch.impacts
            : []}
        <div
          class="event-choice-card is-interactive"
          class:is-recommended={choice.isRecommended}
          class:is-selected={isSelected}
          class:is-hovered={isHovered}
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
          <div class="choice-card-head">
            <div class="choice-head-left">
              <span class="event-choice-tag">
                {choiceHeading(choice.choiceNumber, idx, orderedAnalyzedChoices.length)}
                {#if mark}
                  <span class="choice-mark">{mark}</span>
                {/if}
              </span>
              {#if meta?.label}
                <strong class="choice-ingame-label">{meta.label}</strong>
              {/if}
            </div>
            <div class="choice-head-badges">
              {#if choice.verdictBadge}
                <span
                  class="rec-pill"
                  title="Highest live career utility for your current energy, mood, bonds, and SP plan"
                >
                  {choice.verdictBadge === 'REC' ? 'RECOMMENDED' : choice.verdictBadge}
                </span>
              {/if}
              {#if choice.isRng}
                <span
                  class="rng-pill"
                  title="Random multi-outcome choice"
                >
                  RNG
                </span>
              {/if}
            </div>
          </div>

          <div class="choice-card-body">
            {#if split.shared.length > 0}
              <div class="event-branch event-branch--shared">
                <span class="branch-badge">Always</span>
                <div class="event-effect-list">
                  {#each split.shared as item, sIdx (`shared-${sIdx}-${item.label}`)}
                    {#if item.kind === 'skill' && item.skill}
                      {@const insight = findSkillInsight(
                        choice.branches[0]?.skillInsights ?? [],
                        item.skill.skillId
                      )}
                      <span class="skill-slot-wrap">
                        <SkillChip
                          name={item.skill.name}
                          icon={item.skill.icon}
                          level={item.skill.levelLabel}
                          rarity={item.skill.rarity}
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
                      {@const effectImg = itemAssetIcon(item)}
                      {@const chainEnd = isChainEndItem(item)}
                      <span
                        class="effect-pill"
                        class:effect-pill--pos={item.tone === 'positive' && !chainEnd}
                        class:effect-pill--neg={item.tone === 'negative' || chainEnd}
                        class:effect-pill--cond={item.kind === 'condition' || chainEnd}
                      >
                        {#if effectImg}
                          <img
                            class="effect-pill-icon"
                            src={effectImg}
                            alt=""
                            width="18"
                            height="18"
                            decoding="async"
                          />
                        {:else if chainEnd}
                          <Icon
                            name="warning"
                            size={16}
                          />
                        {:else if isEnergyItem(item)}
                          <Icon
                            name="battery"
                            size={17}
                          />
                        {:else if item.kind === 'bond'}
                          <Icon
                            name="heart"
                            size={16}
                          />
                        {:else if item.kind === 'condition'}
                          <Icon
                            name={item.tone === 'negative' ? 'warning' : 'star'}
                            size={16}
                          />
                        {/if}
                        <span>{item.label}</span>
                      </span>
                    {/if}
                  {/each}
                </div>
              </div>
            {/if}

            {#each choice.branches as branch, bIdx (`b-${branch.branchIndex}`)}
              {@const branchItems = split.perBranch[bIdx] ?? branch.items}
              <div
                class="event-branch"
                class:is-rng-branch={choice.branches.length > 1}
                role="presentation"
                onmouseenter={() => onhoverpreview?.(branch.preview)}
                onmouseleave={() => onhoverpreview?.(choice.preview)}
              >
                {#if choice.branches.length > 1}
                  <span class="branch-badge">
                    {branch.branchIndex === 0
                      ? 'Outcome A'
                      : `Outcome ${String.fromCharCode(65 + branch.branchIndex)}`}
                  </span>
                {/if}
                <div class="event-effect-list">
                  {#each branchItems as item, iIdx (`item-${iIdx}-${item.label}`)}
                    {#if item.kind === 'skill' && item.skill}
                      {@const insight = findSkillInsight(branch.skillInsights, item.skill.skillId)}
                      <span class="skill-slot-wrap">
                        <SkillChip
                          name={item.skill.name}
                          icon={item.skill.icon}
                          level={item.skill.levelLabel}
                          rarity={item.skill.rarity}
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
                      {@const effectImg = itemAssetIcon(item)}
                      {@const chainEnd = isChainEndItem(item)}
                      <span
                        class="effect-pill"
                        class:effect-pill--pos={item.tone === 'positive' && !chainEnd}
                        class:effect-pill--neg={item.tone === 'negative' || chainEnd}
                        class:effect-pill--cond={item.kind === 'condition' || chainEnd}
                      >
                        {#if effectImg}
                          <img
                            class="effect-pill-icon"
                            src={effectImg}
                            alt=""
                            width="18"
                            height="18"
                            decoding="async"
                          />
                        {:else if chainEnd}
                          <Icon
                            name="warning"
                            size={16}
                          />
                        {:else if isEnergyItem(item)}
                          <Icon
                            name="battery"
                            size={17}
                          />
                        {:else if item.kind === 'bond'}
                          <Icon
                            name="heart"
                            size={16}
                          />
                        {:else if item.kind === 'condition'}
                          <Icon
                            name={item.tone === 'negative' ? 'warning' : 'star'}
                            size={16}
                          />
                        {/if}
                        <span>{item.label}</span>
                      </span>
                    {/if}
                  {/each}
                </div>

                {#if choice.branches.length > 1 && branch.impacts.length > 0}
                  {@const hasEndEffect = branchItems.some((it) => /end.*chain/i.test(it.label))}
                  {@const visibleImpacts = hasEndEffect
                    ? branch.impacts.filter((imp) => !/ends chain/i.test(imp.label))
                    : branch.impacts}
                  {#if visibleImpacts.length > 0}
                    <div
                      class="event-impact-inline"
                      aria-label="Outcome career impact"
                    >
                      {#each visibleImpacts as impact, impIdx (`imp-${impIdx}-${impact.label}`)}
                        <span
                          class={`impact-pill impact-pill--${impact.tone}`}
                          title={impact.title}
                        >
                          {impact.label}
                        </span>
                      {/each}
                    </div>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>

          {#if singleBranchImpacts.length > 0}
            <div
              class="choice-card-foot"
              aria-label="Live career impact"
            >
              <span class="choice-foot-label">Career impact</span>
              <div class="event-impact-strip">
                {#each singleBranchImpacts as impact, impIdx (`imp-${impIdx}-${impact.label}`)}
                  <span
                    class={`impact-pill impact-pill--${impact.tone}`}
                    title={impact.title}
                  >
                    {impact.label}
                  </span>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {:else if orderedDecodedChoices && orderedDecodedChoices.length > 0}
    <div
      class="event-choices-grid"
      style:--choice-cols={choiceColCount}
    >
      {#each orderedDecodedChoices as choice, idx (`choice-${choice.choiceNumber}-${idx}`)}
        {@const meta = choiceMetaByNumber.get(choice.choiceNumber)}
        {@const mark = predictionMarkSymbol(meta?.prediction_mark)}
        <div
          class="event-choice-card"
          class:is-hovered={hoveredChoiceNumber === choice.choiceNumber}
        >
          <div class="choice-card-head">
            <div class="choice-head-left">
              <span class="event-choice-tag">
                {choiceHeading(choice.choiceNumber, idx, orderedDecodedChoices.length)}
                {#if mark}
                  <span class="choice-mark">{mark}</span>
                {/if}
              </span>
              {#if meta?.label}
                <strong class="choice-ingame-label">{meta.label}</strong>
              {/if}
            </div>
          </div>
          <div class="choice-card-body">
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
                      />
                    {:else}
                      {@const effectImg = itemAssetIcon(item)}
                      {@const chainEnd = isChainEndItem(item)}
                      <span
                        class="effect-pill"
                        class:effect-pill--pos={item.tone === 'positive' && !chainEnd}
                        class:effect-pill--neg={item.tone === 'negative' || chainEnd}
                        class:effect-pill--cond={item.kind === 'condition' || chainEnd}
                      >
                        {#if effectImg}
                          <img
                            class="effect-pill-icon"
                            src={effectImg}
                            alt=""
                            width="18"
                            height="18"
                            decoding="async"
                          />
                        {:else if chainEnd}
                          <Icon
                            name="warning"
                            size={16}
                          />
                        {:else if isEnergyItem(item)}
                          <Icon
                            name="battery"
                            size={17}
                          />
                        {:else if item.kind === 'bond'}
                          <Icon
                            name="heart"
                            size={16}
                          />
                        {:else if item.kind === 'condition'}
                          <Icon
                            name={item.tone === 'negative' ? 'warning' : 'star'}
                            size={16}
                          />
                        {/if}
                        <span>{item.label}</span>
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
          size={16}
        />
        <span>
          Press the in-game <strong>Effects</strong>
          button to reveal, cache, and slot outcomes into your live career for all
          {choiceNumbers.length} choices.
        </span>
      </div>
      <div class="event-placeholder-choices">
        {#each choiceNumbers as choiceNum, idx (`pending-${choiceNum}-${idx}`)}
          {@const meta = choiceMetaByNumber.get(choiceNum)}
          <span
            class="event-choice-tag"
            class:is-hovered={hoveredChoiceNumber === choiceNum}
          >
            {choiceHeading(choiceNum, idx, choiceNumbers.length)}{meta?.label
              ? `: ${meta.label}`
              : ''}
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
    border: 1px solid var(--border-secondary);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    overflow: hidden;
    min-width: 0;
  }

  .event-head {
    --control-height: 30px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 15px 20px;
    border-bottom: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--surface-2) 72%, transparent);
  }

  .event-title-group {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }

  .event-portrait :global(.art--sm) {
    width: 54px;
    height: 54px;
    border-radius: var(--radius-sm);
  }

  .event-title-copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .event-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
  }

  .event-title-row h2 {
    margin: 0;
    font-size: 19px;
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: var(--color-text);
  }

  .event-cached-tag {
    padding: 2px 7px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 10.5px;
    font-weight: 700;
  }

  .event-meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
  }

  .event-source {
    font-size: 13px;
    font-weight: 650;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .event-passive-pill {
    padding: 2px 8px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .event-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }

  .event-actions :global(.ui-button--sm) {
    min-height: 30px;
    height: 30px;
    padding: 0 12px;
    font-size: 12px;
  }

  .event-dismiss :global(.icon-button--sm) {
    width: 30px;
    height: 30px;
  }

  .event-choices-grid {
    display: grid;
    grid-template-columns: repeat(var(--choice-cols, 2), minmax(0, 1fr));
    align-items: stretch;
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .event-choices-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .event-choice-card {
    display: flex;
    flex-direction: column;
    gap: 15px;
    min-height: 196px;
    padding: 16px 20px;
    border-right: 1px solid var(--border-subtle);
    background: transparent;
    transition: background var(--duration-fast);
    min-width: 0;
  }

  .event-choice-card:last-child {
    border-right: 0;
  }

  :global([data-stage-layout='tall']) .event-choice-card {
    min-height: 0;
    border-right: 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  :global([data-stage-layout='tall']) .event-choice-card:last-child {
    border-bottom: 0;
  }

  .event-choice-card.is-interactive {
    cursor: pointer;
  }

  .event-choice-card.is-interactive:hover,
  .event-choice-card.is-hovered {
    background: color-mix(in srgb, var(--surface-3) 75%, transparent);
  }

  .event-choice-card.is-interactive:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }

  .event-choice-card.is-recommended {
    background: color-mix(in srgb, #22c55e 9%, transparent);
  }

  .event-choice-card.is-recommended:hover,
  .event-choice-card.is-recommended.is-hovered {
    background: color-mix(in srgb, #22c55e 14%, transparent);
  }

  .event-choice-card.is-selected {
    background: color-mix(in srgb, #22c55e 17%, transparent);
  }

  .event-choice-card.is-chain-end:not(.is-recommended) {
    background: color-mix(in srgb, #ef4444 8%, transparent);
  }

  .event-choice-card.is-chain-end:not(.is-recommended):hover,
  .event-choice-card.is-chain-end:not(.is-recommended).is-hovered {
    background: color-mix(in srgb, #ef4444 13%, transparent);
  }

  .choice-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .choice-head-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .event-choice-tag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    padding: 0 11px;
    border: 1px solid var(--border-secondary);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    color: var(--color-text);
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
    flex: none;
  }

  .event-choice-tag.is-hovered {
    background: var(--surface-3);
  }

  .choice-ingame-label {
    font-size: 15px;
    font-weight: 750;
    color: var(--color-text);
    line-height: 1.25;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .choice-mark {
    margin-left: 4px;
    color: #f59e0b;
  }

  .choice-head-badges {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .rec-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 26px;
    padding: 0 10px;
    border-radius: var(--radius-xs);
    background: rgb(34 197 94 / 0.22);
    color: #4ade80;
    font-size: 11px;
    font-weight: 850;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  :global(:root[data-theme='light']) .rec-pill {
    background: rgb(21 128 61 / 0.14);
    color: #15803d;
  }

  .rng-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 26px;
    padding: 0 9px;
    border-radius: var(--radius-xs);
    background: rgb(245 158 11 / 0.2);
    color: #fbbf24;
    font-size: 11px;
    font-weight: 850;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  :global(:root[data-theme='light']) .rng-pill {
    background: rgb(180 83 9 / 0.14);
    color: #b45309;
  }

  .choice-card-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .event-branch {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .event-branch.is-rng-branch {
    padding: 6px 8px;
    border-radius: var(--radius-sm);
    transition: background var(--duration-fast);
  }

  .event-branch.is-rng-branch:hover {
    background: color-mix(in srgb, var(--surface-3) 70%, transparent);
  }

  .event-branch + .event-branch {
    padding-top: 8px;
    border-top: 1px dashed color-mix(in srgb, var(--border-subtle) 80%, transparent);
  }

  .branch-badge {
    align-self: flex-start;
    font-size: 10.5px;
    font-weight: 750;
    color: var(--color-text-muted);
  }

  .event-effect-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }

  .skill-slot-wrap {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }

  .skill-slot-wrap :global(.skill-chip) {
    min-height: 36px;
    padding: 4px 11px 4px 7px;
    font-size: 14.5px;
    gap: 7px;
  }

  .skill-slot-wrap :global(.skill-chip img) {
    width: 24px;
    height: 24px;
  }

  .slot-pill {
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 11px;
    border-radius: var(--radius-xs);
    font-size: 12.5px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .slot-pill--success {
    background: rgb(34 197 94 / 0.18);
    color: #4ade80;
  }

  .slot-pill--info {
    background: rgb(56 189 248 / 0.18);
    color: #38bdf8;
  }

  .slot-pill--warning {
    background: rgb(245 158 11 / 0.18);
    color: #fbbf24;
  }

  .slot-pill--muted {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  :global(:root[data-theme='light']) .slot-pill--success {
    background: rgb(21 128 61 / 0.13);
    color: #15803d;
  }

  :global(:root[data-theme='light']) .slot-pill--info {
    background: rgb(2 132 199 / 0.13);
    color: #0369a1;
  }

  :global(:root[data-theme='light']) .slot-pill--warning {
    background: rgb(180 83 9 / 0.13);
    color: #b45309;
  }

  .effect-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 6px 13px;
    border-radius: var(--radius-sm);
    background: var(--surface-3);
    color: var(--color-text);
    font-size: 14.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .effect-pill-icon {
    width: 18px;
    height: 18px;
    object-fit: contain;
    flex: none;
  }

  .effect-pill--pos {
    color: #4ade80;
  }

  .effect-pill--neg {
    color: #f87171;
  }

  :global(:root[data-theme='light']) .effect-pill--pos {
    color: #15803d;
  }

  :global(:root[data-theme='light']) .effect-pill--neg {
    color: #dc2626;
  }

  .effect-pill--cond.effect-pill--pos {
    background: rgb(34 197 94 / 0.16);
  }

  .effect-pill--cond.effect-pill--neg {
    background: rgb(239 68 68 / 0.18);
  }

  .choice-card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--border-subtle) 75%, transparent);
    flex-wrap: wrap;
  }

  .choice-foot-label {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .event-impact-strip,
  .event-impact-inline {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .impact-pill {
    display: inline-flex;
    align-items: center;
    height: 28px;
    padding: 0 11px;
    border-radius: var(--radius-xs);
    font-size: 12.5px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .impact-pill--positive {
    background: rgb(34 197 94 / 0.18);
    color: #4ade80;
  }

  .impact-pill--info {
    background: rgb(56 189 248 / 0.18);
    color: #38bdf8;
  }

  .impact-pill--warning {
    background: rgb(245 158 11 / 0.18);
    color: #fbbf24;
  }

  .impact-pill--negative {
    background: rgb(239 68 68 / 0.18);
    color: #f87171;
  }

  .impact-pill--muted {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  :global(:root[data-theme='light']) .impact-pill--positive {
    background: rgb(21 128 61 / 0.13);
    color: #15803d;
  }

  :global(:root[data-theme='light']) .impact-pill--info {
    background: rgb(2 132 199 / 0.13);
    color: #0369a1;
  }

  :global(:root[data-theme='light']) .impact-pill--warning {
    background: rgb(180 83 9 / 0.13);
    color: #b45309;
  }

  :global(:root[data-theme='light']) .impact-pill--negative {
    background: rgb(185 28 28 / 0.13);
    color: #b91c1c;
  }

  .event-awaiting {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 16px;
    font-size: 12.5px;
    color: var(--color-text-muted);
  }

  .event-awaiting-copy {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .event-awaiting-copy strong {
    color: var(--color-text);
  }

  .event-placeholder-choices {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
</style>
