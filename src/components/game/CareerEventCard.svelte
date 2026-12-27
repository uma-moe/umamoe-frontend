<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Icon from '@/components/Icon.svelte';
  import type {
    AnalyzedEventChoice,
    EventChoiceHoverPreview,
    EventImpactPill,
    EventSkillSlotInsight
  } from '@/pages/companion/career/career-events';
  import type { LiveCareerEventChoicePayload } from '@/pages/companion/companion-live-state';
  import type { DecodedChoiceOption } from '@/pages/companion/career/local-master';
  import type { LoopPresetSkillBucket } from '@/pages/companion/career/spark-presets';
  import { moodIcon, SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import Artwork from './Artwork.svelte';
  import ScenarioAtlasIcon from './ScenarioAtlasIcon.svelte';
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
    gmYellowEventBonusPct?: number;
    selectedChoice?: number | null;
    hoveredChoiceNumber?: number | null;
    cached?: boolean;
    gameToraUrl?: string | null;
    loopSkillStatus?: (skillId: number, name?: string) => LoopPresetSkillBucket | null;
    loopListName?: string | null;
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
    gmYellowEventBonusPct = 0,
    selectedChoice = null,
    hoveredChoiceNumber = null,
    cached = false,
    gameToraUrl = null,
    loopSkillStatus,
    loopListName = null,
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

  const chainProgress = $derived.by(() => {
    if (!chainStepLabel) return null;
    const match = chainStepLabel.match(/(\d+)\s*\/\s*(\d+)/);
    if (!match) return null;
    const step = Number(match[1]);
    const total = Number(match[2]);
    if (!Number.isFinite(step) || !Number.isFinite(total) || total <= 0 || step <= 0) {
      return null;
    }
    const clampedStep = Math.min(step, total);
    return {
      step: clampedStep,
      total,
      steps: Array.from({ length: total }, (_, idx) => idx + 1)
    };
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

  function impactBadgeTone(
    tone: EventImpactPill['tone']
  ): 'neutral' | 'accent' | 'success' | 'warning' | 'danger' {
    if (tone === 'positive') return 'success';
    if (tone === 'info') return 'accent';
    if (tone === 'warning') return 'warning';
    if (tone === 'negative') return 'danger';
    return 'neutral';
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
    if (item.kind === 'bond') return statIcon('friend');
    return undefined;
  }

  function itemStatTone(item: { kind: string; label: string; tone: string }): string {
    const lower = item.label.toLowerCase();
    if (isChainEndItem(item) || item.tone === 'negative') return 'neg';
    if (/^speed\b/.test(lower)) return 'spd';
    if (/^stamina\b/.test(lower)) return 'sta';
    if (/^power\b/.test(lower)) return 'pwr';
    if (/^guts\b/.test(lower)) return 'gut';
    if (/^(wit|wiz|wisdom)\b/.test(lower)) return 'wit';
    if (/^(skill\s*pts?|sp)\b/.test(lower)) return 'sp';
    if (isEnergyItem(item)) return 'en';
    if (/^mood\b/.test(lower)) return 'mood';
    if (item.kind === 'bond') return 'bond';
    if (item.kind === 'condition') return 'cond';
    return 'neutral';
  }

  function splitLabelValue(label: string): { text: string; value: string | null } {
    const m = label.match(/^(.*?)(\s+[+-]\d+(?:\/\d+)?%?)$/);
    if (!m) return { text: label, value: null };
    const cleanText = m[1]!
      .replace(/^Friendship with\s+/i, '')
      .replace(/^Bond with\s+/i, '')
      .trim();
    return { text: cleanText || m[1]!.trim(), value: m[2]!.trim() };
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

{#snippet effectToken(item: {
  kind: string;
  label: string;
  tone: string;
  gmColor?: 'red' | 'blue' | 'yellow';
})}
  {@const effectImg = itemAssetIcon(item)}
  {@const chainEnd = isChainEndItem(item)}
  {@const tone = itemStatTone(item)}
  {@const parts = chainEnd ? { text: item.label, value: null } : splitLabelValue(item.label)}
  <span
    class={`eff-tok eff-tok--${tone}`}
    title={item.label}
  >
    {#if item.gmColor}
      <ScenarioAtlasIcon
        kind="gm-fragment"
        color={item.gmColor}
        size={13}
      />
    {:else if effectImg}
      <img
        class="eff-icon"
        src={effectImg}
        alt=""
        width="14"
        height="14"
        decoding="async"
      />
    {:else if chainEnd || (item.kind === 'condition' && item.tone === 'negative')}
      <Icon
        name="warning"
        size={12}
      />
    {:else if isEnergyItem(item)}
      <Icon
        name="battery"
        size={12}
      />
    {:else if item.kind === 'condition'}
      <Icon
        name="star"
        size={12}
      />
    {/if}
    <span class="eff-text">{parts.text}</span>
    {#if parts.value}
      <strong class="eff-val">{parts.value}</strong>
    {/if}
  </span>
{/snippet}

{#snippet skillEffectRow(
  skill: {
    skillId: number;
    name: string;
    icon?: string;
    levelLabel?: string;
    rarity?: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
  },
  insight?: EventSkillSlotInsight
)}
  {@const loopBucket = loopSkillStatus?.(skill.skillId, skill.name) ?? null}
  <div
    class="eff-skill-row"
    class:is-loop-core={loopBucket === 'core'}
  >
    <span class="eff-skill-main">
      <SkillChip
        name={skill.name}
        icon={skill.icon}
        level={skill.levelLabel}
        rarity={skill.rarity}
        variant="row"
      />
      {#if loopBucket}
        <span
          class={`event-loop-tag is-${loopBucket}`}
          title={`${skillTier[loopBucket]} skill in ${loopListName || 'active looping list'}`}
        >
          {skillTier[loopBucket]}
        </span>
      {/if}
    </span>
    {#if insight}
      <span
        class={`slot-note slot-note--${insight.slotTone}`}
        title={insight.alreadyOwned
          ? 'Already learned on this trainee'
          : `${insight.name}: ${insight.spCost} SP, +${insight.ratingPoints} rating (${insight.ptsPerSp.toFixed(2)} pts/SP)`}
      >
        {insight.slotTag.replace(/->/g, 'to')}
      </span>
    {/if}
  </div>
{/snippet}

<section
  class="event-card"
  aria-label="Live event choices and career slot-in analysis"
>
  <header class="event-head">
    <div class="event-identity">
      <span class="event-kind-pill">Event</span>
      {#if sourceImage}
        <Artwork
          src={sourceImage}
          alt={sourceLabel ?? title}
          kind="card"
          size="xs"
        />
      {/if}
      <h3 title={storyId > 0 ? `${title} (Story ${storyId})` : title}>{title}</h3>
      {#if sourceLabel}
        <span
          class="event-source"
          title={sourceLabel}
        >
          {sourceLabel}
        </span>
      {/if}
      {#if chainProgress}
        <span
          class="event-chain"
          aria-label={`Event chain step ${chainProgress.step} of ${chainProgress.total}`}
          title={`Chain event step ${chainProgress.step} of ${chainProgress.total}`}
        >
          <span
            class="chain-arrows"
            aria-hidden="true"
          >
            {#each chainProgress.steps as stepNum (stepNum)}
              <ScenarioAtlasIcon
                kind="story-progress"
                storyState={stepNum <= chainProgress.step ? 'done' : 'pending'}
                size={12}
              />
            {/each}
          </span>
          <span class="chain-label">{chainProgress.step}/{chainProgress.total}</span>
        </span>
      {:else if chainStepLabel}
        <Badge tone="neutral">{chainStepLabel}</Badge>
      {/if}
      {#if cardEventPassives && (cardEventPassives.eventRecoveryPct > 0 || cardEventPassives.eventEffectivenessPct > 0)}
        <span
          class="event-passive"
          title="Card passive event bonuses (already included in live Effects numbers)"
        >
          {#if cardEventPassives.eventRecoveryPct > 0}Rec +{cardEventPassives.eventRecoveryPct}%{/if}
          {#if cardEventPassives.eventRecoveryPct > 0 && cardEventPassives.eventEffectivenessPct > 0}
            {' / '}
          {/if}
          {#if cardEventPassives.eventEffectivenessPct > 0}Eff +{cardEventPassives.eventEffectivenessPct}%{/if}
        </span>
      {/if}
      {#if gmYellowEventBonusPct > 0}
        <span
          class="event-passive"
          title={`Byerley (Yellow) lingering Support Event Effect Up (+${gmYellowEventBonusPct}%)`}
        >
          Byerley +{gmYellowEventBonusPct}%
        </span>
      {/if}
      {#if !hasEffects}
        <Badge tone="warning">Press Effects</Badge>
      {/if}
      {#if cached}
        <Badge tone="neutral">Cached</Badge>
      {/if}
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
        <IconButton
          icon="close"
          size="sm"
          label="Dismiss event panel"
          onclick={ondismiss}
        />
      {/if}
    </div>
  </header>

  {#key storyId}
    {#if orderedAnalyzedChoices && orderedAnalyzedChoices.length > 0}
      <div
        class="event-choices"
        style:--choice-cols={choiceColCount}
        role="group"
        aria-label="Event choices"
        onmouseleave={() => {
          onhoverchoice?.(null);
          onhoverpreview?.(null);
        }}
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
            class="choice-cell is-interactive"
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
            onfocus={() => {
              onhoverchoice?.(choice);
              onhoverpreview?.(choice.preview);
            }}
            onblur={() => {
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
            <div class="choice-head">
              <div class="choice-head-left">
                <span
                  class="choice-pos"
                  class:is-active={isHovered || isSelected}
                >
                  {choiceHeading(choice.choiceNumber, idx, orderedAnalyzedChoices.length)}
                  {#if mark}
                    <span class="choice-mark">{mark}</span>
                  {/if}
                </span>
                {#if meta?.label}
                  <strong
                    class="choice-label"
                    title={meta.label}
                  >
                    {meta.label}
                  </strong>
                {/if}
                {#if choice.verdictBadge}
                  <Badge tone="success">
                    {choice.verdictBadge === 'REC' ? 'Best' : choice.verdictBadge}
                  </Badge>
                {/if}
                {#if choice.isRng}
                  <Badge tone="warning">RNG</Badge>
                {/if}
                {#if isSelected}
                  <Badge tone="accent">
                    <Icon
                      name="check"
                      size={10}
                    />
                    Selected
                  </Badge>
                {/if}
              </div>

              {#if singleBranchImpacts.length > 0}
                <div
                  class="choice-impacts"
                  aria-label="Live career impact"
                >
                  {#each singleBranchImpacts as impact, impIdx (`imp-${impIdx}-${impact.label}`)}
                    <span title={impact.title}>
                      <Badge tone={impactBadgeTone(impact.tone)}>{impact.label}</Badge>
                    </span>
                  {/each}
                </div>
              {/if}
            </div>

            <div class="choice-body">
              {#if split.shared.length > 0}
                {@const sharedNonSkills = split.shared.filter(
                  (it) => !(it.kind === 'skill' && it.skill)
                )}
                {@const sharedSkills = split.shared.filter((it) => it.kind === 'skill' && it.skill)}
                <div class="branch-row">
                  <div class="branch-top">
                    <span class="branch-tag">Always</span>
                    {#if sharedNonSkills.length > 0}
                      <div class="eff-flow">
                        {#each sharedNonSkills as item, sIdx (`shared-${sIdx}-${item.label}`)}
                          {@render effectToken(item)}
                        {/each}
                      </div>
                    {/if}
                  </div>
                  {#each sharedSkills as item, sIdx (`shared-sk-${sIdx}-${item.label}`)}
                    {#if item.skill}
                      {@render skillEffectRow(
                        item.skill,
                        findSkillInsight(
                          choice.branches[0]?.skillInsights ?? [],
                          item.skill.skillId
                        )
                      )}
                    {/if}
                  {/each}
                </div>
              {/if}

              {#each choice.branches as branch, bIdx (`b-${branch.branchIndex}`)}
                {@const branchItems = split.perBranch[bIdx] ?? branch.items}
                {@const nonSkills = branchItems.filter((it) => !(it.kind === 'skill' && it.skill))}
                {@const skillItems = branchItems.filter((it) => it.kind === 'skill' && it.skill)}
                {@const hasEndEffect = branchItems.some((it) => /end.*chain/i.test(it.label))}
                {@const visibleImpacts =
                  choice.branches.length > 1
                    ? hasEndEffect
                      ? branch.impacts.filter((imp) => !/ends chain/i.test(imp.label))
                      : branch.impacts
                    : []}
                <div
                  class="branch-row"
                  class:is-rng-branch={choice.branches.length > 1}
                  role="presentation"
                  onmouseenter={() => onhoverpreview?.(branch.preview)}
                  onmouseleave={() => onhoverpreview?.(choice.preview)}
                >
                  {#if choice.branches.length > 1}
                    <div class="branch-head">
                      <span class="branch-tag">
                        {branch.branchIndex === 0
                          ? 'Outcome A'
                          : `Outcome ${String.fromCharCode(65 + branch.branchIndex)}`}
                      </span>
                      {#if visibleImpacts.length > 0}
                        <div class="choice-impacts">
                          {#each visibleImpacts as impact, impIdx (`bimp-${impIdx}-${impact.label}`)}
                            <span title={impact.title}>
                              <Badge tone={impactBadgeTone(impact.tone)}>{impact.label}</Badge>
                            </span>
                          {/each}
                        </div>
                      {/if}
                    </div>
                  {/if}

                  {#if nonSkills.length > 0}
                    <div class="eff-flow">
                      {#each nonSkills as item, iIdx (`item-${iIdx}-${item.label}`)}
                        {@render effectToken(item)}
                      {/each}
                    </div>
                  {/if}

                  {#each skillItems as item, iIdx (`sk-${iIdx}-${item.label}`)}
                    {#if item.skill}
                      {@render skillEffectRow(
                        item.skill,
                        findSkillInsight(branch.skillInsights, item.skill.skillId)
                      )}
                    {/if}
                  {/each}
                </div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {:else if orderedDecodedChoices && orderedDecodedChoices.length > 0}
      <div
        class="event-choices"
        style:--choice-cols={choiceColCount}
      >
        {#each orderedDecodedChoices as choice, idx (`choice-${choice.choiceNumber}-${idx}`)}
          {@const meta = choiceMetaByNumber.get(choice.choiceNumber)}
          {@const mark = predictionMarkSymbol(meta?.prediction_mark)}
          {@const isHovered = hoveredChoiceNumber === choice.choiceNumber}
          <div
            class="choice-cell"
            class:is-hovered={isHovered}
          >
            <div class="choice-head">
              <div class="choice-head-left">
                <span
                  class="choice-pos"
                  class:is-active={isHovered}
                >
                  {choiceHeading(choice.choiceNumber, idx, orderedDecodedChoices.length)}
                  {#if mark}
                    <span class="choice-mark">{mark}</span>
                  {/if}
                </span>
                {#if meta?.label}
                  <strong class="choice-label">{meta.label}</strong>
                {/if}
              </div>
            </div>
            <div class="choice-body">
              {#each choice.branches as branch (`b-${branch.branchIndex}`)}
                {@const nonSkills = branch.items.filter((it) => !(it.kind === 'skill' && it.skill))}
                {@const skillItems = branch.items.filter((it) => it.kind === 'skill' && it.skill)}
                <div class="branch-row">
                  {#if choice.branches.length > 1}
                    <span class="branch-tag">
                      {branch.branchIndex === 0
                        ? 'Outcome A'
                        : `Outcome ${String.fromCharCode(65 + branch.branchIndex)}`}
                    </span>
                  {/if}
                  {#if nonSkills.length > 0}
                    <div class="eff-flow">
                      {#each nonSkills as item, iIdx (`item-${iIdx}-${item.label}`)}
                        {@render effectToken(item)}
                      {/each}
                    </div>
                  {/if}
                  {#each skillItems as item, iIdx (`dsk-${iIdx}-${item.label}`)}
                    {#if item.skill}
                      {@render skillEffectRow(item.skill)}
                    {/if}
                  {/each}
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
            size={14}
          />
          <span>
            Press the in-game <strong>Effects</strong>
            button to reveal and slot outcomes for all
            {choiceNumbers.length} choices.
          </span>
        </div>
        <div class="event-placeholder-choices">
          {#each choiceNumbers as choiceNum, idx (`pending-${choiceNum}-${idx}`)}
            {@const meta = choiceMetaByNumber.get(choiceNum)}
            <span
              class="choice-pos"
              class:is-active={hoveredChoiceNumber === choiceNum}
            >
              {choiceHeading(choiceNum, idx, choiceNumbers.length)}{meta?.label
                ? `: ${meta.label}`
                : ''}
            </span>
          {/each}
        </div>
      </div>
    {/if}
  {/key}
</section>

<style>
  .event-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    overflow: hidden;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .event-head {
    --control-height: var(--companion-control-height);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 12px;
    min-height: 36px;
    background: color-mix(in srgb, var(--bg-tertiary) 60%, var(--component-bg));
    border-bottom: 1px solid var(--border-primary);
    min-width: 0;
  }

  :global(:root[data-theme='light']) .event-head {
    background: var(--bg-tertiary);
  }

  :global([data-stage-layout='tall']) .event-head {
    padding: 5px 8px;
  }

  .event-kind-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 18px;
    padding: 0 6px;
    border-radius: var(--radius-xs);
    background: var(--color-accent-soft);
    color: var(--color-accent);
    font-size: var(--font-xs);
    font-weight: 800;
    line-height: 1;
    white-space: nowrap;
    flex: none;
  }

  .event-identity {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  .event-identity h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .event-source {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .event-chain {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    white-space: nowrap;
  }

  .chain-arrows {
    display: inline-flex;
    align-items: center;
    gap: 1px;
  }

  .chain-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-muted);
  }

  .event-passive {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-subtle);
    white-space: nowrap;
    flex: none;
  }

  .event-identity :global(.badge),
  .choice-head-left :global(.badge),
  .choice-impacts :global(.badge) {
    min-height: 19px;
    padding: 1px 7px;
    font-size: var(--font-xs);
    font-weight: 700;
    flex: none;
  }

  .event-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .event-actions :global(.ui-button--sm) {
    min-height: var(--companion-control-height);
    height: auto;
    padding: 0 8px;
    font-size: var(--font-xs);
    border-radius: var(--radius-sm);
  }

  .event-actions :global(.ui-button--sm svg) {
    width: 13px;
    height: 13px;
  }

  .event-actions :global(.icon-button--sm) {
    width: 24px;
    height: 24px;
  }

  .event-choices {
    display: grid;
    grid-template-columns: repeat(var(--choice-cols, 2), minmax(0, 1fr));
    align-items: stretch;
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .event-choices {
    grid-template-columns: minmax(0, 1fr);
  }

  .choice-cell {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 9px 12px;
    border-right: 1px solid var(--border-subtle);
    background: transparent;
    transition: background-color var(--duration-fast) var(--easing-standard);
    min-width: 0;
  }

  .choice-cell:last-child {
    border-right: 0;
  }

  :global([data-stage-layout='tall']) .choice-cell {
    padding: 8px 10px;
    border-right: 0;
    border-bottom: 1px solid var(--border-subtle);
  }

  :global([data-stage-layout='tall']) .choice-cell:last-child {
    border-bottom: 0;
  }

  .choice-cell.is-interactive {
    cursor: pointer;
  }

  .choice-cell.is-interactive:hover,
  .choice-cell.is-hovered {
    background: rgb(var(--accent-primary-rgb) / 0.08);
  }

  .choice-cell.is-interactive:focus-visible {
    outline: 0;
    box-shadow: inset var(--focus-ring);
  }

  .choice-cell.is-recommended {
    background: rgb(var(--accent-success-rgb) / 0.11);
  }

  .choice-cell.is-recommended:hover,
  .choice-cell.is-recommended.is-hovered {
    background: rgb(var(--accent-success-rgb) / 0.16);
  }

  .choice-cell.is-selected {
    background: rgb(var(--accent-primary-rgb) / 0.12);
  }

  .choice-cell.is-recommended.is-selected {
    background: rgb(var(--accent-success-rgb) / 0.16);
  }

  .choice-cell.is-chain-end:not(.is-recommended) {
    background: rgb(var(--accent-error-rgb) / 0.06);
  }

  .choice-cell.is-chain-end:not(.is-recommended):hover,
  .choice-cell.is-chain-end:not(.is-recommended).is-hovered {
    background: rgb(var(--accent-error-rgb) / 0.11);
  }

  .choice-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .choice-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  .choice-pos {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 21px;
    padding: 0 8px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    color: var(--color-text);
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
    flex: none;
  }

  .choice-pos.is-active {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .choice-mark {
    color: var(--accent-warning);
  }

  .choice-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .choice-impacts {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .choice-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .branch-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .branch-row + .branch-row {
    padding-top: 6px;
    border-top: 1px dashed var(--border-primary);
  }

  .branch-row.is-rng-branch {
    padding: 5px 7px;
    border-radius: var(--radius-sm);
    transition: background-color var(--duration-fast) var(--easing-standard);
  }

  .branch-row.is-rng-branch:hover {
    background: var(--dialog-card-hover-bg);
  }

  .branch-top,
  .branch-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .branch-tag {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .eff-flow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 12px;
    min-width: 0;
  }

  .eff-tok {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 20px;
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .eff-icon {
    width: 14px;
    height: 14px;
    object-fit: contain;
    flex: none;
  }

  .eff-text {
    color: var(--color-text-muted);
  }

  .eff-val {
    font-weight: 750;
    color: var(--color-text);
  }

  .eff-tok--spd .eff-val {
    color: var(--stat-speed);
  }

  .eff-tok--sta .eff-val {
    color: var(--stat-stamina);
  }

  .eff-tok--pwr .eff-val {
    color: var(--stat-power);
  }

  .eff-tok--gut .eff-val {
    color: var(--stat-guts);
  }

  .eff-tok--wit .eff-val {
    color: var(--stat-wit);
  }

  .eff-tok--en,
  .eff-tok--en .eff-val {
    color: var(--accent-success);
  }

  .eff-tok--sp .eff-val,
  .eff-tok--mood .eff-val {
    color: var(--accent-pink);
  }

  .eff-tok--bond .eff-val {
    color: var(--accent-warning);
  }

  .eff-tok--cond {
    color: var(--accent-primary);
  }

  .eff-tok--neg,
  .eff-tok--neg .eff-text,
  .eff-tok--neg .eff-val {
    color: var(--accent-error);
    font-weight: 650;
  }

  .eff-skill-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 3px 8px 3px 5px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--factor-field-bg);
    min-width: 0;
    --skill-row-height: var(--companion-row-height);
    --skill-row-icon: 16px;
    --skill-row-gap: 4px;
    --skill-row-pad-left: 6px;
    --skill-row-pad-right: 2px;
    --skill-row-font-size: var(--font-sm);
  }

  .eff-skill-row.is-loop-core {
    background: rgb(var(--accent-success-rgb) / 0.08);
  }

  .eff-skill-main {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
  }

  .eff-skill-row :global(.skill-chip.row) {
    max-width: 100%;
    min-width: 0;
  }

  .event-loop-tag {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 14px;
    white-space: nowrap;
    flex: none;
  }

  .event-loop-tag.is-core {
    background: rgb(var(--accent-success-rgb) / 0.18);
    color: var(--accent-success);
  }

  .event-loop-tag.is-flex {
    background: rgb(var(--accent-primary-rgb) / 0.16);
    color: var(--accent-primary);
  }

  .event-loop-tag.is-ban {
    background: rgb(var(--accent-error-rgb) / 0.16);
    color: var(--accent-error);
  }

  .slot-note {
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
    flex: none;
    color: var(--color-text-muted);
  }

  .slot-note--success {
    color: var(--accent-success);
  }

  .slot-note--info {
    color: var(--accent-primary);
  }

  .slot-note--warning {
    color: var(--accent-warning);
  }

  .slot-note--muted {
    color: var(--color-text-subtle);
  }

  .event-awaiting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
  }

  .event-awaiting-copy {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }

  .event-awaiting-copy strong {
    color: var(--color-text);
  }

  .event-placeholder-choices {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  :global([data-stage-layout='tall']) .event-source {
    display: none;
  }

  @container cockpit (max-width: 35em) {
    .event-head,
    .event-identity,
    .choice-head {
      flex-wrap: wrap;
    }
  }
</style>
